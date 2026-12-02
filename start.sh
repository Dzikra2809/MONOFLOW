#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Starting MONOFLOW Backend on http://localhost:8000 ..."
(
  cd "$ROOT_DIR/backend"
  if [ -d "venv/bin" ]; then
    source venv/bin/activate
  elif [ -d "venv/Scripts" ]; then
    source venv/Scripts/activate
  fi
  uvicorn main:app --host 0.0.0.0 --port 8000 --reload
) &
BACK_PID=$!

echo "Starting MONOFLOW Frontend on http://0.0.0.0:5173 ..."
(
  cd "$ROOT_DIR/frontend"
  npm run dev -- --host
) &
FRONT_PID=$!

trap "kill $BACK_PID $FRONT_PID 2>/dev/null || true" EXIT INT TERM
wait
