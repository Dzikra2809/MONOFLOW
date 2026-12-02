import json
from fastapi.testclient import TestClient
from main import app


def main():
    with TestClient(app) as client:
        r = client.get("/api/health")
        print("HEALTH:", r.status_code, r.json())

        home = client.get("/api/home")
        hdata = home.json()
        print(
            "HOME:",
            home.status_code,
            "trending:",
            len(hdata.get("trending", [])),
            "sections:",
            len(hdata.get("sections", [])),
        )
        if hdata.get("trending"):
            print("SAMPLE HOME TRACK:", json.dumps(hdata["trending"][0]))

        search = client.get("/api/search?q=daft+punk+instant+crush")
        sdata = search.json()
        print("SEARCH:", search.status_code, "results:", len(sdata.get("results", [])))

        if sdata.get("results"):
            t = sdata["results"][0]
            vid = t["videoId"]
            print("FIRST SEARCH:", vid, t["title"], t["artist"], t["duration"])

            st = client.get(f"/api/stream/{vid}")
            st_data = st.json()
            safe_st = {
                k: (v[:70] + "..." if k == "streamUrl" and isinstance(v, str) else v)
                for k, v in st_data.items()
            }
            print("STREAM:", st.status_code, safe_st)

            ly = client.get(
                "/api/lyrics",
                params={"track": t["title"], "artist": t["artist"], "duration": t["duration"]},
            )
            ldata = ly.json()
            print("LYRICS:", ly.status_code, "synced:", ldata.get("synced"), "lines:", len(ldata.get("lines", [])))

        like_res = client.post(
            "/api/likes",
            json={
                "videoId": "test_vid_1",
                "title": "Test Song",
                "artist": "Test Artist",
                "album": "Test Album",
                "thumbnail": "",
                "duration": 200,
            },
        )
        print("LIKE POST:", like_res.status_code)
        print("LIKES GET:", len(client.get("/api/likes").json()["tracks"]))
        print("LIKE DEL:", client.delete("/api/likes/test_vid_1").status_code)

        pl = client.post("/api/playlists", json={"name": "Late Night", "description": "Chill"}).json()["playlist"]
        pid = pl["id"]
        print("PLAYLIST CREATED:", pid, pl["name"])
        client.post(
            f"/api/playlists/{pid}/tracks",
            json={
                "videoId": "test_vid_1",
                "title": "Test Song",
                "artist": "Test Artist",
                "album": "",
                "thumbnail": "",
                "duration": 200,
            },
        )
        pl_detail = client.get(f"/api/playlists/{pid}").json()["playlist"]
        print("PLAYLIST TRACKS:", len(pl_detail["tracks"]))
        client.delete(f"/api/playlists/{pid}")

        client.post(
            "/api/history",
            json={
                "videoId": "test_vid_1",
                "title": "Test Song",
                "artist": "Test Artist",
                "thumbnail": "",
            },
        )
        print("HISTORY:", len(client.get("/api/history").json()["tracks"]))
        client.delete("/api/history")


if __name__ == "__main__":
    main()
