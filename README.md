# Monopardy

An online board game for 2 to 4 players that mixes a property-trading board
with buzzer trivia. Players are cartoon brains, the currency is **brain
cells**, and the last brain standing wins.

## Stack

- Vite + React + TypeScript, deployed as a static site on **Vercel**
- **Supabase Realtime** (broadcast + presence) for multiplayer rooms; the room
  creator's browser runs the game engine
- Vitest for engine tests

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173 (open several tabs to play locally)
npm test
npm run build
```

For online play, copy `.env.example` to `.env.local` and fill in your Supabase
URL and publishable key.

## Deploying

See **[docs/DEPLOY.md](docs/DEPLOY.md)** for step-by-step Supabase and Vercel
setup.

## Layout

| Path | Contents |
| --- | --- |
| `src/engine/`, `src/data/`, `src/shared/types.ts` | Rules engine and question bank |
| `src/net/` | Realtime transport (Supabase or same-browser) and `useGame` hook |
| `src/ui/`, `src/main.tsx`, `index.html`, `public/` | Board, screens and animations |
| `src/config.ts` | Reads deploy-time env vars |
| `vercel.json` | Vercel build, SPA rewrites, headers |
