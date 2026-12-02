from __future__ import annotations

import re
from typing import Any, Dict, List, Optional
import httpx

LRCLIB_GET_URL = "https://lrclib.net/api/get"
LRCLIB_SEARCH_URL = "https://lrclib.net/api/search"
LRC_LINE_RE = re.compile(r"\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]")


def parse_lrc(lrc_text: Optional[str]) -> List[Dict[str, Any]]:
    if not lrc_text:
        return []

    parsed: List[Dict[str, Any]] = []
    for raw_line in lrc_text.splitlines():
        matches = list(LRC_LINE_RE.finditer(raw_line))
        if not matches:
            continue
        lyric_text = LRC_LINE_RE.sub("", raw_line).strip()
        for match in matches:
            minutes = int(match.group(1))
            seconds = int(match.group(2))
            frac_raw = match.group(3) or "0"
            if len(frac_raw) == 1:
                millis = int(frac_raw) * 100
            elif len(frac_raw) == 2:
                millis = int(frac_raw) * 10
            else:
                millis = int(frac_raw[:3])
            timestamp = round(minutes * 60 + seconds + millis / 1000.0, 3)
            parsed.append({"time": timestamp, "text": lyric_text or "♪"})

    parsed.sort(key=lambda entry: entry["time"])
    return parsed


def _clean_query_term(value: str) -> str:
    # Remove common YouTube Music suffixes like "(Official Video)", "[Lyrics]", "(feat. ...)"
    cleaned = re.sub(r"\s*[\(\[](?:official|lyrics|audio|video|hd|4k|visualizer|remaster(?:ed)?|live)[^\)\]]*[\)\]]", "", value, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned or value.strip()


async def fetch_lyrics(track: str, artist: str, duration: Optional[int] = None) -> Dict[str, Any]:
    clean_track = _clean_query_term(track)
    clean_artist = artist.split(",")[0].strip() if artist else ""

    headers = {"User-Agent": "Monoflow/1.0 (https://localhost:5173)"}
    async with httpx.AsyncClient(timeout=10.0, headers=headers) as client:
        params: Dict[str, Any] = {
            "track_name": clean_track,
            "artist_name": clean_artist,
        }
        if duration and duration > 0:
            params["duration"] = duration

        record: Optional[Dict[str, Any]] = None
        try:
            resp = await client.get(LRCLIB_GET_URL, params=params)
            if resp.status_code == 200:
                record = resp.json()
        except httpx.HTTPError:
            record = None

        # Fallback to LRCLIB search if /api/get returns 404 or lacks syncedLyrics
        if not record or (not record.get("syncedLyrics") and not record.get("plainLyrics")):
            try:
                search_resp = await client.get(
                    LRCLIB_SEARCH_URL,
                    params={"track_name": clean_track, "artist_name": clean_artist},
                )
                if search_resp.status_code == 200:
                    candidates = search_resp.json()
                    if isinstance(candidates, list) and candidates:
                        synced_candidates = [c for c in candidates if c.get("syncedLyrics")]
                        if synced_candidates:
                            if duration and duration > 0:
                                synced_candidates.sort(key=lambda c: abs((c.get("duration") or duration) - duration))
                            record = synced_candidates[0]
                        else:
                            record = candidates[0]
            except httpx.HTTPError:
                pass

    if not record:
        return {
            "synced": False,
            "lines": [],
            "plainLyrics": "",
            "source": "lrclib",
        }

    synced_raw = record.get("syncedLyrics") or ""
    plain_raw = record.get("plainLyrics") or ""
    lines = parse_lrc(synced_raw)

    return {
        "synced": len(lines) > 0,
        "lines": lines,
        "plainLyrics": plain_raw,
        "trackName": record.get("trackName") or clean_track,
        "artistName": record.get("artistName") or clean_artist,
        "source": "lrclib",
    }
