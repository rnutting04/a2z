# A2Z

Tracks a card collection: purchases, sales, trades and expenses, with average cost and realized profit.

- `frontend/`: React and TypeScript (Vite). All accounting is in `src/ledger.ts`.
- `backend/`: FastAPI and SQLAlchemy. Stores data, handles accounts, refuses anything that would oversell an item.

In production one container serves both the API and the built frontend.

## Run locally

```sh
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
A2Z_DEV=1 .venv/bin/uvicorn app.main:app --reload
```

```sh
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The local invite code is `dev`, and data goes to `backend/dev.db`.

Tests: `.venv/bin/python -m pytest` in `backend`, `npm test` in `frontend`.

## Deploy for free

1. Create a project at [neon.com](https://neon.com) in AWS US East 1 (N. Virginia) and copy its connection string, with connection pooling off.
2. In [Render](https://dashboard.render.com), choose New > Blueprint and pick this repo.
3. Enter the connection string as `DATABASE_URL`, and make up a `SIGNUP_CODE` of 10 characters or more.
4. Open the site, choose Create an account, and use the invite code.

Later pushes to `main` deploy automatically once CI passes, as long as Render has access to the GitHub repo. The free service sleeps after 15 idle minutes, so the first visit after that takes about a minute.

## Reset a password

```sh
cd backend
A2Z_DEV=1 DATABASE_URL='<Neon connection string>' .venv/bin/python -m app.reset_password USERNAME
```
