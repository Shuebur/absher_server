# Member Portal DEMO API

Express + PostgreSQL mock API for the Flutter apps (`absher_app`, `absher-admin`).
All data is fake DEMO / sample data.

## Run locally

```bash
npm install
node server.js          # http://localhost:3000
```

Without `DATABASE_URL`, an embedded PostgreSQL starts automatically in `./.pgdata`
(data survives restarts; delete the folder to reset). Demo logins: `DEMO1001` / `password123`,
`DEMO1002` / `password123`. Local admin key: `demo-admin-key`.

To use your own PostgreSQL, copy `.env.example` to `.env` and set `DATABASE_URL`.

## Deploy to Vercel (free Hobby plan, for testing)

1. Push this folder to a GitHub repo (or run `npx vercel` inside it).
2. On vercel.com: **Add New → Project →** import the repo. If the repo contains the whole
   project, set **Root Directory** to `absher-sever`. Framework preset: **Other**.
3. **Storage → Create Database → Neon (Postgres)** and connect it to the project.
   This adds `DATABASE_URL` automatically.
4. **Settings → Environment Variables:** add `ADMIN_KEY` = a long random secret.
   (Admin APIs return 503 until it is set.)https://github.com/Shuebur/absher_server/blob/main/README.md
5. Deploy. Tables and demo users are created on the first request.
6. Test: `curl https://<project>.vercel.app/` → `{"status":"ok",...}`

Build the Flutter apps against it:






```bash
flutter run --dart-define=API_BASE_URL=https://<project>.vercel.app
```

Notes: Vercel's Hobby plan is for non-commercial use only. The first request after idle
may take a second or two (cold start).

## Endpoints

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/customer/login/` | — |
| GET | `/api/v1/customer/details/` | `Bearer <token>` or `Token <token>` |
| GET | `/api/v1/customer/id-card/` | `Bearer <token>` or `Token <token>` |
| GET | `/api/v1/customer/?page=&limit=&q=&status=` | `X-Admin-Key` |
| POST | `/api/v1/customer/register/` | `X-Admin-Key` |
| PATCH | `/api/v1/customer/<id_number>/` | `X-Admin-Key` |
| DELETE | `/api/v1/customer/<id_number>/` | `X-Admin-Key` |

## Files

- `app.js` – Express app (routes, auth, PNG card)
- `db.js` – PostgreSQL schema, seed data, queries
- `server.js` – local / VPS entry (`node server.js`)
- `api/index.js` + `vercel.json` – Vercel entry
- `fonts/` – Noto Sans (SIL OFL 1.1, see `fonts/OFL.txt`) used to draw the PNG card
