from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
import json
import os
import re
import shlex
import time
from pathlib import Path
from typing import Any, Dict, List, Optional
import ytmusicapi
from ytmusicapi import YTMusic

def _resolve_data_dir() -> Path:
    if os.environ.get("MONOFLOW_DATA_DIR"):
        p = Path(os.environ["MONOFLOW_DATA_DIR"])
    elif os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        p = Path("/tmp/monoflow_data")
    else:
        p = Path(__file__).resolve().parent.parent
    p.mkdir(parents=True, exist_ok=True)
    return p


DATA_DIR = _resolve_data_dir()
AUTH_FILE = DATA_DIR / "browser.json"
HOME_CACHE_TTL_SECONDS = 600

_ytmusic: Optional[YTMusic] = None
_home_cache: Dict[str, Any] = {"data": None, "expires_at": 0.0, "seed_sig": ""}
_radio_cache: Dict[str, Dict[str, Any]] = {}


def get_ytmusic() -> YTMusic:
    global _ytmusic
    if _ytmusic is None:
        if AUTH_FILE.exists():
            try:
                _ytmusic = YTMusic(str(AUTH_FILE))
            except Exception:
                _ytmusic = YTMusic()
        else:
            _ytmusic = YTMusic()
    return _ytmusic


def reload_ytmusic() -> YTMusic:
    global _ytmusic
    _ytmusic = None
    _home_cache["data"] = None
    _home_cache["expires_at"] = 0.0
    return get_ytmusic()


def is_authenticated() -> bool:
    return AUTH_FILE.exists()


def _normalize_headers_input(raw_input: str) -> str:
    """Accept either raw HTTP request headers or a DevTools 'Copy as cURL' command."""
    text = raw_input.strip()
    if not text.lower().startswith("curl "):
        return text

    # Handle line continuations for bash (\) and Windows cmd (^)
    cleaned = text.replace("\\\r\n", " ").replace("\\\n", " ").replace("^\r\n", " ").replace("^\n", " ")
    try:
        tokens = shlex.split(cleaned)
    except ValueError:
        # Fallback regex extraction for cmd-escaped quotes
        header_matches = re.findall(r"""(?:-H|--header)\s+["']([^"']+)["']""", cleaned)
        cookie_matches = re.findall(r"""(?:-b|--cookie)\s+["']([^"']+)["']""", cleaned)
        lines = list(header_matches)
        for c in cookie_matches:
            lines.append(f"cookie: {c}")
        if lines:
            return "\n".join(lines)
        return text

    lines: List[str] = []
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok in ("-H", "--header") and i + 1 < len(tokens):
            lines.append(tokens[i + 1])
            i += 2
        elif tok in ("-b", "--cookie") and i + 1 < len(tokens):
            lines.append(f"cookie: {tokens[i + 1]}")
            i += 2
        else:
            i += 1
    return "\n".join(lines) if lines else text


def _login_sync(raw_input: str) -> Dict[str, Any]:
    normalized = _normalize_headers_input(raw_input)
    temp_path = AUTH_FILE.with_suffix(".tmp.json")
    try:
        ytmusicapi.setup(filepath=str(temp_path), headers_raw=normalized)
        yt = YTMusic(str(temp_path))
        account = yt.get_account_info()
        temp_path.replace(AUTH_FILE)
        reload_ytmusic()
        return {"authenticated": True, "account": account}
    except Exception:
        if temp_path.exists():
            temp_path.unlink(missing_ok=True)
        raise


async def login_with_headers(raw_input: str) -> Dict[str, Any]:
    return await asyncio.to_thread(_login_sync, raw_input)


def bootstrap_auth_from_env() -> bool:
    """Auto-initialize browser.json in cloud/serverless containers from YTM_AUTH_JSON or YTM_HEADERS."""
    if AUTH_FILE.exists():
        return True

    raw_json = (os.environ.get("YTM_AUTH_JSON") or "").strip()
    if raw_json:
        try:
            parsed = json.loads(raw_json)
            if isinstance(parsed, dict) and parsed.get("cookie"):
                AUTH_FILE.write_text(json.dumps(parsed, indent=2), encoding="utf-8")
                reload_ytmusic()
                return True
        except Exception:
            pass

    raw_headers = (os.environ.get("YTM_HEADERS") or "").strip()
    if raw_headers:
        try:
            _login_sync(raw_headers)
            return True
        except Exception:
            pass

    return False


def restore_auth_from_raw_if_missing(raw_headers: str) -> bool:
    """Re-hydrate /tmp/monoflow_data/browser.json across Vercel serverless cold starts."""
    if AUTH_FILE.exists() or not raw_headers.strip():
        return AUTH_FILE.exists()
    try:
        normalized = _normalize_headers_input(raw_headers)
        ytmusicapi.setup(filepath=str(AUTH_FILE), headers_raw=normalized)
        reload_ytmusic()
        return True
    except Exception:
        return False


def _get_auth_status_sync() -> Dict[str, Any]:
    if not AUTH_FILE.exists():
        return {"authenticated": False, "account": None}
    try:
        yt = get_ytmusic()
        account = yt.get_account_info()
        return {"authenticated": True, "account": account}
    except Exception as exc:
        return {
            "authenticated": False,
            "account": None,
            "expired": True,
            "error": str(exc),
        }


async def get_auth_status() -> Dict[str, Any]:
    return await asyncio.to_thread(_get_auth_status_sync)


async def logout_auth() -> None:
    if AUTH_FILE.exists():
        AUTH_FILE.unlink(missing_ok=True)
    reload_ytmusic()


def _upgrade_thumbnail(thumbnails: Optional[List[Dict[str, Any]]], video_id: Optional[str] = None) -> str:
    if not thumbnails:
        if video_id:
            return f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
        return ""

    best = max(thumbnails, key=lambda t: (t.get("width") or 0) * (t.get("height") or 0))
    url = best.get("url") or ""
    if "googleusercontent.com" in url or "ggpht.com" in url:
        url = re.sub(r"=w\d+-h\d+[^&]*", "=w544-h544-l90-rj", url)
    elif "i.ytimg.com/vi/" in url and video_id:
        if "default.jpg" in url or "mqdefault.jpg" in url:
            url = f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
    return url


def _parse_duration(duration_str: Optional[str], duration_seconds: Optional[int] = None) -> int:
    if isinstance(duration_seconds, int) and duration_seconds > 0:
        return duration_seconds
    if not duration_str or not isinstance(duration_str, str):
        return 0
    parts = [p.strip() for p in duration_str.split(":") if p.strip().isdigit()]
    if not parts:
        return 0
    total = 0
    for part in parts:
        total = total * 60 + int(part)
    return total


def _extract_artists(item: Dict[str, Any]) -> str:
    artists = item.get("artists")
    if isinstance(artists, list) and artists:
        names = [
            a.get("name", "").strip()
            for a in artists
            if isinstance(a, dict)
            and a.get("name")
            and a.get("name", "").strip().lower() not in ("various artists", "song", "video")
        ]
        if names:
            return ", ".join(names)
    for key in ("artist", "author", "subtitle"):
        val = item.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return "Unknown Artist"


def _is_quality_track(track: Optional[Dict[str, Any]]) -> bool:
    if not track:
        return False
    if track.get("artist") in ("", "Unknown Artist"):
        return False
    title_lower = (track.get("title") or "").lower()
    if "8d audio" in title_lower or "karaoke" in title_lower:
        return False
    album_lower = (track.get("album") or "").lower()
    if "remix compilation" in album_lower or "top hits playlist" in album_lower:
        return False
    return True


def normalize_track(item: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    video_id = item.get("videoId")
    if not video_id:
        return None

    title = (item.get("title") or "").strip()
    if not title:
        return None

    album_obj = item.get("album")
    album_name = ""
    album_id = ""
    if isinstance(album_obj, dict):
        album_name = album_obj.get("name") or ""
        album_id = album_obj.get("id") or ""
    elif isinstance(album_obj, str):
        album_name = album_obj

    artist_id = ""
    artists_raw = item.get("artists")
    if isinstance(artists_raw, list) and artists_raw and isinstance(artists_raw[0], dict):
        artist_id = artists_raw[0].get("id") or ""

    duration = _parse_duration(
        item.get("duration") or item.get("length"),
        item.get("duration_seconds"),
    )
    thumbs_raw = item.get("thumbnails") or item.get("thumbnail")
    thumbnail = _upgrade_thumbnail(
        thumbs_raw if isinstance(thumbs_raw, list) else None,
        video_id=video_id,
    )

    payload: Dict[str, Any] = {
        "videoId": video_id,
        "title": title,
        "artist": _extract_artists(item),
        "artistId": artist_id,
        "album": album_name,
        "albumId": album_id,
        "thumbnail": thumbnail,
        "duration": duration,
        "views": item.get("views") or "",
    }
    if item.get("played"):
        payload["playedLabel"] = item["played"]
    return payload


def _fetch_radio_mix_sync(video_id: str, limit: int = 20, require_seed_match: bool = False) -> List[Dict[str, Any]]:
    now = time.time()
    cached = _radio_cache.get(video_id)
    if cached and cached["expiresAt"] > now:
        if require_seed_match and not cached.get("seedMatched", True):
            return []
        return cached["tracks"][:limit]

    yt = get_ytmusic()
    tracks: List[Dict[str, Any]] = []
    seen: set[str] = {video_id}
    seed_matched = False
    try:
        wp = yt.get_watch_playlist(videoId=video_id, radio=True, limit=limit + 5)
        raw_tracks = wp.get("tracks") or []
        if raw_tracks and raw_tracks[0].get("videoId") == video_id:
            seed_matched = True
        if require_seed_match and not seed_matched:
            # Non-music YouTube video: YTMusic falls back to an unrelated generic random playlist!
            _radio_cache[video_id] = {"tracks": [], "seedMatched": False, "expiresAt": now + 900}
            return []
        for raw in raw_tracks:
            t = normalize_track(raw)
            if _is_quality_track(t) and t["videoId"] not in seen:
                seen.add(t["videoId"])
                tracks.append(t)
                if len(tracks) >= limit:
                    break
    except Exception:
        pass

    if tracks:
        _radio_cache[video_id] = {"tracks": tracks, "seedMatched": seed_matched, "expiresAt": now + 900}
    return tracks


async def fetch_radio_mix(video_id: str, limit: int = 20) -> List[Dict[str, Any]]:
    return await asyncio.to_thread(_fetch_radio_mix_sync, video_id, limit)


def _pick_distinct_seeds(seed_tracks: Optional[List[Dict[str, Any]]], max_seeds: int = 10) -> List[Dict[str, Any]]:
    if not seed_tracks:
        return []
    chosen: List[Dict[str, Any]] = []
    seen_artists: set[str] = set()
    for t in seed_tracks:
        vid = t.get("videoId")
        art = (t.get("artist") or "").split(",")[0].strip()
        if not vid or not art or art == "Unknown Artist":
            continue
        key = art.lower()
        if key in seen_artists:
            continue
        seen_artists.add(key)
        chosen.append({"videoId": vid, "artist": art, "title": t.get("title") or ""})
        if len(chosen) >= max_seeds:
            break
    return chosen


def _fetch_home_sync(seed_tracks: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    yt = get_ytmusic()
    sections: List[Dict[str, Any]] = []
    trending: List[Dict[str, Any]] = []
    seen_trending: set[str] = set()

    seeds = _pick_distinct_seeds(seed_tracks, max_seeds=10)

    def load_charts() -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        for country in ("ID", "US"):
            try:
                charts = yt.get_charts(country=country)
                for key in ("songs", "trending", "videos"):
                    block = charts.get(key)
                    items = block.get("items", []) if isinstance(block, dict) else []
                    for raw in items:
                        track = normalize_track(raw)
                        if _is_quality_track(track):
                            out.append(track)
            except Exception:
                pass
        return out

    def load_home_shelves() -> List[Dict[str, Any]]:
        out_shelves: List[Dict[str, Any]] = []
        try:
            home_shelves = yt.get_home(limit=8)
            for shelf in home_shelves:
                shelf_title = shelf.get("title") or "Curated"
                contents = shelf.get("contents") or []
                tracks: List[Dict[str, Any]] = []
                seen_shelf: set[str] = set()
                for raw in contents:
                    track = normalize_track(raw)
                    if _is_quality_track(track) and track["videoId"] not in seen_shelf:
                        seen_shelf.add(track["videoId"])
                        tracks.append(track)
                if len(tracks) >= 4:
                    out_shelves.append({"title": shelf_title, "tracks": tracks})
        except Exception:
            pass
        return out_shelves

    def load_seed_mix(seed: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        mix_tracks = _fetch_radio_mix_sync(seed["videoId"], limit=16, require_seed_match=True)
        if len(mix_tracks) >= 4:
            return {"artist": seed["artist"], "tracks": mix_tracks}
        return None

    def load_radio_curated_mix(title: str, seed_video_id: str) -> Optional[Dict[str, Any]]:
        try:
            tracks = _fetch_radio_mix_sync(seed_video_id, limit=16, require_seed_match=True)
            if len(tracks) >= 5:
                return {"title": title, "tracks": tracks[:15]}
        except Exception:
            pass
        return None

    # Use authentic YouTube Music Radio graph seeds instead of multi-word text search
    # (prevents YouTube search from fuzzy-matching artist "Hindia" -> Indian "Hindi" Bollywood tracks)
    curated_specs = [
        ("Indonesian Indie & Alternative Mix", "60gOh6eCrkw"),  # Barasuara, Reality Club, Perunggu, Bernadya, NIKI
        ("Late Night Chill & R&B Mix", "zNhtz0Lygik"),          # Daniel Caesar, NIKI, SZA, Joji, H.E.R.
        ("Global Pop & Viral Hits Mix", "DlFXDl_ROAM"),         # Bruno Mars, The Weeknd, Rex Orange County, SZA
    ]

    with ThreadPoolExecutor(max_workers=8) as pool:
        fut_charts = pool.submit(load_charts)
        fut_home = pool.submit(load_home_shelves)
        fut_seeds = [
            pool.submit(load_seed_mix, s) for s in seeds
        ]
        fut_curated = [
            pool.submit(load_radio_curated_mix, label, vid) for label, vid in curated_specs
        ]

        for t in fut_charts.result():
            if t["videoId"] not in seen_trending:
                seen_trending.add(t["videoId"])
                trending.append(t)

        # 1. Put Personalized Daily Mixes (only from verified YTM music tracks!) right at the top
        valid_mix_idx = 0
        for fut in fut_seeds:
            mix_res = fut.result()
            if mix_res:
                label = (
                    f"Daily Mix {valid_mix_idx + 1} • {mix_res['artist']} & Similar"
                    if valid_mix_idx < 2
                    else f"Because You Listened to {mix_res['artist']}"
                )
                sections.append({"title": label, "tracks": mix_res["tracks"]})
                valid_mix_idx += 1
                if valid_mix_idx >= 4:
                    break

        # 2. Add Curated Cohesive Genre/Vibe Mixes
        for fut in fut_curated:
            cur_shelf = fut.result()
            if cur_shelf:
                sections.append(cur_shelf)

        # 3. Add clean YouTube Music Home shelves (excluding Unknown Artist)
        existing_titles = {s["title"].lower() for s in sections}
        for shelf in fut_home.result():
            if shelf["title"].lower() not in existing_titles:
                sections.append(shelf)

    if len(trending) < 8 and sections:
        for t in sections[0]["tracks"]:
            if t["videoId"] not in seen_trending:
                seen_trending.add(t["videoId"])
                trending.append(t)

    featured = (
        sections[0]["tracks"][0]
        if sections and sections[0]["tracks"]
        else (trending[0] if trending else None)
    )

    return {
        "featured": featured,
        "trending": trending[:25],
        "sections": sections,
    }


async def get_home_feed(
    force_refresh: bool = False,
    seed_tracks: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    now = time.time()
    seeds = _pick_distinct_seeds(seed_tracks, max_seeds=4)
    seed_sig = "|".join(s["videoId"] for s in seeds)

    if (
        not force_refresh
        and _home_cache["data"] is not None
        and _home_cache["expires_at"] > now
        and _home_cache.get("seed_sig") == seed_sig
    ):
        return _home_cache["data"]

    data = await asyncio.to_thread(_fetch_home_sync, seed_tracks)
    if data.get("trending") or data.get("sections"):
        _home_cache["data"] = data
        _home_cache["expires_at"] = now + HOME_CACHE_TTL_SECONDS
        _home_cache["seed_sig"] = seed_sig
    return data


def _search_songs_sync(query: str, limit: int = 25) -> List[Dict[str, Any]]:
    yt = get_ytmusic()
    results = yt.search(query, filter="songs", limit=limit)
    normalized: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for raw in results:
        track = normalize_track(raw)
        if track and track["videoId"] not in seen:
            seen.add(track["videoId"])
            normalized.append(track)

    if len(normalized) < 5:
        try:
            video_results = yt.search(query, filter="videos", limit=10)
            for raw in video_results:
                track = normalize_track(raw)
                if track and track["videoId"] not in seen:
                    seen.add(track["videoId"])
                    normalized.append(track)
        except Exception:
            pass

    return normalized


async def search_songs(query: str, limit: int = 25) -> List[Dict[str, Any]]:
    if not query.strip():
        return []
    return await asyncio.to_thread(_search_songs_sync, query.strip(), limit)


def _fetch_ytm_history_sync(limit: int = 50) -> List[Dict[str, Any]]:
    if not is_authenticated():
        return []
    yt = get_ytmusic()
    raw_items = yt.get_history()
    normalized: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for raw in raw_items:
        track = normalize_track(raw)
        if track and track["videoId"] not in seen:
            seen.add(track["videoId"])
            track["source"] = "ytmusic"
            normalized.append(track)
        if len(normalized) >= limit:
            break
    return normalized


async def fetch_ytm_history(limit: int = 50) -> List[Dict[str, Any]]:
    try:
        return await asyncio.to_thread(_fetch_ytm_history_sync, limit)
    except Exception:
        return []


def _record_ytm_history_sync(video_id: str) -> bool:
    if not is_authenticated():
        return False
    yt = get_ytmusic()
    song = yt.get_song(video_id)
    resp = yt.add_history_item(song)
    return getattr(resp, "status_code", 0) in (200, 204)


async def record_ytm_history(video_id: str) -> bool:
    try:
        return await asyncio.to_thread(_record_ytm_history_sync, video_id)
    except Exception:
        return False


def _fetch_ytm_liked_songs_sync(limit: int = 100) -> List[Dict[str, Any]]:
    if not is_authenticated():
        return []
    yt = get_ytmusic()
    data = yt.get_liked_songs(limit=limit)
    tracks: List[Dict[str, Any]] = []
    for raw in data.get("tracks", []):
        track = normalize_track(raw)
        if track:
            tracks.append(track)
    return tracks


async def fetch_ytm_liked_songs(limit: int = 100) -> List[Dict[str, Any]]:
    return await asyncio.to_thread(_fetch_ytm_liked_songs_sync, limit)


def _sync_ytm_like_sync(video_id: str, liked: bool) -> bool:
    if not is_authenticated():
        return False
    yt = get_ytmusic()
    yt.rate_song(video_id, "LIKE" if liked else "INDIFFERENT")
    return True


async def sync_ytm_like(video_id: str, liked: bool) -> bool:
    try:
        return await asyncio.to_thread(_sync_ytm_like_sync, video_id, liked)
    except Exception:
        return False


def _normalize_ytm_playlist_tracks(raw_tracks: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    tracks: List[Dict[str, Any]] = []
    for raw in raw_tracks:
        track = normalize_track(raw)
        if track:
            if raw.get("setVideoId"):
                track["setVideoId"] = raw["setVideoId"]
            tracks.append(track)
    return tracks


def _fetch_single_ytm_playlist_sync(ytm_playlist_id: str) -> Optional[Dict[str, Any]]:
    if not is_authenticated():
        return None
    yt = get_ytmusic()
    pl_data = yt.get_playlist(ytm_playlist_id, limit=250)
    if not pl_data:
        return None
    title = (pl_data.get("title") or "YouTube Music Playlist").strip()
    description = (pl_data.get("description") or "").strip()
    tracks = _normalize_ytm_playlist_tracks(pl_data.get("tracks") or [])
    return {
        "ytmPlaylistId": ytm_playlist_id,
        "name": title,
        "description": description,
        "tracks": tracks,
    }


async def fetch_single_ytm_playlist(ytm_playlist_id: str) -> Optional[Dict[str, Any]]:
    return await asyncio.to_thread(_fetch_single_ytm_playlist_sync, ytm_playlist_id)


def _fetch_ytm_playlists_sync(limit: int = 30) -> List[Dict[str, Any]]:
    if not is_authenticated():
        return []
    yt = get_ytmusic()
    lib_playlists = yt.get_library_playlists(limit=limit) or []
    results: List[Dict[str, Any]] = []
    skip_ids = {"LM", "SE", "RDPN"}

    for item in lib_playlists:
        pid = (item.get("playlistId") or "").strip()
        if not pid or pid in skip_ids or pid.startswith("RD"):
            continue
        try:
            pl_detail = _fetch_single_ytm_playlist_sync(pid)
            if pl_detail:
                results.append(pl_detail)
        except Exception:
            continue
    return results


async def fetch_ytm_playlists(limit: int = 30) -> List[Dict[str, Any]]:
    return await asyncio.to_thread(_fetch_ytm_playlists_sync, limit)


def _create_ytm_playlist_sync(
    name: str, description: str = "", video_ids: Optional[List[str]] = None
) -> Optional[str]:
    if not is_authenticated():
        return None
    yt = get_ytmusic()
    res = yt.create_playlist(
        title=name.strip(),
        description=description.strip(),
        privacy_status="PRIVATE",
        video_ids=video_ids if video_ids else None,
    )
    if isinstance(res, str) and res.strip():
        return res.strip()
    return None


async def create_ytm_playlist(
    name: str, description: str = "", video_ids: Optional[List[str]] = None
) -> Optional[str]:
    try:
        return await asyncio.to_thread(_create_ytm_playlist_sync, name, description, video_ids)
    except Exception:
        return None


def _update_ytm_playlist_sync(
    ytm_playlist_id: str, name: Optional[str], description: Optional[str]
) -> bool:
    if not is_authenticated() or not ytm_playlist_id:
        return False
    yt = get_ytmusic()
    yt.edit_playlist(
        ytm_playlist_id,
        title=name.strip() if name else None,
        description=description.strip() if description is not None else None,
    )
    return True


async def update_ytm_playlist(
    ytm_playlist_id: str, name: Optional[str], description: Optional[str]
) -> bool:
    try:
        return await asyncio.to_thread(_update_ytm_playlist_sync, ytm_playlist_id, name, description)
    except Exception:
        return False


def _add_track_to_ytm_playlist_sync(ytm_playlist_id: str, video_id: str) -> Optional[str]:
    if not is_authenticated() or not ytm_playlist_id:
        return None
    yt = get_ytmusic()
    res = yt.add_playlist_items(ytm_playlist_id, [video_id], duplicates=True)
    if isinstance(res, dict):
        edits = res.get("playlistEditResults") or []
        if edits and isinstance(edits[0], dict):
            return edits[0].get("setVideoId")
    return None


async def add_track_to_ytm_playlist(ytm_playlist_id: str, video_id: str) -> Optional[str]:
    try:
        return await asyncio.to_thread(_add_track_to_ytm_playlist_sync, ytm_playlist_id, video_id)
    except Exception:
        return None


def _remove_track_from_ytm_playlist_sync(
    ytm_playlist_id: str, video_id: str, set_video_id: Optional[str] = None
) -> bool:
    if not is_authenticated() or not ytm_playlist_id:
        return False
    yt = get_ytmusic()
    resolved_set_id = set_video_id
    if not resolved_set_id:
        pl = yt.get_playlist(ytm_playlist_id, limit=250)
        for raw in pl.get("tracks") or []:
            if raw.get("videoId") == video_id and raw.get("setVideoId"):
                resolved_set_id = raw["setVideoId"]
                break
    if not resolved_set_id:
        return False
    yt.remove_playlist_items(
        ytm_playlist_id,
        [{"videoId": video_id, "setVideoId": resolved_set_id}],
    )
    return True


async def remove_track_from_ytm_playlist(
    ytm_playlist_id: str, video_id: str, set_video_id: Optional[str] = None
) -> bool:
    try:
        return await asyncio.to_thread(
            _remove_track_from_ytm_playlist_sync, ytm_playlist_id, video_id, set_video_id
        )
    except Exception:
        return False


_album_cache: Dict[str, Dict[str, Any]] = {}
_track_info_cache: Dict[str, Dict[str, Any]] = {}
DETAIL_CACHE_TTL = 1800


def _clean_artist_bio(raw_desc: Optional[str]) -> str:
    if not raw_desc:
        return ""
    cleaned = re.split(r"\n\s*From Wikipedia", raw_desc, maxsplit=1)[0].strip()
    return cleaned or raw_desc.strip()


def _fetch_album_view_sync(
    album_id: Optional[str] = None,
    video_id: Optional[str] = None,
    title: Optional[str] = None,
    artist: Optional[str] = None,
) -> Dict[str, Any]:
    yt = get_ytmusic()
    resolved_album_id = (album_id or "").strip()
    watch_tracks: List[Dict[str, Any]] = []

    if not resolved_album_id and video_id:
        try:
            wp = yt.get_watch_playlist(videoId=video_id, limit=8)
            watch_tracks = wp.get("tracks") or []
            if watch_tracks:
                alb_ref = watch_tracks[0].get("album")
                if isinstance(alb_ref, dict) and alb_ref.get("id"):
                    resolved_album_id = alb_ref["id"]
        except Exception:
            pass

    if not resolved_album_id and (title or artist):
        q = f"{title or ''} {artist or ''}".strip()
        if q:
            try:
                alb_results = yt.search(q, filter="albums", limit=3)
                for cand in alb_results:
                    if cand.get("browseId"):
                        resolved_album_id = cand["browseId"]
                        break
            except Exception:
                pass

    now = time.time()
    if resolved_album_id:
        cached = _album_cache.get(resolved_album_id)
        if cached and cached["expiresAt"] > now:
            return cached["data"]

        try:
            alb = yt.get_album(resolved_album_id)
            alb_title = alb.get("title") or title or "Album"
            alb_thumb = _upgrade_thumbnail(alb.get("thumbnails"), video_id=video_id)
            alb_artist = _extract_artists(alb)
            if alb_artist == "Unknown Artist" and artist:
                alb_artist = artist

            normalized_tracks: List[Dict[str, Any]] = []
            for raw in alb.get("tracks") or []:
                t = normalize_track(raw)
                if t:
                    if not raw.get("thumbnails") and alb_thumb:
                        t["thumbnail"] = alb_thumb
                    if not t.get("album"):
                        t["album"] = alb_title
                    t["albumId"] = resolved_album_id
                    if t["artist"] == "Unknown Artist" and alb_artist:
                        t["artist"] = alb_artist
                    normalized_tracks.append(t)

            payload = {
                "albumId": resolved_album_id,
                "title": alb_title,
                "type": alb.get("type") or "Album",
                "artist": alb_artist,
                "year": str(alb.get("year") or ""),
                "thumbnail": alb_thumb,
                "description": _clean_artist_bio(alb.get("description")),
                "trackCount": len(normalized_tracks),
                "durationText": alb.get("duration") or "",
                "tracks": normalized_tracks,
            }
            _album_cache[resolved_album_id] = {
                "data": payload,
                "expiresAt": now + DETAIL_CACHE_TTL,
            }
            return payload
        except Exception:
            pass

    # Fallback Single view if track has no album browseId on YTMusic
    fallback_tracks: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for raw in watch_tracks:
        t = normalize_track(raw)
        if t and t["videoId"] not in seen:
            seen.add(t["videoId"])
            fallback_tracks.append(t)

    lead = fallback_tracks[0] if fallback_tracks else None
    return {
        "albumId": "",
        "title": (lead.get("album") if lead and lead.get("album") else title) or "Single",
        "type": "Single",
        "artist": (lead.get("artist") if lead else artist) or "Unknown Artist",
        "year": "",
        "thumbnail": (lead.get("thumbnail") if lead else _upgrade_thumbnail(None, video_id=video_id)),
        "description": "",
        "trackCount": len(fallback_tracks),
        "durationText": "",
        "tracks": fallback_tracks,
    }


async def fetch_album_view(
    album_id: Optional[str] = None,
    video_id: Optional[str] = None,
    title: Optional[str] = None,
    artist: Optional[str] = None,
) -> Dict[str, Any]:
    return await asyncio.to_thread(_fetch_album_view_sync, album_id, video_id, title, artist)


def _fetch_track_details_sync(
    video_id: str, title: Optional[str] = None, artist: Optional[str] = None
) -> Dict[str, Any]:
    now = time.time()
    cached = _track_info_cache.get(video_id)
    if cached and cached["expiresAt"] > now:
        return cached["data"]

    yt = get_ytmusic()
    artists_meta: List[Dict[str, str]] = []
    album_name = ""
    album_id = ""
    album_year = ""
    next_suggestion: Optional[Dict[str, Any]] = None

    try:
        wp = yt.get_watch_playlist(videoId=video_id, limit=5)
        wp_tracks = wp.get("tracks") or []
        if wp_tracks:
            t0 = wp_tracks[0]
            for a in t0.get("artists") or []:
                if isinstance(a, dict) and a.get("name"):
                    artists_meta.append(
                        {"name": a["name"].strip(), "id": a.get("id") or ""}
                    )
            alb_ref = t0.get("album")
            if isinstance(alb_ref, dict):
                album_name = alb_ref.get("name") or ""
                album_id = alb_ref.get("id") or ""
            if t0.get("year"):
                album_year = str(t0["year"])

            for cand in wp_tracks[1:]:
                norm = normalize_track(cand)
                if norm and norm["videoId"] != video_id:
                    next_suggestion = norm
                    break
    except Exception:
        pass

    if not artists_meta and artist:
        for idx, part in enumerate(artist.split(",")):
            clean_p = part.strip()
            if clean_p:
                artists_meta.append({"name": clean_p, "id": "" if idx > 0 else ""})

    primary_artist_name = artists_meta[0]["name"] if artists_meta else (artist or "Unknown Artist")
    primary_artist_id = artists_meta[0]["id"] if artists_meta else ""

    if not primary_artist_id and primary_artist_name and primary_artist_name != "Unknown Artist":
        try:
            art_search = yt.search(primary_artist_name, filter="artists", limit=1)
            if art_search and art_search[0].get("browseId"):
                primary_artist_id = art_search[0]["browseId"]
        except Exception:
            pass

    about_artist: Dict[str, Any] = {
        "name": primary_artist_name,
        "artistId": primary_artist_id,
        "subscribers": "",
        "views": "",
        "description": "",
        "thumbnail": "",
    }

    if primary_artist_id:
        try:
            art_data = yt.get_artist(primary_artist_id)
            about_artist["name"] = art_data.get("name") or primary_artist_name
            about_artist["subscribers"] = art_data.get("subscribers") or ""
            about_artist["views"] = art_data.get("views") or ""
            about_artist["description"] = _clean_artist_bio(art_data.get("description"))
            about_artist["thumbnail"] = _upgrade_thumbnail(art_data.get("thumbnails"))
        except Exception:
            pass

    if album_id and not album_year:
        try:
            alb_cached = _album_cache.get(album_id)
            if alb_cached and alb_cached["expiresAt"] > now:
                album_year = alb_cached["data"].get("year") or ""
            else:
                alb_info = yt.get_album(album_id)
                album_year = str(alb_info.get("year") or "")
        except Exception:
            pass

    credits: List[Dict[str, str]] = []
    for idx, a in enumerate(artists_meta):
        credits.append(
            {
                "name": a["name"],
                "role": "Main Artist" if idx == 0 else "Featured Artist",
            }
        )

    if album_name:
        credits.append(
            {
                "name": f"{album_name}{f' ({album_year})' if album_year else ''}",
                "role": "Album",
            }
        )

    credits.append({"name": "YouTube Music", "role": "Source"})

    payload = {
        "videoId": video_id,
        "title": title or "",
        "album": album_name,
        "albumId": album_id,
        "year": album_year,
        "aboutArtist": about_artist,
        "credits": credits,
        "nextSuggestion": next_suggestion,
    }
    _track_info_cache[video_id] = {"data": payload, "expiresAt": now + DETAIL_CACHE_TTL}
    return payload


async def fetch_track_details(
    video_id: str, title: Optional[str] = None, artist: Optional[str] = None
) -> Dict[str, Any]:
    return await asyncio.to_thread(_fetch_track_details_sync, video_id, title, artist)
