# BriefReady — Integrated Frontend + Backend

This package contains the uploaded BriefReady browser application and the matching FastAPI + MySQL backend.

## Package layout

```text
BriefReady_Integrated/
├── frontend/
│   ├── index.html
│   ├── app.js
│   ├── styles.css
│   ├── three.min.js
│   └── public/
└── backend/
    ├── app/
    ├── sql/
    ├── tests/
    ├── Dockerfile
    ├── docker-compose.yml
    ├── requirements.txt
    └── .env.example
```

## Frontend-to-backend compatibility

The uploaded `frontend/app.js` already contains an API client and calls the following backend workflows:

- Health check and project list/detail synchronization.
- Create, rename, and delete projects.
- Analyze initial client requests.
- Read and review findings.
- Add, confirm, edit, and remove deliverables.
- Answer or dismiss clarification questions.
- Resolve scope/deadline/budget alerts.
- Process client replies.
- Export the brief and clarification questions.
- Read version history and compare versions.
- Configure review profiles and record blocker-gated approvals.
- Read the AI/privacy transparency metadata.

The backend exposes matching routes for these operations under `/api/v1`. The frontend keeps its local parser and localStorage fallback so the UI can still be opened without a reachable API.

## TiDB Cloud Setup (Hosted Database)

Local MySQL (`127.0.0.1:3306`) will not work when the backend is hosted publicly. The backend now includes built-in **TiDB Cloud TLS/SSL support** (`backend/app/db/session.py`).

1. Create a free **TiDB Cloud Serverless** cluster at https://tidbcloud.com.
2. In the cluster dashboard, click **Connect**, select **SQLAlchemy / PyMySQL**, and copy your host, username, and password (port is `4000`).
3. Run the SQL in `backend/sql/schema.sql` inside TiDB Cloud's SQL Editor (or let `AUTO_CREATE_TABLES=true` create the `briefready` tables automatically after creating the `briefready` database).
4. Set `DATABASE_URL` in `backend/.env` (local) or your hosting provider's environment variables:

   ```text
   DATABASE_URL=mysql+pymysql://<USER>:<PASSWORD>@gateway01.<REGION>.prod.aws.tidbcloud.com:4000/briefready?charset=utf8mb4
   ```

   URL-encode special characters in the password (for example, `@` becomes `%40`). TLS is enabled automatically for `*.tidbcloud.com` hosts using `certifi` / system CA certificates.

## Run with Docker on Windows

1. Install and start Docker Desktop.
2. Open PowerShell in the `backend` folder.
3. Create the environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

4. Open `.env` and add your Gemini key if you want Gemini analysis. Leave it blank to use the deterministic rule-engine fallback. Never put this key in frontend JavaScript or commit `.env`.
5. Start both services:

   ```powershell
   docker compose up -d --build
   ```

6. Check the services:

   ```powershell
   docker compose ps
   ```

7. Test:
   - API health: http://localhost:8000/health
   - Database readiness: http://localhost:8000/ready
   - Swagger docs: http://localhost:8000/docs

The Compose file maps MySQL host port `3307` to container port `3306`; the API connects internally to `mysql:3306`.

## Run the frontend locally

Use VS Code Live Server or another static web server to serve the `frontend` folder at `http://127.0.0.1:5500`. The frontend's default API base is `http://127.0.0.1:8000`, which matches the Docker port mapping.

In the app, click the **API status** control if you need to view or change the API base URL. For local Docker, use:

```text
http://127.0.0.1:8000
```

Do not add `/api/v1` to the base URL; the frontend appends endpoint paths itself.

## GitHub Pages deployment

The CORS allowlist includes the GitHub Pages origin:

```text
https://mouktikpanda1648.github.io
```

CORS origins contain only the origin, not the `/BriefReady/` path. GitHub Pages hosts static files only; it does not host FastAPI or MySQL.

If a visitor opens the public GitHub Pages site, `127.0.0.1` means that visitor's own computer. It will only connect if that visitor is running the backend locally. For shared public use, deploy the FastAPI backend to an HTTPS-capable host and MySQL to a managed database or persistent database service. Then set the frontend's API base URL to that public HTTPS API URL using the API status/settings dialog.

The browser frontend must never contain the Gemini API key or a shared server API secret. The sample `.env` leaves `API_ACCESS_TOKEN` blank because a secret embedded in public JavaScript is not secure. Add real user authentication or a trusted server-side proxy before opening a public production API.

## API features

| Feature | Backend route group |
|---|---|
| Project CRUD and analysis | `/api/v1/projects` and `/api/v1/projects/{project_id}` |
| Findings review | `/api/v1/projects/{project_id}/findings` |
| Deliverables checklist | `/api/v1/projects/{project_id}/deliverables` |
| Clarification questions | `/api/v1/projects/{project_id}/questions` |
| Scope alerts | `/api/v1/projects/{project_id}/alerts` |
| Client replies | `/api/v1/projects/{project_id}/replies` |
| Brief exports | `/api/v1/projects/{project_id}/brief/markdown` and `/questions/copy` |
| Version history and diffs | `/api/v1/projects/{project_id}/versions` |
| Review profiles and approvals | `/api/v1/projects/{project_id}/review-profile` and `/approvals` |
| Metadata | `/api/v1/meta/transparency`, `/api/v1/samples`, `/api/v1/templates`, `/api/v1/vague-terms` |

## Verify the backend

From the `backend` folder:

```powershell
python -m pytest -q
```

The included backend test suite currently passes 9 tests. The frontend JavaScript syntax was checked with `node --check app.js`.
