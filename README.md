# AeroLink

A link shortener you can feel. Paste a long link, get a short one, and watch every click land the moment it happens.

There is no sign-up. Each visitor gets their own links, starting with five samples.

## Run it

You need Node 22.18 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:5173. The first run downloads a small MongoDB, which keeps its data in `.data`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs everything, with instant updates |
| `npm test` | Tests the server against a real, temporary MongoDB |
| `npm run check` | Checks the types |
| `npm run build` then `npm start` | Runs the finished site |

## How it is built

**React, TypeScript, Tailwind and Motion** in `client`, **Express and MongoDB** in `server`, and the few rules both sides share in `shared`.

- **The threads are simulated.** Every thread on the start page is a string of 46 points, each pulled by its neighbours, drawn on a canvas at about 2 ms a frame. That is why the pointer can pluck them. See `client/src/ui/silk.tsx`.
- **The chart is the same idea.** The clicks set where the threads want to be, and they swing there. Pick another link and its threads flow into place in the new colour. See `client/src/ui/strand.tsx`.
- **Clicks are live across servers.** The server watches the database itself through a MongoDB change stream and passes each click to the right open page with server-sent events. See `server/live.ts`.
- **Counting is one atomic step.** Clicks are kept per hour inside the link, so recording one is a single `$inc`. See `server/links.ts`.
- **Private by default.** A visitor is a random key in an HttpOnly cookie, and only its hash is stored. No IP addresses are stored.

## Put it online

It needs a host that runs Node and keeps connections open, and a MongoDB replica set. MongoDB Atlas is one, including its free tier.

1. Set `MONGODB_URI`. The host usually sets `PORT` itself.
2. Build with `npm install --include=dev && npm run build`.
3. Start with `npm start`.
