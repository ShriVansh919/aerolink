# AeroLink

A link shortener you can feel. Paste a long link, get a short one, and watch every click land the moment it happens.

**[Open AeroLink](https://aerolink.shrivansh.workers.dev/gh-aerolink)**

Without signing in it is a trial: five sample links with made-up visitors, to see how it works. Sign in with Google to make your own, 10 at a time and each live for 30 days, and see where every visitor came from.

## Run it

You need Node 22.19 or newer. Put this in `.env`:

```sh
ORIGIN=http://localhost:5173
FRONT_KEY=dev
SECRET=dev
ADMIN_EMAIL=you@example.com
PORT=5174
```

Then run `npm install` and `npm run dev`, and open http://localhost:5173. The data stays in `.data`. Without Google keys, visitors can make links without signing in.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs everything, with instant updates |
| `npm test` | Runs the tests |
| `npm run build` | Checks the types and builds the pages |
| `./deploy.sh` | Builds and tests on the server, then starts the new version |

## How it is built

**React, TypeScript, Tailwind and Motion** in `client`, **Node, Hono and SQLite** in `server`, a small **Cloudflare Worker** in `front`, and the rules they share in `shared`.

- **The threads are simulated.** Every thread on the start page is a string of 46 points, each pulled by its neighbours, drawn on a canvas at about 2 ms a frame. That is why the pointer can pluck them. See `client/src/ui/silk.tsx`.
- **The chart is the same idea.** The clicks set where the threads want to be, and they swing there. See `client/src/ui/strand.tsx`.
- **Counting is one atomic step.** Clicks are kept per hour inside the link, so recording one, checking the link is on and reading where it goes is a single `UPDATE ... RETURNING`. See `server/links.ts`.
- **The front door keeps links working.** The app runs in Docker on one AWS server. The Worker in front holds the public address, adds the rough location of each visit, and signs every request with a key so nobody can go around it. If the server is down, it still opens the owner's links from its own copy. See `front/index.ts`.
- **Sign-in is Google's code flow with PKCE.** Sessions are random keys, and only their hashes are stored. See `server/who.ts`.
- **Visits are honest.** Previews, scanners and search engines are counted apart, and the owner's own clicks are left out. Pages that load the small `t.js` also report how long they were in view. See `server/visits.ts`.
- **People see three things about a visit to their link:** where from, the IP address, and how long it lasted. Only that and the time of the visit are stored for them, in a table of its own, for the last 100 visits to each link. The trial runs through the same code, with made-up visitors. See `server/openings.ts`.
- **The owner's dashboard is one list, cut many ways.** The server sends every visit once, and the page works out the numbers, the map, the grids and each person's record from that same list, so they always agree. Picking a country, a place or an hour narrows all of it. See `client/src/admin`.
- **Privacy.** Everything about a visit goes when its link ends. The owner's links don't end, so there IP addresses are erased after 90 days. [The privacy page](https://aerolink.shrivansh.workers.dev/privacy) says what is noted and who sees it.

## Put it online

`server`: add `SITE` (the server's host name) and real keys to `.env`, then run `docker compose up -d`. Caddy gets the certificate.

`front`: set `SERVER` in `front/wrangler.jsonc`, store the key with `npx wrangler secret put FRONT_KEY`, and run `npm run deploy`.
