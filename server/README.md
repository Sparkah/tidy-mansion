# Tidy Mansion Co-op Multiplayer Server

Standalone Node.js 22+ authoritative co-op relay & referee WebSocket server for **Tidy Mansion** (`tidy-mansion-v1`).

## Features
- Up to **4 concurrent co-op cleaners** (`p1`–`p4`) per room + up to **8 spectators**
- Room codes (`?room=XXXXXX`) with per-tab private resume tokens and 60-second reconnect grace
- 30 Hz client-owned first-person player pose relay (position, yaw/pitch, active cleaning tool, active action, held prop)
- Server-authoritative shared cleaning state across all 3 mansion rooms:
  - Dynamic stain scrubbing progress + shared UV scrub strokes (`scrub`)
  - Vacuum dust/cobweb suction progress (`vacuum`)
  - Atomic trash bagging (`trash`)
  - Atomic interactive room fixes (`fix`)
  - Contested prop pickup/drop/placement + shared Pip robot learned rules (`pick`, `drop`, `place`)
  - Synchronized room unlock & transition (`next_room`)
- Health route at `GET /healthz`, strict `ALLOWED_ORIGINS` enforcement, rate limiting, and heartbeat cleanup.

## Local Development
```bash
pnpm --dir server install
ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000 pnpm --dir server start
```
Then run the Vite client with `GAME_MULTIPLAYER_SIGNALING_URL=ws://127.0.0.1:8787/ws`.

## Cloud Computer Deployment
Deploy `server/` (`authoritative_server.mjs`, `room_manifest.mjs`, `package.json`, `pnpm-lock.yaml`) to a Cloud Computer behind an HTTPS/WSS reverse proxy forwarding `/ws` and `/healthz`, set `ALLOWED_ORIGINS` to the published game origin(s), and update `public/multiplayer/bootstrap.json` `signalingUrl` to `wss://<host>/ws`.
