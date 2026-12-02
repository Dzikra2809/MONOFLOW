from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlencode

import httpx
from ytmusicapi import OAuthCredentials, YTMusic

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"
YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3"

GOOGLE_SCOPES = "openid email profile https://www.googleapis.com/auth/youtube"


def get_google_client_config() -> Tuple[str, str]:
    client_id = (os.environ.get("GOOGLE_CLIENT_ID") or "").strip()
    client_secret = (os.environ.get("GOOGLE_CLIENT_SECRET") or "").strip()
    return client_id, client_secret


def is_google_oauth_configured() -> bool:
    cid, csec = get_google_client_config()
    return bool(cid and csec)


def _signing_key() -> bytes:
    _, csec = get_google_client_config()
    seed = os.environ.get("SESSION_SECRET") or csec or "monoflow-default-local-secret-key"
    return hashlib.sha256(seed.encode("utf-8")).digest()


def sign_session_payload(payload: Dict[str, Any]) -> str:
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(_signing_key(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_session_token(token: str) -> Optional[Dict[str, Any]]:
    if not token or "." not in token:
        return None
    try:
        b64, sig = token.rsplit(".", 1)
        expected = hmac.new(_signing_key(), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        pad = "=" * (-len(b64) % 4)
        data = json.loads(base64.urlsafe_b64decode(b64 + pad).decode("utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def build_google_authorize_url(redirect_uri: str, mode: str = "popup") -> str:
    client_id, _ = get_google_client_config()
    if not client_id:
        raise ValueError("GOOGLE_CLIENT_ID belum diatur di Environment Variables.")
    state_payload = sign_session_payload({"ts": int(time.time()), "mode": mode, "ru": redirect_uri})
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": GOOGLE_SCOPES,
        "access_type": "offline",
        "include_granted_scopes": "true",
        "prompt": "select_account consent",
        "state": state_payload,
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


async def exchange_code_for_session(code: str, redirect_uri: str) -> Dict[str, Any]:
    client_id, client_secret = get_google_client_config()
    if not client_id or not client_secret:
        raise ValueError("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET belum dikonfigurasi.")

    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
        )
        if token_resp.status_code >= 400:
            raise ValueError(f"Google token exchange failed: {token_resp.text}")
        tok = token_resp.json()

        access_token = tok["access_token"]
        refresh_token = tok.get("refresh_token") or ""
        expires_in = int(tok.get("expires_in") or 3600)
        expires_at = int(time.time()) + expires_in

        headers = {"Authorization": f"Bearer {access_token}"}
        u_resp = await client.get(GOOGLE_USERINFO_URL, headers=headers)
        u_info = u_resp.json() if u_resp.status_code == 200 else {}

        handle = u_info.get("email") or ""
        account_name = u_info.get("name") or "Google User"
        photo_url = u_info.get("picture") or ""
        sub = u_info.get("sub") or hashlib.sha256(access_token.encode()).hexdigest()[:16]

        # Try fetching YouTube channel handle & avatar if user has a YouTube channel
        try:
            ch_resp = await client.get(
                f"{YOUTUBE_API_BASE}/channels",
                params={"part": "snippet", "mine": "true"},
                headers=headers,
            )
            if ch_resp.status_code == 200:
                items = ch_resp.json().get("items") or []
                if items:
                    snippet = items[0].get("snippet") or {}
                    if snippet.get("title"):
                        account_name = snippet["title"]
                    if snippet.get("customUrl"):
                        handle = snippet["customUrl"]
                    thumbs = snippet.get("thumbnails") or {}
                    best_t = (thumbs.get("high") or thumbs.get("medium") or thumbs.get("default") or {}).get("url")
                    if best_t:
                        photo_url = best_t
        except Exception:
            pass

    session_data = {
        "uid": f"google:{sub}",
        "account": {
            "accountName": account_name,
            "channelHandle": handle,
            "accountPhotoUrl": photo_url,
        },
        "access_token": access_token,
        "refresh_token": refresh_token,
        "expires_at": expires_at,
        "token_type": tok.get("token_type") or "Bearer",
        "scope": tok.get("scope") or GOOGLE_SCOPES,
    }
    return session_data


async def ensure_fresh_session(session_data: Dict[str, Any]) -> Tuple[Dict[str, Any], bool]:
    """Refresh Google OAuth access_token automatically if expired or near expiry."""
    now = int(time.time())
    expires_at = int(session_data.get("expires_at") or 0)
    if expires_at > now + 90:
        return session_data, False

    refresh_token = session_data.get("refresh_token")
    client_id, client_secret = get_google_client_config()
    if not refresh_token or not client_id or not client_secret:
        return session_data, False

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "refresh_token": refresh_token,
                    "grant_type": "refresh_token",
                },
            )
            if resp.status_code == 200:
                new_tok = resp.json()
                updated = {
                    **session_data,
                    "access_token": new_tok["access_token"],
                    "expires_at": now + int(new_tok.get("expires_in") or 3600),
                }
                if new_tok.get("refresh_token"):
                    updated["refresh_token"] = new_tok["refresh_token"]
                return updated, True
    except Exception:
        pass
    return session_data, False


def build_ytmusic_for_oauth(session_data: Dict[str, Any]) -> Optional[YTMusic]:
    client_id, client_secret = get_google_client_config()
    if not client_id or not client_secret or not session_data.get("access_token"):
        return None
    try:
        now = int(time.time())
        expires_at = int(session_data.get("expires_at") or (now + 3600))
        auth_dict = {
            "access_token": session_data["access_token"],
            "refresh_token": session_data.get("refresh_token") or "none",
            "scope": session_data.get("scope") or GOOGLE_SCOPES,
            "token_type": session_data.get("token_type") or "Bearer",
            "expires_at": expires_at,
            "expires_in": max(60, expires_at - now),
        }
        creds = OAuthCredentials(client_id=client_id, client_secret=client_secret)
        return YTMusic(auth=auth_dict, oauth_credentials=creds)
    except Exception:
        return None


def _parse_iso8601_duration(iso_str: str) -> int:
    if not iso_str:
        return 0
    m = re.match(r"^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", iso_str)
    if not m:
        return 0
    h = int(m.group(1) or 0)
    mins = int(m.group(2) or 0)
    secs = int(m.group(3) or 0)
    return h * 3600 + mins * 60 + secs


def _pick_yt_thumb(thumbnails: Dict[str, Any], video_id: str) -> str:
    for key in ("maxres", "standard", "high", "medium", "default"):
        u = (thumbnails.get(key) or {}).get("url")
        if u:
            return u
    return f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg" if video_id else ""


def _clean_channel_artist(title: str) -> str:
    if not title:
        return "Unknown Artist"
    return re.sub(r"\s*-\s*Topic$", "", title, flags=re.IGNORECASE).strip() or title


async def fetch_oauth_liked_songs(access_token: str, limit: int = 50) -> List[Dict[str, Any]]:
    headers = {"Authorization": f"Bearer {access_token}"}
    tracks: List[Dict[str, Any]] = []
    page_token: Optional[str] = None

    async with httpx.AsyncClient(timeout=15.0) as client:
        while len(tracks) < limit:
            params: Dict[str, Any] = {
                "part": "snippet,contentDetails",
                "myRating": "like",
                "maxResults": min(50, limit - len(tracks)),
            }
            if page_token:
                params["pageToken"] = page_token
            resp = await client.get(f"{YOUTUBE_API_BASE}/videos", params=params, headers=headers)
            if resp.status_code != 200:
                break
            data = resp.json()
            for item in data.get("items") or []:
                vid = item.get("id")
                snippet = item.get("snippet") or {}
                cdetails = item.get("contentDetails") or {}
                if not vid or not snippet.get("title"):
                    continue
                # YouTube categoryId "10" = Music. Skip non-music YouTube videos (gaming, vlogs, etc.)
                cat_id = str(snippet.get("categoryId") or "")
                if cat_id and cat_id != "10":
                    continue
                dur_secs = _parse_iso8601_duration(cdetails.get("duration") or "")
                # Skip YouTube Shorts (< 45s) or ultra-long non-song streams (> 20 mins)
                if dur_secs and (dur_secs < 45 or dur_secs > 1200):
                    continue
                tracks.append(
                    {
                        "videoId": vid,
                        "title": snippet["title"],
                        "artist": _clean_channel_artist(snippet.get("channelTitle") or ""),
                        "album": "",
                        "thumbnail": _pick_yt_thumb(snippet.get("thumbnails") or {}, vid),
                        "duration": dur_secs,
                    }
                )
            page_token = data.get("nextPageToken")
            if not page_token:
                break
    return tracks


async def rate_oauth_video(access_token: str, video_id: str, liked: bool) -> bool:
    headers = {"Authorization": f"Bearer {access_token}"}
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            f"{YOUTUBE_API_BASE}/videos/rate",
            params={"id": video_id, "rating": "like" if liked else "none"},
            headers=headers,
        )
        return resp.status_code in (200, 204)


async def fetch_oauth_playlists(access_token: str, limit: int = 25) -> List[Dict[str, Any]]:
    headers = {"Authorization": f"Bearer {access_token}"}
    results: List[Dict[str, Any]] = []

    async with httpx.AsyncClient(timeout=20.0) as client:
        pl_resp = await client.get(
            f"{YOUTUBE_API_BASE}/playlists",
            params={"part": "snippet,contentDetails", "mine": "true", "maxResults": min(50, limit)},
            headers=headers,
        )
        if pl_resp.status_code != 200:
            return []

        playlists = pl_resp.json().get("items") or []
        for pl in playlists:
            pid = pl.get("id")
            snip = pl.get("snippet") or {}
            if not pid or not snip.get("title"):
                continue

            items_resp = await client.get(
                f"{YOUTUBE_API_BASE}/playlistItems",
                params={"part": "snippet,contentDetails", "playlistId": pid, "maxResults": 50},
                headers=headers,
            )
            if items_resp.status_code != 200:
                continue

            tracks: List[Dict[str, Any]] = []
            for it in items_resp.json().get("items") or []:
                it_snip = it.get("snippet") or {}
                res_id = it_snip.get("resourceId") or {}
                vid = res_id.get("videoId")
                title = it_snip.get("title") or ""
                if not vid or not title or title in ("Deleted video", "Private video"):
                    continue
                owner = it_snip.get("videoOwnerChannelTitle") or it_snip.get("channelTitle") or ""
                tracks.append(
                    {
                        "videoId": vid,
                        "title": title,
                        "artist": _clean_channel_artist(owner),
                        "album": "",
                        "thumbnail": _pick_yt_thumb(it_snip.get("thumbnails") or {}, vid),
                        "duration": 0,
                        "setVideoId": it.get("id"),  # playlistItemId for deletion
                    }
                )

            results.append(
                {
                    "ytmPlaylistId": pid,
                    "name": snip["title"],
                    "description": snip.get("description") or "",
                    "tracks": tracks,
                }
            )
    return results


async def create_oauth_playlist(
    access_token: str, name: str, description: str = "", video_ids: Optional[List[str]] = None
) -> Optional[str]:
    headers = {"Authorization": f"Bearer {access_token}"}
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{YOUTUBE_API_BASE}/playlists",
            params={"part": "snippet,status"},
            headers=headers,
            json={
                "snippet": {"title": name.strip(), "description": description.strip()},
                "status": {"privacyStatus": "private"},
            },
        )
        if resp.status_code not in (200, 201):
            return None
        pid = resp.json().get("id")
        if pid and video_ids:
            for vid in video_ids:
                await add_oauth_playlist_item(access_token, pid, vid)
        return pid


async def update_oauth_playlist(
    access_token: str, playlist_id: str, name: str, description: str
) -> bool:
    headers = {"Authorization": f"Bearer {access_token}"}
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.put(
            f"{YOUTUBE_API_BASE}/playlists",
            params={"part": "snippet"},
            headers=headers,
            json={
                "id": playlist_id,
                "snippet": {"title": name.strip(), "description": description.strip()},
            },
        )
        return resp.status_code == 200


async def add_oauth_playlist_item(
    access_token: str, playlist_id: str, video_id: str
) -> Optional[str]:
    headers = {"Authorization": f"Bearer {access_token}"}
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.post(
            f"{YOUTUBE_API_BASE}/playlistItems",
            params={"part": "snippet"},
            headers=headers,
            json={
                "snippet": {
                    "playlistId": playlist_id,
                    "resourceId": {"kind": "youtube#video", "videoId": video_id},
                }
            },
        )
        if resp.status_code in (200, 201):
            return resp.json().get("id")
        return None


async def remove_oauth_playlist_item(
    access_token: str, playlist_id: str, video_id: str, playlist_item_id: Optional[str] = None
) -> bool:
    headers = {"Authorization": f"Bearer {access_token}"}
    async with httpx.AsyncClient(timeout=12.0) as client:
        target_id = playlist_item_id
        if not target_id:
            list_resp = await client.get(
                f"{YOUTUBE_API_BASE}/playlistItems",
                params={"part": "id", "playlistId": playlist_id, "videoId": video_id, "maxResults": 5},
                headers=headers,
            )
            if list_resp.status_code == 200:
                items = list_resp.json().get("items") or []
                if items:
                    target_id = items[0].get("id")
        if not target_id:
            return False
        del_resp = await client.delete(
            f"{YOUTUBE_API_BASE}/playlistItems",
            params={"id": target_id},
            headers=headers,
        )
        return del_resp.status_code in (200, 204)
