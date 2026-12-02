from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List, Optional
import aiosqlite


def _resolve_data_dir() -> Path:
    if os.environ.get("MONOFLOW_DATA_DIR"):
        p = Path(os.environ["MONOFLOW_DATA_DIR"])
    elif os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        p = Path("/tmp/monoflow_data")
    else:
        p = Path(__file__).resolve().parent
    p.mkdir(parents=True, exist_ok=True)
    return p


DATA_DIR = _resolve_data_dir()
DB_PATH = DATA_DIR / "music_library.db"


async def init_db() -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA journal_mode=WAL;")
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS user_liked_songs (
                user_id TEXT NOT NULL DEFAULT 'default',
                video_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT DEFAULT '',
                thumbnail TEXT DEFAULT '',
                duration INTEGER DEFAULT 0,
                added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, video_id)
            );
            """
        )
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS playlists (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT 'default',
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                ytm_playlist_id TEXT DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """
        )
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS playlist_tracks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                playlist_id INTEGER NOT NULL,
                video_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT DEFAULT '',
                thumbnail TEXT DEFAULT '',
                duration INTEGER DEFAULT 0,
                position INTEGER NOT NULL DEFAULT 0,
                ytm_set_video_id TEXT DEFAULT NULL,
                FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
            );
            """
        )
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS play_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT 'default',
                video_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                thumbnail TEXT DEFAULT '',
                played_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """
        )

        # Safe schema migrations for existing local databases
        async with db.execute("PRAGMA table_info(playlists)") as cur:
            pl_cols = {row[1] for row in await cur.fetchall()}
        if "ytm_playlist_id" not in pl_cols:
            await db.execute("ALTER TABLE playlists ADD COLUMN ytm_playlist_id TEXT DEFAULT NULL")
        if "user_id" not in pl_cols:
            await db.execute("ALTER TABLE playlists ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default'")

        async with db.execute("PRAGMA table_info(playlist_tracks)") as cur:
            pt_cols = {row[1] for row in await cur.fetchall()}
        if "ytm_set_video_id" not in pt_cols:
            await db.execute("ALTER TABLE playlist_tracks ADD COLUMN ytm_set_video_id TEXT DEFAULT NULL")

        async with db.execute("PRAGMA table_info(play_history)") as cur:
            ph_cols = {row[1] for row in await cur.fetchall()}
        if "user_id" not in ph_cols:
            await db.execute("ALTER TABLE play_history ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default'")

        # Migrate legacy single-user liked_songs if present
        async with db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='liked_songs'"
        ) as cur:
            if await cur.fetchone():
                await db.execute(
                    """
                    INSERT OR IGNORE INTO user_liked_songs (user_id, video_id, title, artist, album, thumbnail, duration, added_at)
                    SELECT 'default', video_id, title, artist, album, thumbnail, duration, added_at FROM liked_songs
                    """
                )

        await db.commit()


def _row_to_track(row: aiosqlite.Row) -> Dict[str, Any]:
    data = dict(row)
    payload: Dict[str, Any] = {
        "id": data.get("id"),
        "videoId": data["video_id"],
        "title": data["title"],
        "artist": data["artist"],
        "album": data.get("album") or "",
        "thumbnail": data.get("thumbnail") or "",
        "duration": data.get("duration") or 0,
        "addedAt": data.get("added_at"),
        "playedAt": data.get("played_at"),
        "position": data.get("position"),
    }
    if data.get("ytm_set_video_id"):
        payload["setVideoId"] = data["ytm_set_video_id"]
    return payload


async def get_liked_songs(user_id: str = "default") -> List[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            """
            SELECT video_id, title, artist, album, thumbnail, duration, added_at
            FROM user_liked_songs
            WHERE user_id = ?
            ORDER BY added_at DESC
            """,
            (user_id,),
        ) as cursor:
            rows = await cursor.fetchall()
            return [_row_to_track(row) for row in rows]


async def add_liked_song(
    video_id: str,
    title: str,
    artist: str,
    album: str,
    thumbnail: str,
    duration: int,
    user_id: str = "default",
) -> Dict[str, Any]:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            """
            INSERT INTO user_liked_songs (user_id, video_id, title, artist, album, thumbnail, duration)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, video_id) DO UPDATE SET
                title = excluded.title,
                artist = excluded.artist,
                album = excluded.album,
                thumbnail = excluded.thumbnail,
                duration = excluded.duration,
                added_at = CURRENT_TIMESTAMP
            """,
            (user_id, video_id, title, artist, album, thumbnail, duration),
        )
        await db.commit()
        db.row_factory = aiosqlite.Row
        async with db.execute(
            """
            SELECT video_id, title, artist, album, thumbnail, duration, added_at
            FROM user_liked_songs
            WHERE user_id = ? AND video_id = ?
            """,
            (user_id, video_id),
        ) as cursor:
            row = await cursor.fetchone()
            return _row_to_track(row)


async def remove_liked_song(video_id: str, user_id: str = "default") -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        cursor = await db.execute(
            "DELETE FROM user_liked_songs WHERE user_id = ? AND video_id = ?",
            (user_id, video_id),
        )
        await db.commit()
        return cursor.rowcount > 0


async def replace_liked_songs(tracks: List[Dict[str, Any]], user_id: str = "default") -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("DELETE FROM user_liked_songs WHERE user_id = ?", (user_id,))
        for track in reversed(tracks):
            await db.execute(
                """
                INSERT INTO user_liked_songs (user_id, video_id, title, artist, album, thumbnail, duration)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, video_id) DO UPDATE SET
                    title = excluded.title,
                    artist = excluded.artist,
                    album = excluded.album,
                    thumbnail = excluded.thumbnail,
                    duration = excluded.duration,
                    added_at = CURRENT_TIMESTAMP
                """,
                (
                    user_id,
                    track["videoId"],
                    track["title"],
                    track["artist"],
                    track.get("album", ""),
                    track.get("thumbnail", ""),
                    track.get("duration", 0),
                ),
            )
        await db.commit()


async def get_playlists(user_id: str = "default") -> List[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            """
            SELECT p.id, p.name, p.description, p.ytm_playlist_id, p.created_at,
                   COUNT(pt.id) AS track_count,
                   (SELECT thumbnail FROM playlist_tracks WHERE playlist_id = p.id ORDER BY position ASC, id ASC LIMIT 1) AS cover_thumbnail
            FROM playlists p
            LEFT JOIN playlist_tracks pt ON p.id = pt.playlist_id
            WHERE p.user_id = ?
            GROUP BY p.id
            ORDER BY p.created_at DESC, p.id DESC
            """,
            (user_id,),
        ) as cursor:
            rows = await cursor.fetchall()
            return [
                {
                    "id": row["id"],
                    "name": row["name"],
                    "description": row["description"] or "",
                    "ytmPlaylistId": row["ytm_playlist_id"] or None,
                    "createdAt": row["created_at"],
                    "trackCount": row["track_count"],
                    "coverThumbnail": row["cover_thumbnail"] or "",
                }
                for row in rows
            ]


async def create_playlist(
    name: str,
    description: str = "",
    ytm_playlist_id: Optional[str] = None,
    user_id: str = "default",
) -> Dict[str, Any]:
    async with aiosqlite.connect(DB_PATH) as db:
        cursor = await db.execute(
            "INSERT INTO playlists (user_id, name, description, ytm_playlist_id) VALUES (?, ?, ?, ?)",
            (user_id, name.strip(), description.strip(), ytm_playlist_id),
        )
        await db.commit()
        playlist_id = cursor.lastrowid
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, name, description, ytm_playlist_id, created_at FROM playlists WHERE id = ?",
            (playlist_id,),
        ) as cur:
            row = await cur.fetchone()
            return {
                "id": row["id"],
                "name": row["name"],
                "description": row["description"] or "",
                "ytmPlaylistId": row["ytm_playlist_id"] or None,
                "createdAt": row["created_at"],
                "trackCount": 0,
                "coverThumbnail": "",
                "tracks": [],
            }


async def set_playlist_ytm_id(playlist_id: int, ytm_playlist_id: str, user_id: str = "default") -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "UPDATE playlists SET ytm_playlist_id = ? WHERE id = ? AND user_id = ?",
            (ytm_playlist_id, playlist_id, user_id),
        )
        await db.commit()


async def upsert_ytm_playlist(
    ytm_playlist_id: str,
    name: str,
    description: str,
    tracks: List[Dict[str, Any]],
    user_id: str = "default",
) -> Dict[str, Any]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id FROM playlists WHERE user_id = ? AND ytm_playlist_id = ?",
            (user_id, ytm_playlist_id),
        ) as cur:
            existing = await cur.fetchone()

        if existing:
            playlist_id = existing["id"]
            await db.execute(
                "UPDATE playlists SET name = ?, description = ? WHERE id = ?",
                (name.strip(), description.strip(), playlist_id),
            )
            await db.execute("DELETE FROM playlist_tracks WHERE playlist_id = ?", (playlist_id,))
        else:
            cur = await db.execute(
                "INSERT INTO playlists (user_id, name, description, ytm_playlist_id) VALUES (?, ?, ?, ?)",
                (user_id, name.strip(), description.strip(), ytm_playlist_id),
            )
            playlist_id = cur.lastrowid

        for idx, track in enumerate(tracks):
            await db.execute(
                """
                INSERT INTO playlist_tracks (
                    playlist_id, video_id, title, artist, album, thumbnail, duration, position, ytm_set_video_id
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    playlist_id,
                    track["videoId"],
                    track["title"],
                    track.get("artist") or "Unknown Artist",
                    track.get("album") or "",
                    track.get("thumbnail") or "",
                    track.get("duration") or 0,
                    idx,
                    track.get("setVideoId"),
                ),
            )
        await db.commit()

    detail = await get_playlist_detail(playlist_id, user_id=user_id)
    return detail or {}


async def get_playlist_detail(playlist_id: int, user_id: str = "default") -> Optional[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, name, description, ytm_playlist_id, created_at FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, user_id),
        ) as cursor:
            playlist = await cursor.fetchone()
        if not playlist:
            return None

        async with db.execute(
            """
            SELECT id, playlist_id, video_id, title, artist, album, thumbnail, duration, position, ytm_set_video_id
            FROM playlist_tracks
            WHERE playlist_id = ?
            ORDER BY position ASC, id ASC
            """,
            (playlist_id,),
        ) as cursor:
            rows = await cursor.fetchall()
            tracks = [_row_to_track(row) for row in rows]

        return {
            "id": playlist["id"],
            "name": playlist["name"],
            "description": playlist["description"] or "",
            "ytmPlaylistId": playlist["ytm_playlist_id"] or None,
            "createdAt": playlist["created_at"],
            "trackCount": len(tracks),
            "coverThumbnail": tracks[0]["thumbnail"] if tracks else "",
            "tracks": tracks,
        }


async def update_playlist(
    playlist_id: int, name: Optional[str], description: Optional[str], user_id: str = "default"
) -> Optional[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, name, description FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, user_id),
        ) as cur:
            existing = await cur.fetchone()
        if not existing:
            return None

        new_name = name.strip() if name is not None else existing["name"]
        new_desc = description.strip() if description is not None else existing["description"]
        await db.execute(
            "UPDATE playlists SET name = ?, description = ? WHERE id = ? AND user_id = ?",
            (new_name, new_desc, playlist_id, user_id),
        )
        await db.commit()
    return await get_playlist_detail(playlist_id, user_id=user_id)


async def delete_playlist(playlist_id: int, user_id: str = "default") -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, user_id),
        ) as cur:
            if not await cur.fetchone():
                return False
        await db.execute("DELETE FROM playlist_tracks WHERE playlist_id = ?", (playlist_id,))
        cursor = await db.execute(
            "DELETE FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, user_id),
        )
        await db.commit()
        return cursor.rowcount > 0


async def add_track_to_playlist(
    playlist_id: int,
    video_id: str,
    title: str,
    artist: str,
    album: str,
    thumbnail: str,
    duration: int,
    ytm_set_video_id: Optional[str] = None,
    user_id: str = "default",
) -> Optional[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, user_id),
        ) as cur:
            if not await cur.fetchone():
                return None

        async with db.execute(
            "SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM playlist_tracks WHERE playlist_id = ?",
            (playlist_id,),
        ) as cur:
            row = await cur.fetchone()
            next_pos = row["next_pos"] if row else 0

        cursor = await db.execute(
            """
            INSERT INTO playlist_tracks (
                playlist_id, video_id, title, artist, album, thumbnail, duration, position, ytm_set_video_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (playlist_id, video_id, title, artist, album, thumbnail, duration, next_pos, ytm_set_video_id),
        )
        await db.commit()
        track_row_id = cursor.lastrowid
        async with db.execute(
            """
            SELECT id, playlist_id, video_id, title, artist, album, thumbnail, duration, position, ytm_set_video_id
            FROM playlist_tracks WHERE id = ?
            """,
            (track_row_id,),
        ) as cur:
            created = await cur.fetchone()
            return _row_to_track(created)


async def get_playlist_track_for_removal(
    playlist_id: int, track_ref: str, user_id: str = "default"
) -> Optional[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        if track_ref.isdigit():
            query = """
                SELECT pt.id, pt.video_id, pt.ytm_set_video_id, p.ytm_playlist_id
                FROM playlist_tracks pt
                JOIN playlists p ON p.id = pt.playlist_id
                WHERE p.user_id = ? AND pt.playlist_id = ? AND (pt.id = ? OR pt.video_id = ?)
                LIMIT 1
            """
            params = (user_id, playlist_id, int(track_ref), track_ref)
        else:
            query = """
                SELECT pt.id, pt.video_id, pt.ytm_set_video_id, p.ytm_playlist_id
                FROM playlist_tracks pt
                JOIN playlists p ON p.id = pt.playlist_id
                WHERE p.user_id = ? AND pt.playlist_id = ? AND pt.video_id = ?
                LIMIT 1
            """
            params = (user_id, playlist_id, track_ref)

        async with db.execute(query, params) as cur:
            row = await cur.fetchone()
            return dict(row) if row else None


async def remove_track_from_playlist(
    playlist_id: int, track_ref: str, user_id: str = "default"
) -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute(
            "SELECT id FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, user_id),
        ) as cur:
            if not await cur.fetchone():
                return False

        if track_ref.isdigit():
            cursor = await db.execute(
                "DELETE FROM playlist_tracks WHERE playlist_id = ? AND (id = ? OR video_id = ?)",
                (playlist_id, int(track_ref), track_ref),
            )
        else:
            cursor = await db.execute(
                "DELETE FROM playlist_tracks WHERE playlist_id = ? AND video_id = ?",
                (playlist_id, track_ref),
            )
        await db.commit()
        return cursor.rowcount > 0


async def reorder_playlist_tracks(
    playlist_id: int, track_ids: List[int], user_id: str = "default"
) -> Optional[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute(
            "SELECT id FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, user_id),
        ) as cur:
            if not await cur.fetchone():
                return None
        for index, track_id in enumerate(track_ids):
            await db.execute(
                "UPDATE playlist_tracks SET position = ? WHERE id = ? AND playlist_id = ?",
                (index, track_id, playlist_id),
            )
        await db.commit()
    return await get_playlist_detail(playlist_id, user_id=user_id)


async def get_play_history(limit: int = 50, user_id: str = "default") -> List[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            """
            SELECT id, video_id, title, artist, thumbnail, played_at
            FROM play_history
            WHERE user_id = ?
            ORDER BY played_at DESC, id DESC
            LIMIT ?
            """,
            (user_id, limit),
        ) as cursor:
            rows = await cursor.fetchall()
            return [_row_to_track(row) for row in rows]


async def record_play_history(
    video_id: str, title: str, artist: str, thumbnail: str, user_id: str = "default"
) -> Dict[str, Any]:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "DELETE FROM play_history WHERE user_id = ? AND video_id = ?",
            (user_id, video_id),
        )
        cursor = await db.execute(
            "INSERT INTO play_history (user_id, video_id, title, artist, thumbnail) VALUES (?, ?, ?, ?, ?)",
            (user_id, video_id, title, artist, thumbnail),
        )
        await db.commit()
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, video_id, title, artist, thumbnail, played_at FROM play_history WHERE id = ?",
            (cursor.lastrowid,),
        ) as cur:
            row = await cur.fetchone()
            return _row_to_track(row)


async def clear_play_history(user_id: str = "default") -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("DELETE FROM play_history WHERE user_id = ?", (user_id,))
        await db.commit()
