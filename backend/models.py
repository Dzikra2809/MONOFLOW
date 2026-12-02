from __future__ import annotations

from typing import List, Optional
from pydantic import BaseModel, Field


class TrackPayload(BaseModel):
    video_id: str = Field(..., alias="videoId", min_length=1)
    title: str = Field(..., min_length=1)
    artist: str = "Unknown Artist"
    album: str = ""
    thumbnail: str = ""
    duration: int = 0

    model_config = {"populate_by_name": True}


class HistoryPayload(BaseModel):
    video_id: str = Field(..., alias="videoId", min_length=1)
    title: str = Field(..., min_length=1)
    artist: str = "Unknown Artist"
    thumbnail: str = ""

    model_config = {"populate_by_name": True}


class PlaylistCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = ""
    sync_to_ytm: bool = Field(default=True, alias="syncToYtm")

    model_config = {"populate_by_name": True}


class PlaylistUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = None


class PlaylistReorderPayload(BaseModel):
    track_ids: List[int] = Field(..., alias="trackIds")

    model_config = {"populate_by_name": True}


class BrowserAuthPayload(BaseModel):
    headers_raw: str = Field(..., alias="headersRaw", min_length=10)

    model_config = {"populate_by_name": True}

