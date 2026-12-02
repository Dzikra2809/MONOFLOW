# MONOFLOW — Ad-Free Personal Music Streaming Website

A full-stack personal music streaming web application pairing a responsive dark-mode glassmorphic React frontend with a Python FastAPI backend (compatible with both **Vercel Serverless** and local development), YouTube Music account sync (`ytmusicapi`), live LRC lyrics via LRCLIB, and persistent library support.

## Project Structure

- `/frontend` — React + Vite + TypeScript + Tailwind CSS (Responsive Desktop, Tablet & Mobile Website)
- `/backend` — FastAPI + SQLite (`aiosqlite`) + `ytmusicapi` + `yt-dlp` + Piped fallback
- `/api/index.py` & `vercel.json` — Full-stack single-project **Vercel** deployment configuration
- `start.bat` / `start.sh` — Local development launchers

## Deploy to Vercel (100% Free)
See **[DEPLOY_VERCEL.md](./DEPLOY_VERCEL.md)** for step-by-step instructions via GitHub or `npx vercel`.

## Local Development (`start.bat`)
```bat
start.bat
```
- **Backend API:** `http://localhost:8000`
- **Frontend Website:** `http://localhost:5173`
