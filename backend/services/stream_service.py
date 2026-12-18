from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path
import shutil
import threading
import time
from typing import Any, Dict, List, Optional, Set, Tuple
import uuid
import httpx
import yt_dlp

IS_SERVERLESS = bool(os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))


def _resolve_data_dir() -> Path:
    if os.environ.get("MONOFLOW_DATA_DIR"):
        p = Path(os.environ["MONOFLOW_DATA_DIR"])
    elif IS_SERVERLESS:
        p = Path("/tmp/monoflow_data")
    else:
        p = Path(__file__).resolve().parent.parent
    p.mkdir(parents=True, exist_ok=True)
    return p


DATA_DIR = _resolve_data_dir()
AUTH_FILE = DATA_DIR / "browser.json"
YTDLP_CACHE_DIR = DATA_DIR / "ytdlp_cache"
YTDLP_CACHE_DIR.mkdir(parents=True, exist_ok=True)

STREAM_CACHE_TTL_SECONDS = 3600  # ~1 hour
_stream_cache: Dict[str, Dict[str, Any]] = {}
_video_cache: Dict[str, Dict[str, Any]] = {}
_inflight_locks: Dict[str, asyncio.Lock] = {}
_qjs_lock = threading.Lock()
_ydl_lock = threading.Lock()
_persistent_ydl: Dict[str, yt_dlp.YoutubeDL] = {}
_cached_netscape_cookies: Optional[str] = None
_cookie_source_mtime: float = 0.0
_persistent_cookie_file: Optional[str] = None

QJS_LINUX_URL = "https://github.com/quickjs-ng/quickjs/releases/download/v0.18.0/qjs-linux-x86_64"
QJS_BIN_PATH = DATA_DIR / "qjs"


class _SilentYdlLogger:
    def debug(self, msg: str) -> None:
        pass

    def warning(self, msg: str) -> None:
        pass

    def error(self, msg: str) -> None:
        pass


def _get_netscape_cookie_text() -> Optional[str]:
    """Build Netscape cookie text in memory from browser.json or YTM_AUTH_JSON."""
    global _cached_netscape_cookies, _cookie_source_mtime, _persistent_cookie_file
    raw_cookie = ""
    mtime = 1.0

    if AUTH_FILE.exists():
        try:
            mtime = AUTH_FILE.stat().st_mtime
            if _cached_netscape_cookies and _cookie_source_mtime == mtime:
                return _cached_netscape_cookies
            data = json.loads(AUTH_FILE.read_text(encoding="utf-8"))
            raw_cookie = data.get("cookie") or data.get("Cookie") or ""
        except Exception:
            raw_cookie = ""

    if not raw_cookie:
        raw_env = (os.environ.get("YTM_AUTH_JSON") or "").strip()
        if raw_env:
            if _cached_netscape_cookies and _cookie_source_mtime == -1.0:
                return _cached_netscape_cookies
            try:
                parsed = json.loads(raw_env)
                if isinstance(parsed, dict):
                    raw_cookie = parsed.get("cookie") or parsed.get("Cookie") or ""
                    mtime = -1.0
            except Exception:
                raw_cookie = ""

    if not raw_cookie or "=" not in raw_cookie:
        return None

    try:
        exp = int(time.time()) + 86400 * 365
        lines = ["# Netscape HTTP Cookie File", ""]
        seen: set[str] = set()
        for part in raw_cookie.split(";"):
            part = part.strip()
            if not part or "=" not in part:
                continue
            name, value = part.split("=", 1)
            name = name.strip()
            value = value.strip()
            if not name or name in seen:
                continue
            seen.add(name)
            secure = (
                "TRUE"
                if name.startswith("__Secure-")
                or name.startswith("__Host-")
                or "SAPISID" in name
                else "FALSE"
            )
            for domain in (".youtube.com", ".google.com"):
                lines.append(f"{domain}\tTRUE\t/\t{secure}\t{exp}\t{name}\t{value}")

        _cached_netscape_cookies = "\n".join(lines) + "\n"
        _cookie_source_mtime = mtime
        _persistent_cookie_file = None
        _persistent_ydl.clear()
        return _cached_netscape_cookies
    except Exception:
        return None


def _get_persistent_cookiefile() -> Optional[str]:
    global _persistent_cookie_file
    text = _get_netscape_cookie_text()
    if not text:
        return None
    if _persistent_cookie_file and Path(_persistent_cookie_file).exists():
        return _persistent_cookie_file
    try:
        cpath = DATA_DIR / "yt_cookies_persistent.txt"
        cpath.write_text(text, encoding="utf-8")
        _persistent_cookie_file = str(cpath)
        return _persistent_cookie_file
    except Exception:
        return None


def _resolve_js_runtimes() -> Dict[str, Any]:
    if shutil.which("node"):
        return {"node": {}}
    if shutil.which("deno"):
        return {"deno": {}}
    if shutil.which("qjs"):
        return {"quickjs": {}}
    if os.name != "nt":
        if not QJS_BIN_PATH.exists():
            with _qjs_lock:
                if not QJS_BIN_PATH.exists():
                    try:
                        with httpx.Client(timeout=10.0, follow_redirects=True) as client:
                            resp = client.get(QJS_LINUX_URL)
                            if resp.status_code == 200 and len(resp.content) > 500_000:
                                tmp_bin = DATA_DIR / f"qjs_{uuid.uuid4().hex[:8]}.tmp"
                                tmp_bin.write_bytes(resp.content)
                                os.chmod(tmp_bin, 0o755)
                                tmp_bin.replace(QJS_BIN_PATH)
                    except Exception:
                        pass
        if QJS_BIN_PATH.exists():
            return {"quickjs": {"path": str(QJS_BIN_PATH)}}
    return {}


def _is_direct_http_audio_format(f: Dict[str, Any]) -> bool:
    """Ensure format is a direct HTTP/HTTPS byte-range stream (never HLS m3u8, DASH manifest, DRM, or storyboard)."""
    url = str(f.get("url") or "")
    if not url or not url.startswith(("https://", "http://")):
        return False
    if "m3u8" in url or "/manifest/" in url:
        return False
    proto = str(f.get("protocol") or "")
    if proto and proto not in ("https", "http"):
        return False
    if f.get("has_drm"):
        return False
    acodec = f.get("acodec")
    if not acodec or acodec == "none":
        return False
    ext = str(f.get("ext") or "").lower()
    if ext in ("mhtml", "jpg", "webp", "png"):
        return False
    return True


def _has_playable_audio(info: Optional[Dict[str, Any]]) -> bool:
    if not info:
        return False
    formats = info.get("formats") or []
    if any(_is_direct_http_audio_format(f) for f in formats):
        return True
    if _is_direct_http_audio_format(info):
        return True
    return False


def _get_or_create_ydl(profile: str) -> yt_dlp.YoutubeDL:
    """
    Maintain reusable YoutubeDL instances so YouTube player JS,
    compiled EJS challenge solver, and HTTPS keep-alive sockets stay warm in RAM.
    """
    if profile in _persistent_ydl:
        return _persistent_ydl[profile]

    opts: Dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "skip_download": True,
        "extract_flat": False,
        "ignore_no_formats_error": True,
        "geo_bypass": True,
        "cachedir": str(YTDLP_CACHE_DIR),
        "socket_timeout": 9 if IS_SERVERLESS else 15,
        "logger": _SilentYdlLogger(),
    }

    if profile == "fast_ios_producer":
        # Pre-signed direct M4A (itag 140) without needing JS cipher execution — ultra-fast (<1.5s) on serverless!
        opts["extractor_args"] = {
            "youtube": {
                "player_client": ["ios_producer"],
                "skip": ["webpage", "configs"],
            }
        }
    elif profile == "fast_visionos":
        # Returns both WebM/Opus (itag 251) & M4A (itag 140) with HTTP 206 even on UMG/VEVO & Art Tracks
        js_rt = _resolve_js_runtimes()
        if js_rt:
            opts["js_runtimes"] = js_rt
        opts["extractor_args"] = {
            "youtube": {
                "player_client": ["visionos"],
                "skip": ["webpage", "configs"],
            }
        }
    elif profile == "ytm_cookie":
        # Authenticated YouTube Music Web client for age-restricted or datacenter bot-checked tracks
        js_rt = _resolve_js_runtimes()
        if js_rt:
            opts["js_runtimes"] = js_rt
        cfile = _get_persistent_cookiefile()
        if cfile:
            opts["cookiefile"] = cfile
        opts["extractor_args"] = {
            "youtube": {
                "player_client": ["web_remix"],
                "skip": ["webpage", "configs"],
            }
        }
    elif profile == "tv_cookie":
        js_rt = _resolve_js_runtimes()
        if js_rt:
            opts["js_runtimes"] = js_rt
        cfile = _get_persistent_cookiefile()
        if cfile:
            opts["cookiefile"] = cfile
        opts["extractor_args"] = {
            "youtube": {
                "player_client": ["tv"],
                "skip": ["webpage", "configs"],
            }
        }
    elif profile == "full_cookie":
        js_rt = _resolve_js_runtimes()
        if js_rt:
            opts["js_runtimes"] = js_rt
        cfile = _get_persistent_cookiefile()
        if cfile:
            opts["cookiefile"] = cfile
    else:
        js_rt = _resolve_js_runtimes()
        if js_rt:
            opts["js_runtimes"] = js_rt

    instance = yt_dlp.YoutubeDL(opts)
    _persistent_ydl[profile] = instance
    return instance


def _run_ydl_extract(
    url: str, skip_profiles: Optional[Set[str]] = None
) -> Tuple[Dict[str, Any], str]:
    """
    Fastest non-SABR direct-audio profiles first (`fast_ios_producer` & `fast_visionos`),
    falling back to cookie-authenticated `ytm_cookie` / `tv_cookie` / `full_cookie` when needed.
    """
    has_cookies = bool(_get_netscape_cookie_text())
    in_cloud = IS_SERVERLESS or bool(
        os.environ.get("SPACE_ID")
        or os.environ.get("RENDER")
        or os.environ.get("MONOFLOW_CLOUD")
    )
    excluded = skip_profiles or set()

    if in_cloud and has_cookies:
        # On cloud datacenter IPs (Vercel sin1), cookie-authenticated TVHTML5 succeeds on 1st attempt
        # with 134kbps Opus WebM + M4A, avoiding wasted retries on datacenter-blocked unauthenticated clients.
        ordered = [
            "tv_cookie",
            "full_cookie",
        ]
    elif has_cookies:
        ordered = [
            "fast_ios_producer",
            "fast_visionos",
            "tv_cookie",
            "full_cookie",
        ]
    else:
        ordered = [
            "fast_ios_producer",
            "fast_visionos",
            "default",
        ]

    profiles = [p for p in ordered if p not in excluded] or ordered

    last_exc: Optional[Exception] = None
    with _ydl_lock:
        for prof in profiles:
            try:
                ydl = _get_or_create_ydl(prof)
                info = ydl.extract_info(url, download=False)
                if _has_playable_audio(info):
                    return info, prof
            except Exception as exc:
                last_exc = exc
                err_lower = str(exc).lower()
                # Fast-exit to Track Relinking if the video itself is geo-blocked, private, or deleted
                if any(
                    msg in err_lower
                    for msg in (
                        "video unavailable",
                        "not available",
                        "isn't available",
                        "blocked it in your country",
                        "private video",
                        "has been removed",
                        "incomplete youtube id",
                    )
                ):
                    break

    if last_exc:
        raise last_exc
    raise ValueError("Unable to extract playable direct audio stream from YouTube")


def _pick_best_for_container(
    info: Dict[str, Any],
    video_id: str,
    prefer_container: str,
    expires_at: float,
    profile_used: str,
) -> Dict[str, Any]:
    stream_url: Optional[str] = None
    ext: str = prefer_container
    abr: float = float(info.get("abr") or info.get("tbr") or 128)
    acodec: str = str(info.get("acodec") or ext)
    duration = int(info.get("duration") or 0)
    fmt_headers: Dict[str, str] = dict(info.get("http_headers") or {})

    formats = [f for f in (info.get("formats") or []) if _is_direct_http_audio_format(f)]
    audio_only = [f for f in formats if f.get("vcodec") in (None, "none")]

    if audio_only:
        preferred = [f for f in audio_only if f.get("ext") == prefer_container]
        m4a_fallback = [f for f in audio_only if f.get("ext") == "m4a"]
        candidates = preferred or m4a_fallback or audio_only
        best = max(candidates, key=lambda f: f.get("abr") or f.get("tbr") or 0)
        stream_url = best["url"]
        ext = best.get("ext") or ext
        abr = best.get("abr") or best.get("tbr") or abr
        acodec = best.get("acodec") or ext
        if best.get("http_headers"):
            fmt_headers = dict(best["http_headers"])
    elif formats:
        best = max(formats, key=lambda f: f.get("abr") or f.get("tbr") or 0)
        stream_url = best["url"]
        ext = best.get("ext") or ext
        abr = best.get("abr") or best.get("tbr") or abr
        acodec = best.get("acodec") or ext
        if best.get("http_headers"):
            fmt_headers = dict(best["http_headers"])
    elif _is_direct_http_audio_format(info):
        stream_url = info.get("url")
        ext = info.get("ext") or ext

    if not stream_url:
        raise ValueError(f"No playable audio stream found for {video_id}")

    codec_label = (
        "Opus"
        if "opus" in str(acodec).lower() or ext == "webm"
        else ("M4A / AAC" if ext == "m4a" else ext.upper())
    )

    payload = {
        "videoId": video_id,
        "streamUrl": stream_url,
        "bitrate": int(round(float(abr))),
        "format": ext.upper(),
        "codec": codec_label,
        "duration": duration,
        "expiresAt": int(expires_at),
    }
    return {
        "payload": payload,
        "httpHeaders": fmt_headers,
        "profile": profile_used,
        "expiresAt": expires_at,
    }


def _find_alternate_video_ids(
    original_video_id: str, title: Optional[str], artist: Optional[str]
) -> List[str]:
    """
    Spotify-style Track Relinking: if a specific videoId is geo-blocked or removed in the
    server region, look up alternate official audio / video uploads of the same song.
    """
    candidates: List[str] = []
    seen: Set[str] = {original_video_id}

    clean_title = (title or "").strip()
    clean_artist = (artist or "").strip()
    if clean_artist.lower() == "unknown artist":
        clean_artist = ""

    # If frontend didn't supply title/artist, try lightweight YouTube oEmbed lookup
    if not clean_title:
        try:
            with httpx.Client(timeout=4.0) as client:
                r = client.get(
                    "https://www.youtube.com/oembed",
                    params={
                        "url": f"https://www.youtube.com/watch?v={original_video_id}",
                        "format": "json",
                    },
                )
                if r.status_code == 200:
                    data = r.json()
                    clean_title = (data.get("title") or "").strip()
                    clean_artist = (data.get("author_name") or "").replace("- Topic", "").strip()
        except Exception:
            pass

    if not clean_title:
        return []

    query = f"{clean_title} {clean_artist}".strip()
    try:
        from services.music_service import get_ytmusic

        yt = get_ytmusic()
        for flt in ("songs", "videos"):
            try:
                results = yt.search(query, filter=flt, limit=5) or []
                for item in results:
                    vid = item.get("videoId")
                    if vid and vid not in seen:
                        seen.add(vid)
                        candidates.append(vid)
                        if len(candidates) >= 4:
                            return candidates
            except Exception:
                pass
    except Exception:
        pass

    return candidates


_sc_client_id: Optional[str] = None
_sc_client_id_expires: float = 0.0


def _get_sc_client_id() -> Optional[str]:
    global _sc_client_id, _sc_client_id_expires
    now = time.time()
    if _sc_client_id and _sc_client_id_expires > now:
        return _sc_client_id
    try:
        import re as _re
        with httpx.Client(timeout=5.0, follow_redirects=True) as client:
            home = client.get("https://soundcloud.com/")
            scripts = _re.findall(r'https://a-v2\.sndcdn\.com/assets/[^"]+\.js', home.text)
            for s in reversed(scripts[-4:]):
                js = client.get(s).text
                m = _re.search(r'client_id:"([a-zA-Z0-9]{32})"', js)
                if m:
                    _sc_client_id = m.group(1)
                    _sc_client_id_expires = now + 21600
                    return _sc_client_id
    except Exception:
        pass
    return None


def _resolve_soundcloud_stream_sync(
    video_id: str,
    title: Optional[str] = None,
    artist: Optional[str] = None,
    expected_duration: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    """
    Fast (<0.8s) SoundCloud studio/official stream resolver:
    - Zero AWS datacenter bot-checks, zero cookie rotation.
    - Strictly filters out 30s previews (SNIP), remixes, slowed/sped-up, and 1-hour loops.
    """
    clean_title = (title or "").strip()
    clean_artist = (artist or "").strip()
    if clean_artist.lower() == "unknown artist":
        clean_artist = ""

    if not clean_title:
        try:
            with httpx.Client(timeout=3.5) as client:
                r = client.get(
                    "https://www.youtube.com/oembed",
                    params={
                        "url": f"https://www.youtube.com/watch?v={video_id}",
                        "format": "json",
                    },
                )
                if r.status_code == 200:
                    data = r.json()
                    clean_title = (data.get("title") or "").strip()
                    clean_artist = (data.get("author_name") or "").replace("- Topic", "").strip()
        except Exception:
            pass

    if not clean_title:
        return None

    cid = _get_sc_client_id()
    if not cid:
        return None

    query = f"{clean_title} {clean_artist}".strip()
    req_title_low = clean_title.lower()
    req_artist_low = clean_artist.split(",")[0].strip().lower()
    bad_modifiers = (
        "remix",
        "slowed",
        "sped up",
        "sped-up",
        "speed up",
        "nightcore",
        "1 hour",
        "8d audio",
        "karaoke",
        "instrumental",
        "cover",
        "mashup",
        "bootleg",
        "flip",
        "edit",
        "rework",
        "lofi",
        "lo-fi",
        "type beat",
        "acoustic",
        "live",
        "pitch",
        "piano",
        "violin",
        "guitar",
        "dj ",
        "mix",
    )

    try:
        with httpx.Client(timeout=5.0) as client:
            sr = client.get(
                "https://api-v2.soundcloud.com/search/tracks",
                params={"q": query, "client_id": cid, "limit": 8},
            )
            if sr.status_code != 200:
                return None
            items = sr.json().get("collection") or []

            for it in items:
                if it.get("policy") != "ALLOW":
                    continue
                sc_title = (it.get("title") or "").strip()
                sc_low = sc_title.lower()
                if any(mod in sc_low and mod not in req_title_low for mod in bad_modifiers):
                    continue
                # Strictly verify the SoundCloud track title matches the requested song title
                import re as _re_t
                core_req_words = [
                    w
                    for w in _re_t.findall(r"[a-z0-9]+", _re_t.sub(r"\(.*?\)|\[.*?\]", "", req_title_low))
                    if len(w) >= 2
                ]
                if core_req_words and not all(w in sc_low for w in core_req_words):
                    continue
                # Strictly require a SoundCloud-verified artist account so unofficial fan mixes/re-uploads never play
                is_verified = bool((it.get("user") or {}).get("verified"))
                if not is_verified:
                    continue
                dur_s = int(round((it.get("duration") or 0) / 1000))
                if dur_s < 45 or dur_s > 900:
                    continue
                if expected_duration and expected_duration > 40:
                    if abs(dur_s - expected_duration) > 3:
                        continue

                trans = (it.get("media") or {}).get("transcodings") or []
                # Prefer progressive MP3 if available, else aac_160k HLS, else any non-snipped HLS
                prog = next(
                    (
                        t
                        for t in trans
                        if not t.get("snipped")
                        and (t.get("format") or {}).get("protocol") == "progressive"
                    ),
                    None,
                )
                hls_aac = next(
                    (
                        t
                        for t in trans
                        if not t.get("snipped")
                        and (t.get("format") or {}).get("protocol") == "hls"
                        and "aac" in str(t.get("preset") or "").lower()
                    ),
                    None,
                )
                hls_any = next(
                    (
                        t
                        for t in trans
                        if not t.get("snipped")
                        and (t.get("format") or {}).get("protocol") == "hls"
                    ),
                    None,
                )
                chosen = prog or hls_aac or hls_any
                if not chosen or not chosen.get("url"):
                    continue

                tr_resp = client.get(chosen["url"], params={"client_id": cid})
                if tr_resp.status_code != 200:
                    continue
                stream_url = tr_resp.json().get("url")
                if not stream_url:
                    continue

                is_hls = (chosen.get("format") or {}).get("protocol") == "hls"
                expires_at = time.time() + STREAM_CACHE_TTL_SECONDS
                payload = {
                    "videoId": video_id,
                    "streamUrl": stream_url,
                    "bitrate": 160 if "160" in str(chosen.get("preset") or "") else 128,
                    "format": "HLS" if is_hls else "MP3",
                    "codec": "AAC 160k" if "aac" in str(chosen.get("preset") or "") else "MP3",
                    "duration": dur_s,
                    "expiresAt": int(expires_at),
                    "isHls": is_hls,
                    "source": "soundcloud",
                }
                return {
                    "payload": payload,
                    "httpHeaders": {},
                    "profile": "soundcloud",
                    "expiresAt": expires_at,
                }
    except Exception:
        pass
    return None


def _extract_both_containers_sync(
    video_id: str,
    title: Optional[str] = None,
    artist: Optional[str] = None,
    skip_profiles: Optional[Set[str]] = None,
    force_relink: bool = False,
    expected_duration: Optional[int] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    # On cloud serverless (where YouTube blocks datacenter IPs / rotates cookies),
    # try fast (<0.8s) SoundCloud studio match first!
    if IS_SERVERLESS and not force_relink:
        sc_entry = _resolve_soundcloud_stream_sync(
            video_id, title=title, artist=artist, expected_duration=expected_duration
        )
        if sc_entry:
            return sc_entry, sc_entry

    url = f"https://www.youtube.com/watch?v={video_id}"
    primary_exc: Optional[Exception] = None
    if not force_relink:
        try:
            info, prof = _run_ydl_extract(url, skip_profiles=skip_profiles)
            expires_at = time.time() + STREAM_CACHE_TTL_SECONDS
            m4a_entry = _pick_best_for_container(info, video_id, "m4a", expires_at, prof)
            webm_entry = _pick_best_for_container(info, video_id, "webm", expires_at, prof)
            return m4a_entry, webm_entry
        except Exception as exc:
            primary_exc = exc

    # If not already tried, try SoundCloud before slow YouTube Track Relinking
    if not IS_SERVERLESS or force_relink:
        sc_entry = _resolve_soundcloud_stream_sync(
            video_id, title=title, artist=artist, expected_duration=expected_duration
        )
        if sc_entry:
            return sc_entry, sc_entry

    # Automatic Track Relinking fallback for geo-blocked / PO-token-blocked VEVO tracks
    alt_ids = _find_alternate_video_ids(video_id, title, artist)
    for alt_vid in alt_ids:
        try:
            alt_url = f"https://www.youtube.com/watch?v={alt_vid}"
            info, prof = _run_ydl_extract(alt_url, skip_profiles=None)
            expires_at = time.time() + STREAM_CACHE_TTL_SECONDS
            m4a_entry = _pick_best_for_container(info, video_id, "m4a", expires_at, prof)
            webm_entry = _pick_best_for_container(info, video_id, "webm", expires_at, prof)
            return m4a_entry, webm_entry
        except Exception:
            continue

    if primary_exc:
        raise primary_exc
    raise ValueError(f"No alternate playable stream found for {video_id}")


def invalidate_stream_cache(video_id: str) -> Optional[str]:
    """Remove cached stream entries for a video_id and return the profile that produced them."""
    prev_prof: Optional[str] = None
    for ext in ("m4a", "webm"):
        popped = _stream_cache.pop(f"{video_id}:{ext}", None)
        if popped and popped.get("profile"):
            prev_prof = popped["profile"]
    return prev_prof


async def get_audio_stream(
    video_id: str,
    force_refresh: bool = False,
    prefer_container: str = "m4a",
    title: Optional[str] = None,
    artist: Optional[str] = None,
    skip_profiles: Optional[Set[str]] = None,
    force_relink: bool = False,
    expected_duration: Optional[int] = None,
) -> Dict[str, Any]:
    container = "webm" if prefer_container == "webm" else "m4a"
    cache_key = f"{video_id}:{container}"
    now = time.time()
    cached = _stream_cache.get(cache_key)
    if not force_refresh and not skip_profiles and not force_relink and cached and cached["expiresAt"] > now:
        return cached["payload"]

    # Lock per video_id so concurrent calls share a single extraction
    lock = _inflight_locks.setdefault(video_id, asyncio.Lock())
    async with lock:
        now = time.time()
        cached = _stream_cache.get(cache_key)
        if not force_refresh and not skip_profiles and not force_relink and cached and cached["expiresAt"] > now:
            return cached["payload"]

        m4a_entry, webm_entry = await asyncio.to_thread(
            _extract_both_containers_sync,
            video_id,
            title,
            artist,
            skip_profiles,
            force_relink,
            expected_duration,
        )
        _stream_cache[f"{video_id}:m4a"] = m4a_entry
        _stream_cache[f"{video_id}:webm"] = webm_entry
        return (webm_entry if container == "webm" else m4a_entry)["payload"]


def get_cached_headers(video_id: str, prefer_container: str = "m4a") -> Dict[str, str]:
    container = "webm" if prefer_container == "webm" else "m4a"
    cached = _stream_cache.get(f"{video_id}:{container}") or _stream_cache.get(f"{video_id}:m4a")
    if cached:
        return dict(cached.get("httpHeaders") or {})
    return {}


def _extract_video_sync(video_id: str) -> Dict[str, Any]:
    url = f"https://www.youtube.com/watch?v={video_id}"
    info, _ = _run_ydl_extract(url)

    video_url: Optional[str] = None
    formats = info.get("formats") or []
    mp4_videos = [
        f
        for f in formats
        if f.get("url")
        and f.get("ext") == "mp4"
        and f.get("protocol") in ("https", "http")
        and "m3u8" not in f.get("url", "")
        and not f.get("has_drm")
        and f.get("vcodec") not in (None, "none")
        and (f.get("height") or 0) <= 720
    ]
    if mp4_videos:
        h264_videos = [f for f in mp4_videos if "avc1" in str(f.get("vcodec", "")).lower()]
        candidates = h264_videos if h264_videos else mp4_videos
        best = max(candidates, key=lambda f: f.get("height") or 0)
        video_url = best["url"]
    elif info.get("url") and "m3u8" not in str(info.get("url")):
        video_url = info.get("url")

    if not video_url:
        raise ValueError(f"No playable video stream found for {video_id}")

    return {"videoId": video_id, "videoUrl": video_url}


async def get_video_stream(video_id: str) -> Dict[str, Any]:
    now = time.time()
    cached = _video_cache.get(video_id)
    if cached and cached["expiresAt"] > now:
        return cached["payload"]

    data = await asyncio.to_thread(_extract_video_sync, video_id)
    expires_at = now + STREAM_CACHE_TTL_SECONDS
    payload = {**data, "expiresAt": int(expires_at)}
    _video_cache[video_id] = {"payload": payload, "expiresAt": expires_at}
    return payload
