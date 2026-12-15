# BestixAFK v2

A small, authenticated control API for Minecraft Java AFK sessions. This is a clean replacement implementation; it does not reuse the old controller code.

## Current scope

- Multiple offline-mode Java usernames (3–16 Latin letters, digits, underscores).
- Server address parsing: omitted port defaults to `25565`; custom ports can be written as `host:port`.
- Start/connect, status, disconnect and remove session endpoints.
- Per-request bearer-token authentication.
- Session duration reporting.
- No automatic movement, anti-kick tricks, anti-cheat bypass or automatic reconnect. The server may disconnect an idle client, and its rules determine whether AFK clients are allowed.

## Run locally

Requires Node.js 20+.

```sh
npm ci
CONTROL_TOKEN='replace-with-a-long-random-secret' npm start
```

Health check: `GET /healthz` (public). All `/v1/*` routes require:

```
Authorization: Bearer <CONTROL_TOKEN>
```

## API

Connect:

```http
POST /v1/connect
Authorization: Bearer <CONTROL_TOKEN>
Content-Type: application/json

{"id":"main","username":"PlayerName","server":"play.example.net"}
```

Use `"server":"play.example.net:25570"` for a custom port. The default is `25565`. Optional `version` can pin a Minecraft protocol version; otherwise Mineflayer auto-detects.

Status: `GET /v1/status`

Disconnect: `POST /v1/disconnect/main`

Remove session: `DELETE /v1/sessions/main`

## Render

The included `render.yaml` describes a free web service in Frankfurt. Set `CONTROL_TOKEN` in the Render Environment page before using the API. Do not paste the token into chat or commit it to GitHub.

**Availability note:** Render's free web services can spin down when idle and are not a guaranteed 24/7 game-bot host. Continuous operation may require an always-on worker plan or another host. This repository does not claim 24/7 availability on the free tier.

## Telegram panel

The controller API is the backend only. The Telegram bot menu still needs to be connected to these endpoints and configured with the same bearer token. No Telegram bot token or Minecraft password is stored in this repository.
