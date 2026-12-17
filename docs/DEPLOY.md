# Deploying Monopardy

Monopardy is a static Vite + React app. Vercel serves the files; live
multiplayer runs over **Supabase Realtime** (Vercel serverless functions can't
keep websocket connections open, so we don't use them). The room creator's
browser runs the game engine and broadcasts the state to everyone else, so
there is no game server and no database tables.

You need two free accounts: **Vercel** and **Supabase**. Total time is about
10 minutes.

---

## 1. Create the Supabase project (realtime)

1. Go to <https://supabase.com> and sign up (GitHub sign-in is fine).
2. Click **New project**.
   - Organization: your personal org (Free plan).
   - Name: `monopardy`.
   - Database password: click **Generate** and save it somewhere. The game
     doesn't use it, but Supabase requires one.
   - Region: **South Asia (Mumbai) `ap-south-1`**, closest to Indian players.
3. Wait for the project to finish provisioning (1 to 2 minutes).
4. Open **Project Settings > API Keys** (or the **Connect** button at the top).
   Copy two values:
   - **Project URL**, like `https://abcdefghijkl.supabase.co`
   - **Publishable key** (`sb_publishable_...`). If your project only shows
     legacy keys, use the **anon public** key instead. Either works.
   - Do **not** copy the secret / `service_role` key. It must never go in the
     browser.
5. Open **Realtime > Settings** and check that
   **Allow public access to channels** is **enabled** (it is by default). The
   game uses public broadcast and presence channels named `room:<CODE>`.

Nothing else is needed in Supabase: no tables, no SQL, no auth setup.

## 2. Import the repo into Vercel

1. Go to <https://vercel.com/new> and sign in with GitHub.
2. Under **Import Git Repository**, choose `Krishna1186/monopardy`. If it isn't
   listed, click **Adjust GitHub App Permissions** and give Vercel access to the
   repo.
3. On the configure screen:
   - Framework Preset: **Vite** (auto-detected; `vercel.json` also sets it).
   - Root Directory: `./`
   - Build and output settings: leave the defaults. `vercel.json` sets
     install `npm ci`, build `npm run build`, output `dist`.
4. Expand **Environment Variables** and add both, for all environments
   (Production, Preview, Development):

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | the Project URL from step 1.4 |
   | `VITE_SUPABASE_ANON_KEY` | the publishable (or anon) key from step 1.4 |

5. Click **Deploy**. After about a minute you get a URL like
   `https://monopardy.vercel.app`.

From now on every push to `main` deploys to production, and every pull request
gets its own preview URL posted on the PR.

## 3. Check it works

1. Open the production URL on two different devices (or a normal and an
   incognito window).
2. Create a room on one, join with the room code on the other.
3. Both players should appear in the lobby within a second or two. Roll the
   dice on one and confirm the other sees the move.

If players don't see each other, see Troubleshooting below.

---

## Environment variables

| Variable | Required | Where it's used |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | for online play | `src/config.ts`, Supabase client |
| `VITE_SUPABASE_ANON_KEY` | for online play | `src/config.ts`, Supabase client (publishable or legacy anon key) |

- Both values are public by design and end up in the browser bundle. Supabase
  publishable/anon keys are meant for this.
- Vite bakes `VITE_*` variables in **at build time**. After changing them in
  Vercel, go to **Deployments**, open the latest one, and click **Redeploy**.
- If either is missing, the app still builds and runs in **local mode**: rooms
  work only between tabs of the same browser. Handy for development, useless
  for real games, so set both in Vercel.

## Local development

```bash
nvm use            # Node 22 (see .nvmrc); Node 20.19+ also works
npm install
cp .env.example .env.local   # optional: fill in Supabase values for online mode
npm run dev        # http://localhost:5173
npm test           # unit tests (engine)
npm run build      # same build Vercel runs
```

Without `.env.local`, open several tabs on `localhost:5173` to play locally.

## Custom domain (optional)

Vercel project > **Settings > Domains** > add your domain and follow the DNS
instructions. No code change is needed.

## Free-tier notes

- **Supabase Free** projects are **paused after about a week with no
  activity**. If online play stops working after a quiet spell, open the
  Supabase dashboard and click **Restore project**. Free-tier Realtime limits
  (concurrent connections and messages per second) are far above what 4-player
  rooms need for casual play.
- **Vercel Hobby** is free for personal, non-commercial projects.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Lobby says "local mode" on the live site | Env vars missing or misnamed. Check the exact names above, then **Redeploy**. |
| Players can't see each other | Supabase project paused (restore it), or **Allow public access to channels** is disabled in Realtime settings. |
| `PrivateOnly` error in the browser console | Same as above: enable public access to channels. |
| Refreshing a page like `/room/ABCD` gives 404 | `vercel.json` rewrites must be present; it routes all non-asset paths to `index.html`. |
| Vercel build fails on `npm ci` | `package-lock.json` is out of date. Run `npm install` locally and commit the lockfile. |
| Host closes their tab and the game freezes | Expected: the room creator's browser runs the game. Keep the host's tab open for the whole game. |

## Troubleshooting "Online play is not available" / "Realtime connection failed"

1. **Realtime public access.** Supabase dashboard -> Project Settings -> Realtime: turn **Allow public access** on. Monopardy uses public Broadcast/Presence channels and no Supabase login, so private-only mode refuses every room.
2. **Env var values.** `VITE_SUPABASE_URL` must be the Project URL (`https://<ref>.supabase.co`), not the dashboard link. `VITE_SUPABASE_ANON_KEY` must be the publishable key (`sb_publishable_...`) or the legacy `anon` key, never a secret/service_role key. No quotes or spaces.
3. **Redeploy.** Vite bakes env vars in at build time: after adding or changing them, redeploy in Vercel (Deployments -> ... -> Redeploy), and make sure they are set for the Production environment.
4. **Paused project.** Free Supabase projects pause after a week without use; restore it from the dashboard.
