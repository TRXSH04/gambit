# gambit — Minimal Frosted-Glass 3D Chess

A calm, minimalist 3D chess platform built with frosted-glass surfaces, full Monkeytype theme support, and instant online friend rooms.

**Live app:** https://play-gambit.vercel.app

## Features

- **Online 1v1 Friend Rooms:** Create a room with `Untimed`, `3+2`, `5+0`, or `10+0` time controls and share a short 6-character code or link. Supports live spectators, rematch color-swapping, and head-to-head session scoring.
- **Solo vs Bot:** Play against Easy, Medium, or Hard chess AI running off the main thread in a Web Worker.
- **Local Pass-and-Play:** Two players on one device with optional board orientation flip.
- **2D / 3D Camera Modes:** Switch between an angled 3D perspective and a flat top-down board view anytime.
- **Monkeytype Theme Engine & Command Palette:** Press `Esc` or `Ctrl+K` to search and live-preview themes, adjust audio, switch modes, or manage rooms.

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Online rooms work out of the box locally using an automatic in-memory fallback. For persistent multi-region serverless storage on Vercel, configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.

## Credits

- Theme definitions imported from [monkeytypegame/monkeytype](https://github.com/monkeytypegame/monkeytype) (GPL-3.0).
