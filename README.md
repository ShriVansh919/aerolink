# AeroLink

A link shortener you can feel. Paste a long link, get a short one, and watch every click land the moment it happens.

There is no sign-up. Each visitor gets their own links, starting with five samples.

## Run it

You need Node 22.19 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:5173. Everything runs on your machine, and the data stays in `.wrangler`. No Cloudflare account is needed.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs everything, with instant updates |
| `npm test` | Tests the server inside the same runtime it uses online |
| `npm run check` | Checks the types |
| `npm run build` | Checks the types and builds the pages |
| `npm run deploy` | Builds, updates the online database and puts it live |

## How it is built

**React, TypeScript, Tailwind and Motion** in `client`, a **Cloudflare Worker with Hono, D1 and a Durable Object** in `server`, and the few rules both sides share in `shared`.

- **The threads are simulated.** Every thread on the start page is a string of 46 points, each pulled by its neighbours, drawn on a canvas at about 2 ms a frame. That is why the pointer can pluck them. See `client/src/ui/silk.tsx`.
- **The chart is the same idea.** The clicks set where the threads want to be, and they swing there. Pick another link and its threads flow into place in the new colour. See `client/src/ui/strand.tsx`.
- **Clicks are live from anywhere.** Each visitor has one Durable Object holding the WebSockets of their open pages. Whichever Worker counts a click tells that object, and it tells the pages. Between clicks it can sleep without dropping them. See `server/live.ts`.
- **Counting is one atomic step.** Clicks are kept per hour inside the link, so recording one, checking the link is on and reading where it goes is a single `UPDATE ... RETURNING`. See `server/links.ts`.
- **Nothing to wake up.** The start page is served as a plain file from Cloudflare's network, and the Worker has no server to boot.
- **Private by default.** A visitor is a random key in an HttpOnly cookie, and only its hash is stored. The app stores no IP addresses.

## Put it online

It is live at https://aerolink.shrivansh.workers.dev and fits Cloudflare's free plan. `npm run deploy` is all it takes.

For your own copy, run `npx wrangler login` and `npx wrangler d1 create aerolink`, then put the `database_id` it prints into `wrangler.jsonc`.
