from __future__ import annotations

import asyncio
import base64
from contextlib import asynccontextmanager
import html
import json
import os
from pathlib import Path
import re
import secrets
import socket
from typing import Any, Dict, List, Optional, Tuple

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import (
    FileResponse,
    HTMLResponse,
    JSONResponse,
    RedirectResponse,
    Response,
    StreamingResponse,
)

import database
from models import (
    BrowserAuthPayload,
    HistoryPayload,
    PlaylistCreate,
    PlaylistReorderPayload,
    PlaylistUpdate,
    TrackPayload,
)
from services.google_oauth_service import (
    add_oauth_playlist_item,
    build_google_authorize_url,
    build_ytmusic_for_oauth,
    create_oauth_playlist,
    ensure_fresh_session,
    exchange_code_for_session,
    fetch_oauth_liked_songs,
    fetch_oauth_playlists,
    is_google_oauth_configured,
    rate_oauth_video,
    remove_oauth_playlist_item,
    sign_session_payload,
    update_oauth_playlist,
    verify_session_token,
)
from services.lyrics_service import fetch_lyrics
from services.music_service import (
    add_track_to_ytm_playlist,
    bootstrap_auth_from_env,
    create_ytm_playlist,
    fetch_album_view,
    fetch_radio_mix,
    fetch_single_ytm_playlist,
    fetch_track_details,
    fetch_ytm_history,
    fetch_ytm_liked_songs,
    fetch_ytm_playlists,
    get_auth_status,
    get_home_feed,
    is_authenticated,
    login_with_headers,
    logout_auth,
    normalize_track,
    record_ytm_history,
    remove_track_from_ytm_playlist,
    restore_auth_from_raw_if_missing,
    search_songs,
    sync_ytm_like,
    update_ytm_playlist,
)
from services.stream_service import (
    get_audio_stream,
    get_cached_headers,
    get_video_stream,
    invalidate_stream_cache,
)

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
_proxy_http_client: Optional[httpx.AsyncClient] = None


def _get_proxy_http_client() -> httpx.AsyncClient:
    global _proxy_http_client
    if _proxy_http_client is None or _proxy_http_client.is_closed:
        _proxy_http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(25.0, connect=8.0),
            follow_redirects=True,
            limits=httpx.Limits(max_keepalive_connections=25, max_connections=60),
        )
    return _proxy_http_client


def _detect_local_ips() -> List[str]:
    ips: List[str] = []
    seen: set[str] = set()
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            primary = s.getsockname()[0]
            if primary and not primary.startswith("127."):
                seen.add(primary)
                ips.append(primary)
    except Exception:
        pass
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and not ip.startswith("169.254.") and ip not in seen:
                seen.add(ip)
                ips.append(ip)
    except Exception:
        pass
    return ips


def _sanitize_client_id(raw: Optional[str]) -> str:
    if not raw:
        return "default"
    cleaned = re.sub(r"[^a-zA-Z0-9:_-]", "", raw.strip())[:64]
    return cleaned or "default"


def _resolve_public_origin(request: Request, explicit_origin: Optional[str] = None) -> str:
    if explicit_origin and re.match(r"^https?://[a-zA-Z0-9._:-]+$", explicit_origin.strip()):
        return explicit_origin.strip().rstrip("/")
    fwd_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip()
    fwd_host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    if fwd_host:
        scheme = fwd_proto or ("https" if not fwd_host.startswith(("localhost", "127.0.0.1")) else "http")
        return f"{scheme}://{fwd_host}"
    return str(request.base_url).rstrip("/")


async def _get_request_auth(request: Request) -> Tuple[str, Optional[Dict[str, Any]], Optional[str]]:
    """
    Returns (user_id, google_oauth_session, refreshed_signed_token).
    Isolates each logged-in Google user (and each anonymous browser via X-Client-Id).
    """
    raw_tok = (
        request.headers.get("x-monoflow-oauth")
        or request.cookies.get("monoflow_oauth")
        or ""
    ).strip()
    if raw_tok:
        verified = verify_session_token(raw_tok)
        if verified and verified.get("uid") and verified.get("access_token"):
            fresh_session, was_refreshed = await ensure_fresh_session(verified)
            new_tok = sign_session_payload(fresh_session) if was_refreshed else None
            return fresh_session["uid"], fresh_session, new_tok

    client_id = _sanitize_client_id(request.headers.get("x-client-id"))
    if is_authenticated():
        return "ytm_browser" if client_id != "default" else "default", None, None
    return client_id, None, None


async def _initial_cloud_sync() -> None:
    try:
        if not is_authenticated():
            return
        existing_likes = await database.get_liked_songs("default")
        if not existing_likes:
            ytm_likes = await fetch_ytm_liked_songs(limit=100)
            for track in reversed(ytm_likes):
                await database.add_liked_song(
                    video_id=track["videoId"],
                    title=track["title"],
                    artist=track["artist"],
                    album=track.get("album", ""),
                    thumbnail=track.get("thumbnail", ""),
                    duration=track.get("duration", 0),
                    user_id="default",
                )
    except Exception:
        pass


_runtime_ready = False
_runtime_lock = asyncio.Lock()


async def _ensure_runtime_ready() -> None:
    global _runtime_ready
    if _runtime_ready:
        return
    async with _runtime_lock:
        if _runtime_ready:
            return
        await database.init_db()
        if os.environ.get("AUTO_LOGIN_OWNER") == "1":
            await asyncio.to_thread(bootstrap_auth_from_env)
            if is_authenticated():
                asyncio.create_task(_initial_cloud_sync())
        _runtime_ready = True


@asynccontextmanager
async def lifespan(_: FastAPI):
    await _ensure_runtime_ready()
    yield


app = FastAPI(title="MONOFLOW API", version="2.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https?://.*|capacitor://.*|ionic://.*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Refreshed-OAuth"],
)


def _get_app_passcode() -> str:
    return (os.environ.get("APP_PASSCODE") or "").strip()


def _is_request_authorized(request: Request) -> bool:
    passcode = _get_app_passcode()
    if not passcode:
        return True
    candidate = (
        request.headers.get("x-monoflow-key")
        or request.query_params.get("token")
        or ""
    ).strip()
    if not candidate:
        return False
    return secrets.compare_digest(candidate, passcode)


@app.middleware("http")
async def passcode_and_session_middleware(request: Request, call_next):
    await _ensure_runtime_ready()
    path = request.url.path
    public_api_paths = {
        "/api/health",
        "/api/auth/passcode-status",
        "/api/auth/google/login",
        "/api/auth/google/callback",
    }
    if (
        request.method != "OPTIONS"
        and path.startswith("/api/")
        and path not in public_api_paths
    ):
        if not _is_request_authorized(request):
            return JSONResponse(
                status_code=401,
                content={"detail": "Passcode required", "passcodeRequired": True},
            )
        if not is_authenticated() and not request.headers.get("x-monoflow-oauth"):
            session_b64 = request.headers.get("x-ytm-session")
            if session_b64:
                try:
                    raw = base64.b64decode(session_b64).decode("utf-8")
                    await asyncio.to_thread(restore_auth_from_raw_if_missing, raw)
                except Exception:
                    pass

    user_id, oauth_session, refreshed_tok = await _get_request_auth(request)
    request.state.user_id = user_id
    request.state.oauth_session = oauth_session

    response = await call_next(request)
    if refreshed_tok:
        response.headers["X-Refreshed-OAuth"] = refreshed_tok
    return response


@app.get("/api/health")
async def health():
    return {"status": "ok", "version": "2.1.0"}


@app.get("/api/auth/passcode-status")
async def passcode_status(request: Request):
    passcode = _get_app_passcode()
    return {
        "passcodeRequired": bool(passcode),
        "unlocked": _is_request_authorized(request),
    }


@app.get("/api/server-info")
async def server_info(request: Request):
    port = request.url.port or int(os.environ.get("PORT") or 8000)
    ips = _detect_local_ips()
    lan_urls = [f"http://{ip}:{port}" for ip in ips]
    oauth_session = getattr(request.state, "oauth_session", None)
    return {
        "status": "ok",
        "version": "2.1.0",
        "port": port,
        "lanUrls": lan_urls,
        "googleOAuthConfigured": is_google_oauth_configured(),
        "passcodeRequired": bool(_get_app_passcode()),
        "authenticated": bool(oauth_session) or is_authenticated(),
    }


# --- Official Google OAuth 2.0 Sign-In ("Continue with Google") ---
@app.get("/api/auth/google/login")
async def api_google_login(
    request: Request,
    mode: str = Query(default="popup"),
    origin: Optional[str] = Query(default=None),
):
    if not is_google_oauth_configured():
        raise HTTPException(
            status_code=400,
            detail="GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum dipasang di Environment Variables.",
        )
    pub_origin = _resolve_public_origin(request, explicit_origin=origin)
    redirect_uri = f"{pub_origin}/api/auth/google/callback"
    auth_url = build_google_authorize_url(redirect_uri=redirect_uri, mode=mode)
    return RedirectResponse(url=auth_url, status_code=302)


@app.get("/api/auth/google/callback")
async def api_google_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
):
    if error:
        safe_err = html.escape(error)
        return HTMLResponse(
            f"<html><body style='background:#09090B;color:#FAFAFA;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh'>"
            f"<div style='text-align:center'><h3>Sign-in dibatalkan ({safe_err})</h3>"
            f"<script>setTimeout(()=>{{if(window.opener)window.close();else location.href='/';}},1500);</script></div></body></html>"
        )
    if not code:
        raise HTTPException(status_code=400, detail="Missing authorization code")

    state_data = verify_session_token(state or "") or {}
    redirect_uri = state_data.get("ru") or f"{_resolve_public_origin(request)}/api/auth/google/callback"

    try:
        session_data = await exchange_code_for_session(code=code, redirect_uri=redirect_uri)
    except Exception as exc:
        safe_msg = html.escape(str(exc))
        return HTMLResponse(
            f"<html><body style='background:#09090B;color:#FAFAFA;font-family:sans-serif;padding:2rem;text-align:center'>"
            f"<h3>Gagal Login Google</h3><p style='color:#A1A1AA;font-size:13px'>{safe_msg}</p>"
            f"<p><a href='/' style='color:#34d399'>Kembali ke MONOFLOW</a></p></body></html>",
            status_code=400,
        )

    user_id = session_data["uid"]
    access_token = session_data["access_token"]
    signed_token = sign_session_payload(session_data)

    # Pre-sync initial Liked Songs & Playlists in background/fast pass
    try:
        likes, playlists = await asyncio.gather(
            fetch_oauth_liked_songs(access_token, limit=50),
            fetch_oauth_playlists(access_token, limit=20),
        )
        for track in reversed(likes):
            await database.add_liked_song(
                video_id=track["videoId"],
                title=track["title"],
                artist=track["artist"],
                album=track.get("album", ""),
                thumbnail=track.get("thumbnail", ""),
                duration=track.get("duration", 0),
                user_id=user_id,
            )
        for pl in reversed(playlists):
            await database.upsert_ytm_playlist(
                ytm_playlist_id=pl["ytmPlaylistId"],
                name=pl["name"],
                description=pl["description"],
                tracks=pl["tracks"],
                user_id=user_id,
            )
    except Exception:
        pass

    token_js = json.dumps(signed_token)
    html_body = f"""<!doctype html>
<html>
<head><meta charset="utf-8"><title>Signing in to MONOFLOW...</title></head>
<body style="background:#09090B;color:#FAFAFA;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
  <div style="text-align:center">
    <p style="font-size:15px;font-weight:600">Berhasil masuk! Menghubungkan ke MONOFLOW...</p>
  </div>
  <script>
    (function() {{
      var tok = {token_js};
      try {{ localStorage.setItem('monoflow_google_oauth', tok); }} catch (e) {{}}
      if (window.opener && !window.opener.closed) {{
        try {{
          window.opener.postMessage({{ type: 'monoflow:oauth-success', token: tok }}, '*');
          window.close();
          return;
        }} catch (e) {{}}
      }}
      window.location.replace('/#monoflow_oauth=' + encodeURIComponent(tok));
    }})();
  </script>
</body>
</html>"""
    resp = HTMLResponse(content=html_body)
    resp.set_cookie(
        key="monoflow_oauth",
        value=signed_token,
        max_age=86400 * 180,
        httponly=True,
        samesite="lax",
        secure=redirect_uri.startswith("https://"),
    )
    return resp


# --- Account Status, Legacy Fallback & Sync ---
@app.get("/api/auth/status")
async def api_auth_status(request: Request):
    pub_origin = _resolve_public_origin(request)
    callback_hint = f"{pub_origin}/api/auth/google/callback"
    oauth_cfg = is_google_oauth_configured()

    oauth_session = getattr(request.state, "oauth_session", None)
    if oauth_session:
        return {
            "authenticated": True,
            "authMethod": "google",
            "googleOAuthConfigured": oauth_cfg,
            "redirectUriHint": callback_hint,
            "account": oauth_session.get("account"),
        }

    legacy = await get_auth_status()
    return {
        **legacy,
        "authMethod": "browser" if legacy.get("authenticated") else None,
        "googleOAuthConfigured": oauth_cfg,
        "redirectUriHint": callback_hint,
    }


@app.post("/api/auth/login")
async def api_auth_login(payload: BrowserAuthPayload):
    try:
        res = await login_with_headers(payload.headers_raw)
        return {
            **res,
            "authMethod": "browser",
            "googleOAuthConfigured": is_google_oauth_configured(),
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"YouTube Music login failed: {exc}") from exc


@app.post("/api/auth/logout")
async def api_auth_logout(request: Request):
    if not getattr(request.state, "oauth_session", None):
        await logout_auth()
    resp = JSONResponse(
        {
            "authenticated": False,
            "account": None,
            "googleOAuthConfigured": is_google_oauth_configured(),
        }
    )
    resp.delete_cookie("monoflow_oauth")
    return resp


@app.post("/api/auth/sync-likes")
async def api_auth_sync_likes(request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session

    if oauth_session:
        try:
            ytm_likes = await fetch_oauth_liked_songs(oauth_session["access_token"], limit=75)
            await database.replace_liked_songs(ytm_likes, user_id=user_id)
            items = await database.get_liked_songs(user_id=user_id)
            return {"syncedCount": len(ytm_likes), "tracks": items}
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to sync Liked Songs: {exc}") from exc

    if not is_authenticated():
        raise HTTPException(status_code=401, detail="Sign in with Google first")
    try:
        ytm_likes = await fetch_ytm_liked_songs(limit=100)
        for track in reversed(ytm_likes):
            await database.add_liked_song(
                video_id=track["videoId"],
                title=track["title"],
                artist=track["artist"],
                album=track.get("album", ""),
                thumbnail=track.get("thumbnail", ""),
                duration=track.get("duration", 0),
                user_id=user_id,
            )
        items = await database.get_liked_songs(user_id=user_id)
        return {"syncedCount": len(ytm_likes), "tracks": items}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to sync Liked Songs: {exc}") from exc


@app.post("/api/auth/sync-playlists")
async def api_auth_sync_playlists(request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session

    if oauth_session:
        try:
            ytm_playlists = await fetch_oauth_playlists(oauth_session["access_token"], limit=25)
            for pl in reversed(ytm_playlists):
                await database.upsert_ytm_playlist(
                    ytm_playlist_id=pl["ytmPlaylistId"],
                    name=pl["name"],
                    description=pl["description"],
                    tracks=pl["tracks"],
                    user_id=user_id,
                )
            all_playlists = await database.get_playlists(user_id=user_id)
            return {"syncedCount": len(ytm_playlists), "playlists": all_playlists}
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to sync Playlists: {exc}") from exc

    if not is_authenticated():
        raise HTTPException(status_code=401, detail="Sign in with Google first")
    try:
        ytm_playlists = await fetch_ytm_playlists(limit=30)
        for pl in reversed(ytm_playlists):
            await database.upsert_ytm_playlist(
                ytm_playlist_id=pl["ytmPlaylistId"],
                name=pl["name"],
                description=pl["description"],
                tracks=pl["tracks"],
                user_id=user_id,
            )
        all_playlists = await database.get_playlists(user_id=user_id)
        return {"syncedCount": len(ytm_playlists), "playlists": all_playlists}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to sync Playlists: {exc}") from exc


@app.get("/api/home")
async def api_home(request: Request, refresh: bool = Query(default=False)):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    try:
        recent_history = await database.get_play_history(limit=8, user_id=user_id)
        liked = await database.get_liked_songs(user_id=user_id)
        # Auto-hydrate liked songs on fresh serverless cold-start for Google-authenticated users
        if not liked and oauth_session:
            try:
                ytm_likes = await fetch_oauth_liked_songs(oauth_session["access_token"], limit=30)
                await database.replace_liked_songs(ytm_likes, user_id=user_id)
                liked = await database.get_liked_songs(user_id=user_id)
            except Exception:
                pass
        seeds = recent_history + liked[:8]
        return await get_home_feed(force_refresh=refresh, seed_tracks=seeds)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to fetch home feed: {exc}") from exc


@app.get("/api/radio/{video_id}")
async def api_radio(video_id: str, limit: int = Query(default=20, ge=5, le=40)):
    try:
        tracks = await fetch_radio_mix(video_id=video_id, limit=limit)
        return {"videoId": video_id, "tracks": tracks}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to generate radio mix: {exc}") from exc


@app.get("/api/search")
async def api_search(q: str = Query(..., min_length=1), limit: int = Query(default=25, ge=1, le=50)):
    try:
        results = await search_songs(q, limit=limit)
        return {"query": q, "results": results}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Search failed: {exc}") from exc


@app.get("/api/album")
async def api_album(
    albumId: Optional[str] = Query(default=None),
    videoId: Optional[str] = Query(default=None),
    title: Optional[str] = Query(default=None),
    artist: Optional[str] = Query(default=None),
):
    try:
        return await fetch_album_view(
            album_id=albumId, video_id=videoId, title=title, artist=artist
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to fetch album: {exc}") from exc


@app.get("/api/track-info/{video_id}")
async def api_track_info(
    video_id: str,
    title: Optional[str] = Query(default=None),
    artist: Optional[str] = Query(default=None),
):
    try:
        return await fetch_track_details(video_id=video_id, title=title, artist=artist)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to fetch track info: {exc}") from exc


@app.get("/api/stream/{video_id}")
async def api_stream(
    video_id: str,
    refresh: bool = Query(default=False),
    container: str = Query(default="m4a"),
    title: Optional[str] = Query(default=None),
    artist: Optional[str] = Query(default=None),
    duration: Optional[int] = Query(default=None),
):
    try:
        return await get_audio_stream(
            video_id,
            force_refresh=refresh,
            prefer_container=container,
            title=title,
            artist=artist,
            expected_duration=duration,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Stream extraction failed: {exc}") from exc


@app.get("/api/video/{video_id}")
async def api_video(video_id: str):
    try:
        return await get_video_stream(video_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Video stream extraction failed: {exc}") from exc


@app.get("/api/video/{video_id}/proxy")
async def api_video_proxy(video_id: str, request: Request):
    try:
        video_info = await get_video_stream(video_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Video stream extraction failed: {exc}") from exc

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
    }
    MAX_PROXY_CHUNK = 3_500_000  # 3.5 MB chunk cap to stay safely below Vercel 4.5 MB limit
    range_header = request.headers.get("range")
    if range_header:
        m = re.match(r"bytes=(\d+)-(\d*)", range_header.strip())
        if m:
            start = int(m.group(1))
            end_str = m.group(2)
            if not end_str or (int(end_str) - start) >= MAX_PROXY_CHUNK:
                headers["Range"] = f"bytes={start}-{start + MAX_PROXY_CHUNK - 1}"
            else:
                headers["Range"] = range_header
        else:
            headers["Range"] = range_header
    else:
        headers["Range"] = f"bytes=0-{MAX_PROXY_CHUNK - 1}"

    client = httpx.AsyncClient(timeout=30.0, follow_redirects=True)
    req = client.build_request("GET", video_info["videoUrl"], headers=headers)
    upstream = await client.send(req, stream=True)

    if upstream.status_code >= 400:
        await upstream.aclose()
        await client.aclose()
        raise HTTPException(status_code=upstream.status_code, detail="Upstream video stream rejected request")

    response_headers = {}
    for h in ("content-type", "content-length", "content-range", "accept-ranges"):
        if h in upstream.headers:
            response_headers[h] = upstream.headers[h]

    async def stream_bytes():
        try:
            async for chunk in upstream.aiter_bytes(chunk_size=65536):
                yield chunk
        finally:
            await upstream.aclose()
            await client.aclose()

    return StreamingResponse(
        stream_bytes(),
        status_code=upstream.status_code,
        headers=response_headers,
        media_type=upstream.headers.get("content-type", "video/mp4"),
    )


@app.api_route("/api/stream/{video_id}/proxy", methods=["GET", "HEAD"])
async def api_stream_proxy(
    video_id: str,
    request: Request,
    container: str = Query(default="m4a"),
    refresh: bool = Query(default=False),
    title: Optional[str] = Query(default=None),
    artist: Optional[str] = Query(default=None),
):
    MAX_PROXY_CHUNK = 3_500_000  # 3.5 MB chunk cap to stay safely below Vercel 4.5 MB limit
    range_header = request.headers.get("range")
    computed_range = f"bytes=0-{MAX_PROXY_CHUNK - 1}"
    if range_header:
        m = re.match(r"bytes=(\d+)-(\d*)", range_header.strip())
        if m:
            start = int(m.group(1))
            end_str = m.group(2)
            if not end_str or (int(end_str) - start) >= MAX_PROXY_CHUNK:
                computed_range = f"bytes={start}-{start + MAX_PROXY_CHUNK - 1}"
            else:
                computed_range = range_header
        else:
            computed_range = range_header

    client = _get_proxy_http_client()
    skip_profiles: set[str] = set()
    upstream: Optional[httpx.Response] = None
    stream_info: Optional[Dict[str, Any]] = None
    last_status = 502

    for attempt in range(2):
        try:
            stream_info = await get_audio_stream(
                video_id,
                force_refresh=(refresh or attempt > 0),
                prefer_container=container,
                title=title,
                artist=artist,
                force_relink=(attempt > 0),
            )
        except Exception as exc:
            if attempt == 0:
                raise HTTPException(status_code=502, detail=f"Stream extraction failed: {exc}") from exc
            break

        cached_hdrs = get_cached_headers(video_id, container)
        headers: Dict[str, str] = {
            "User-Agent": cached_hdrs.get(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
            ),
            "Accept": cached_hdrs.get("Accept", "*/*"),
            "Accept-Language": cached_hdrs.get("Accept-Language", "en-US,en;q=0.9"),
            "Range": computed_range,
        }

        try:
            req = client.build_request("GET", stream_info["streamUrl"], headers=headers)
            cand_resp = await client.send(req, stream=True)
            if cand_resp.status_code < 400:
                upstream = cand_resp
                break
            last_status = cand_resp.status_code
            await cand_resp.aclose()
        except httpx.HTTPError:
            last_status = 502

        failed_prof = invalidate_stream_cache(video_id)
        if failed_prof:
            skip_profiles.add(failed_prof)

    if upstream is None or stream_info is None:
        raise HTTPException(status_code=last_status, detail="Upstream audio stream rejected request")

    response_headers = {"accept-ranges": "bytes"}
    for h in ("content-type", "content-length", "content-range", "accept-ranges"):
        if h in upstream.headers:
            response_headers[h] = upstream.headers[h]
    if stream_info.get("duration"):
        response_headers["x-track-duration"] = str(stream_info["duration"])

    default_mime = "audio/webm" if stream_info.get("format") == "WEBM" else "audio/mp4"
    media_type = upstream.headers.get("content-type", default_mime)

    if request.method == "HEAD":
        await upstream.aclose()
        return Response(
            status_code=upstream.status_code,
            headers=response_headers,
            media_type=media_type,
        )

    async def stream_bytes():
        try:
            async for chunk in upstream.aiter_bytes(chunk_size=16384):
                yield chunk
        finally:
            await upstream.aclose()

    return StreamingResponse(
        stream_bytes(),
        status_code=upstream.status_code,
        headers=response_headers,
        media_type=media_type,
    )


@app.get("/api/lyrics")
async def api_lyrics(
    track: str = Query(..., min_length=1),
    artist: str = Query(default=""),
    duration: Optional[int] = Query(default=None),
):
    try:
        return await fetch_lyrics(track=track, artist=artist, duration=duration)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Lyrics lookup failed: {exc}") from exc


# --- Likes CRUD ---
@app.get("/api/likes")
async def api_get_likes(request: Request):
    items = await database.get_liked_songs(user_id=request.state.user_id)
    return {"tracks": items}


@app.post("/api/likes")
async def api_add_like(payload: TrackPayload, request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    item = await database.add_liked_song(
        video_id=payload.video_id,
        title=payload.title,
        artist=payload.artist,
        album=payload.album,
        thumbnail=payload.thumbnail,
        duration=payload.duration,
        user_id=user_id,
    )
    if oauth_session:
        asyncio.create_task(rate_oauth_video(oauth_session["access_token"], payload.video_id, True))
    elif is_authenticated():
        asyncio.create_task(sync_ytm_like(payload.video_id, True))
    return {"track": item}


@app.delete("/api/likes/{video_id}")
async def api_remove_like(video_id: str, request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    deleted = await database.remove_liked_song(video_id, user_id=user_id)
    if oauth_session:
        asyncio.create_task(rate_oauth_video(oauth_session["access_token"], video_id, False))
    elif is_authenticated():
        asyncio.create_task(sync_ytm_like(video_id, False))
    if not deleted:
        raise HTTPException(status_code=404, detail="Track not found in liked songs")
    return {"deleted": True, "videoId": video_id}


# --- Playlists CRUD + YouTube / YTM 2-Way Sync ---
@app.get("/api/playlists")
async def api_get_playlists(request: Request):
    playlists = await database.get_playlists(user_id=request.state.user_id)
    return {"playlists": playlists}


@app.post("/api/playlists")
async def api_create_playlist(payload: PlaylistCreate, request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    ytm_pid: Optional[str] = None

    if payload.sync_to_ytm:
        if oauth_session:
            ytm_pid = await create_oauth_playlist(
                oauth_session["access_token"],
                name=payload.name,
                description=payload.description,
            )
        elif is_authenticated():
            ytm_pid = await create_ytm_playlist(name=payload.name, description=payload.description)

    playlist = await database.create_playlist(
        name=payload.name,
        description=payload.description,
        ytm_playlist_id=ytm_pid,
        user_id=user_id,
    )
    return {"playlist": playlist}


@app.get("/api/playlists/{playlist_id}")
async def api_get_playlist(playlist_id: int, request: Request):
    playlist = await database.get_playlist_detail(playlist_id, user_id=request.state.user_id)
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")
    return {"playlist": playlist}


@app.put("/api/playlists/{playlist_id}")
async def api_update_playlist(playlist_id: int, payload: PlaylistUpdate, request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    playlist = await database.update_playlist(
        playlist_id=playlist_id,
        name=payload.name,
        description=payload.description,
        user_id=user_id,
    )
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")
    if playlist.get("ytmPlaylistId"):
        if oauth_session:
            asyncio.create_task(
                update_oauth_playlist(
                    oauth_session["access_token"],
                    playlist["ytmPlaylistId"],
                    name=playlist["name"],
                    description=playlist["description"],
                )
            )
        elif is_authenticated():
            asyncio.create_task(
                update_ytm_playlist(
                    playlist["ytmPlaylistId"],
                    name=playlist["name"],
                    description=playlist["description"],
                )
            )
    return {"playlist": playlist}


@app.post("/api/playlists/{playlist_id}/sync-ytm")
async def api_sync_single_playlist_ytm(playlist_id: int, request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session

    if not oauth_session and not is_authenticated():
        raise HTTPException(status_code=401, detail="Sign in with Google first")

    playlist = await database.get_playlist_detail(playlist_id, user_id=user_id)
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")

    ytm_pid = playlist.get("ytmPlaylistId")
    if oauth_session:
        if ytm_pid:
            all_pls = await fetch_oauth_playlists(oauth_session["access_token"], limit=40)
            matched = next((p for p in all_pls if p["ytmPlaylistId"] == ytm_pid), None)
            if not matched:
                raise HTTPException(status_code=502, detail="Could not refresh playlist from YouTube")
            updated = await database.upsert_ytm_playlist(
                ytm_playlist_id=ytm_pid,
                name=matched["name"],
                description=matched["description"],
                tracks=matched["tracks"],
                user_id=user_id,
            )
            return {"playlist": updated, "mode": "pulled"}

        video_ids = [t["videoId"] for t in playlist.get("tracks", []) if t.get("videoId")]
        created_pid = await create_oauth_playlist(
            oauth_session["access_token"],
            name=playlist["name"],
            description=playlist.get("description", ""),
            video_ids=video_ids,
        )
        if not created_pid:
            raise HTTPException(status_code=502, detail="Failed to push playlist to YouTube")
        await database.set_playlist_ytm_id(playlist_id, created_pid, user_id=user_id)
        updated = await database.get_playlist_detail(playlist_id, user_id=user_id)
        return {"playlist": updated, "mode": "pushed"}

    if ytm_pid:
        fresh = await fetch_single_ytm_playlist(ytm_pid)
        if not fresh:
            raise HTTPException(status_code=502, detail="Could not refresh playlist from YouTube Music")
        updated = await database.upsert_ytm_playlist(
            ytm_playlist_id=ytm_pid,
            name=fresh["name"],
            description=fresh["description"],
            tracks=fresh["tracks"],
            user_id=user_id,
        )
        return {"playlist": updated, "mode": "pulled"}

    video_ids = [t["videoId"] for t in playlist.get("tracks", []) if t.get("videoId")]
    created_pid = await create_ytm_playlist(
        name=playlist["name"],
        description=playlist.get("description", ""),
        video_ids=video_ids,
    )
    if not created_pid:
        raise HTTPException(status_code=502, detail="Failed to push playlist to YouTube Music")

    await database.set_playlist_ytm_id(playlist_id, created_pid, user_id=user_id)
    updated = await database.get_playlist_detail(playlist_id, user_id=user_id)
    return {"playlist": updated, "mode": "pushed"}


@app.delete("/api/playlists/{playlist_id}")
async def api_delete_playlist(playlist_id: int, request: Request):
    deleted = await database.delete_playlist(playlist_id, user_id=request.state.user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Playlist not found")
    return {"deleted": True, "id": playlist_id}


@app.post("/api/playlists/{playlist_id}/tracks")
async def api_add_playlist_track(playlist_id: int, payload: TrackPayload, request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    playlist = await database.get_playlist_detail(playlist_id, user_id=user_id)
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")

    ytm_set_id: Optional[str] = None
    if playlist.get("ytmPlaylistId"):
        if oauth_session:
            ytm_set_id = await add_oauth_playlist_item(
                oauth_session["access_token"],
                playlist["ytmPlaylistId"],
                payload.video_id,
            )
        elif is_authenticated():
            ytm_set_id = await add_track_to_ytm_playlist(playlist["ytmPlaylistId"], payload.video_id)

    track = await database.add_track_to_playlist(
        playlist_id=playlist_id,
        video_id=payload.video_id,
        title=payload.title,
        artist=payload.artist,
        album=payload.album,
        thumbnail=payload.thumbnail,
        duration=payload.duration,
        ytm_set_video_id=ytm_set_id,
        user_id=user_id,
    )
    return {"track": track}


@app.delete("/api/playlists/{playlist_id}/tracks/{track_ref}")
async def api_remove_playlist_track(playlist_id: int, track_ref: str, request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    target_info = await database.get_playlist_track_for_removal(
        playlist_id=playlist_id, track_ref=track_ref, user_id=user_id
    )
    deleted = await database.remove_track_from_playlist(
        playlist_id=playlist_id, track_ref=track_ref, user_id=user_id
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Track not found in playlist")

    if target_info and target_info.get("ytm_playlist_id"):
        if oauth_session:
            asyncio.create_task(
                remove_oauth_playlist_item(
                    oauth_session["access_token"],
                    target_info["ytm_playlist_id"],
                    target_info["video_id"],
                    target_info.get("ytm_set_video_id"),
                )
            )
        elif is_authenticated():
            asyncio.create_task(
                remove_track_from_ytm_playlist(
                    target_info["ytm_playlist_id"],
                    target_info["video_id"],
                    target_info.get("ytm_set_video_id"),
                )
            )
    return {"deleted": True}


@app.put("/api/playlists/{playlist_id}/tracks/reorder")
async def api_reorder_playlist_tracks(
    playlist_id: int, payload: PlaylistReorderPayload, request: Request
):
    playlist = await database.reorder_playlist_tracks(
        playlist_id=playlist_id, track_ids=payload.track_ids, user_id=request.state.user_id
    )
    if not playlist:
        raise HTTPException(status_code=404, detail="Playlist not found")
    return {"playlist": playlist}


# --- Play History CRUD ---
def _fetch_oauth_ytm_history_sync(oauth_session: Dict[str, Any], limit: int = 50) -> List[Dict[str, Any]]:
    yt = build_ytmusic_for_oauth(oauth_session)
    if not yt:
        return []
    raw_items = yt.get_history() or []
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


def _record_oauth_ytm_history_sync(oauth_session: Dict[str, Any], video_id: str) -> bool:
    yt = build_ytmusic_for_oauth(oauth_session)
    if not yt:
        return False
    song = yt.get_song(video_id)
    resp = yt.add_history_item(song)
    return getattr(resp, "status_code", 0) in (200, 204)


@app.get("/api/history")
async def api_get_history(request: Request, limit: int = Query(default=50, ge=1, le=200)):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    local_items = await database.get_play_history(limit=limit, user_id=user_id)

    ytm_items: List[Dict[str, Any]] = []
    is_synced = False
    if oauth_session:
        is_synced = True
        try:
            ytm_items = await asyncio.to_thread(_fetch_oauth_ytm_history_sync, oauth_session, limit)
        except Exception:
            ytm_items = []
    elif is_authenticated():
        is_synced = True
        ytm_items = await fetch_ytm_history(limit=limit)

    if not is_synced:
        return {"tracks": local_items, "synced": False}
    if not ytm_items:
        return {"tracks": local_items, "synced": True}

    local_map = {t["videoId"]: t for t in local_items}
    merged: List[Dict[str, Any]] = []
    seen: set[str] = set()

    ytm_top_ids = {t["videoId"] for t in ytm_items[:5]}
    for t in local_items[:5]:
        if t["videoId"] not in ytm_top_ids and t["videoId"] not in seen:
            seen.add(t["videoId"])
            merged.append({**t, "source": "local"})

    for t in ytm_items:
        vid = t["videoId"]
        if vid not in seen:
            seen.add(vid)
            local_match = local_map.get(vid)
            if local_match and not t.get("playedAt"):
                t["playedAt"] = local_match.get("playedAt")
            merged.append(t)

    for t in local_items:
        if t["videoId"] not in seen:
            seen.add(t["videoId"])
            merged.append({**t, "source": "local"})

    return {"tracks": merged[:limit], "synced": True}


@app.post("/api/history")
async def api_record_history(payload: HistoryPayload, request: Request):
    user_id = request.state.user_id
    oauth_session = request.state.oauth_session
    item = await database.record_play_history(
        video_id=payload.video_id,
        title=payload.title,
        artist=payload.artist,
        thumbnail=payload.thumbnail,
        user_id=user_id,
    )
    if oauth_session:
        asyncio.create_task(asyncio.to_thread(_record_oauth_ytm_history_sync, oauth_session, payload.video_id))
    elif is_authenticated():
        asyncio.create_task(record_ytm_history(payload.video_id))
    return {"track": item}


@app.delete("/api/history")
async def api_clear_history(request: Request):
    await database.clear_play_history(user_id=request.state.user_id)
    return {"cleared": True}


# --- Fallback Static Serving ---
@app.get("/{full_path:path}", include_in_schema=False)
async def serve_pwa_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not Found")

    index_file = FRONTEND_DIST / "index.html"
    if not index_file.exists():
        return {"app": "MONOFLOW API", "docs": "/docs"}

    if full_path:
        candidate = (FRONTEND_DIST / full_path).resolve()
        if str(candidate).startswith(str(FRONTEND_DIST.resolve())) and candidate.is_file():
            return FileResponse(str(candidate))

    return FileResponse(str(index_file))
