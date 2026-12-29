# BriefReady — Evidence-Grounded Requirement Clarification Office

**Turn messy client chats, PDFs, DOCX files, voice notes, and wireframes into 100% quote-grounded project briefs — before you quote or build.**

- **Live App (Vercel):** `/` (Home Overview) · `/office` (Interactive 6-Desk Workspace)
- **Backend API (Render):** FastAPI + SQLAlchemy + PyMySQL
- **Database (TiDB Cloud Serverless):** 17 normalized tables (`backend/sql/schema.sql`)

---

## Quick Access for Judges (Zero Friction)

No login or signup is required to explore or test everything:

- **Open Guest Mode:** Visit `/` → click **Open Office →** (starts clean with fresh workspace).
- **Optional Demo Accounts** (1-click buttons inside Sign-In & Hero):
  - **Builder (Agency / Team):** `builder@briefready.demo` / `Demo@1234`
  - **Client Self-Check:** `client@briefready.demo` / `Demo@1234`
- **No OTP, no mandatory T&C checkboxes.** Optional accounts simply let users save and restore their multi-project tabbed workspace and role in TiDB Cloud.

---

## Flagship Highlights (36 Built-In Features Across 6 Desks)

| Desk | Purpose | Key Features |
|---|---|---|
| **Intake** | Multimodal intake & noise cleanup | PDF/DOCX/TXT/MD/image/audio upload (15 MB), WhatsApp/Slack cleaner, wireframe spatial pinning, timestamped audio replay, multi-source conflict merger, local PII Shield |
| **Live Call** | Real-time meeting companion | Live speech capture in 18 languages, ticking off open decisions & catching red flags live, 1-click send to Intake |
| **Evidence Audit** | Anti-hallucination trust layer | Bidirectional quote highlighting, deterministic word-boundary & fuzzy verifier (`POST /api/v1/verify/test`), explainable labels, edit provenance, 4-Reader Simulator |
| **Risks & Graph** | Intelligence & scope radar | Unified 5-pillar readiness score, contradiction/iceberg/red-flag radar, negation-safe detection, cross-file conflict checks, 3-column dependency graph, "Like X" deconstructor |
| **Project Brief** | Strict Brief vs. Advisory Sandbox | Factual-only brief separated from AI tips, Auto Out-of-Scope block, testable DoD builder, dependency milestones, safe Markdown preview, live FX conversion, PDF & zero-login SHA-256 Client Approval Portal |
| **MCQs & Shield** | Alignment & scope protection | Tailored A/B/C MCQs (for both Builders & Clients), unified plain-text Copy & Web Share, multi-round `v1 → v2` visual diff, Scope Negotiation Copilot, post-approval "Quick Favor" change-order detector |

### Core Engineering Differentiators
- **Realistic Interactive Office (Core Three.js, Zero External Scripts):** `ACESFilmicToneMapping`, `PCFSoftShadowMap`, procedural `PMREMGenerator` RoomEnvironment reflections, procedural PBR canvas textures (walnut wood grain, concrete/carpet floor tiles, brushed anodized metal, woven fabric, acoustic slat wall), day/night sky dome, contact AO shadows, frosted glass partitions, overhead linear LEDs, ergonomic mesh chairs, warm desk lamps, and a tuned quarter-res selective bloom pass.
- **Instant Local Rules (<25ms) + 10-Model AI Resilience:** Instant deterministic local analysis in-browser; AI mode cascades across 10 active Gemini & Gemma 4 models (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-helium`, `gemini-4-hydrogen`, `gemini-3-flash-preview`, `gemini-2.5-flash-lite`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`) with smart per-model cooldowns.
- **Fast LLM-Free Translation (18 Languages):** Dedicated MT cascade (`Google Translate GTX → Lingva → MyMemory`) with local PII masking before outbound calls, shared browser + server LRU caching, and zero LLM waits (including Hindi, Odia, Odlish, Hinglish, Bengali, Assamese, Telugu, Tamil, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Urdu RTL, Spanish, French, German, English).
- **Strict Security & CSP:** Zero `innerHTML` / `outerHTML` / `eval` / inline `style=`; custom safe DOM Markdown renderer ([frontend/md-render.js](frontend/md-render.js)); local PII Shield masks emails, phones, UPI, PAN, Aadhaar, GSTIN, AWS/Slack tokens, JWTs & Luhn 16-digit cards; `require_project_access` BOLA/IDOR enforcement across all project routes; blocker-gated atomic `UPDATE ... WHERE is_locked IS FALSE` approval locking; `allow_credentials=False` CORS; rightmost `X-Forwarded-For` rate limiting.

---

## Project Layout

```text
BriefReady_Integrated/
├── frontend/
│   ├── index.html               # Home Overview & Interactive Showcase (/)
│   ├── home-showcase.css/.js    # Scroll-integrated architectural bands & 6-desk walkthrough
│   ├── office/index.html        # Full 6-Desk Workspace (/office)
│   ├── md-render.js             # Strict-CSP safe DOM Markdown renderer
│   ├── app.js                   # Core state, API client, instant local rules, realistic 3D office
│   ├── award-features.js/.css   # Grounding verifier, stress tests, approval portal, copilot, DoD
│   ├── winners-features.js      # Live Call, 4-Reader Simulator, chat bubbles, sitemap, reply check
│   ├── full-i18n-and-extras.js  # 18-lang MT translator, interactive MCQs, MD editor
│   ├── auth-ui.js               # Optional auth + 1-click Demo Builder/Client login
│   ├── styles.css               # Responsive Light/Dark design system (320px–1920px+)
│   ├── three.min.js             # Bundled Three.js core (zero external CDN)
│   └── vercel.json              # Clean /office rewrites, legacy redirects & security headers
├── backend/
│   ├── app/                     # FastAPI app, routes, services, SQLAlchemy models & schemas
│   ├── sql/schema.sql           # Complete 17-table TiDB/MySQL schema
│   ├── tests/                   # Backend pytest suite
│   ├── Dockerfile               # Production container (--proxy-headers, tests excluded)
│   ├── docker-compose.yml       # Local API + MySQL setup
│   └── .env.example             # Environment variable template (never commit .env!)
└── render.yaml                  # Render backend deployment blueprint
```

---

## Local Development

### Frontend (Vercel-compatible static site)
Serve `frontend/` over HTTP (required for clean `/office` routing):
```powershell
python -m http.server 5500 --directory frontend
```
Open `http://127.0.0.1:5500/` and `http://127.0.0.1:5500/office`.

### Backend (FastAPI + TiDB Cloud or SQLite)
```powershell
cd backend
Copy-Item .env.example .env   # Add GEMINI_API_KEY and DATABASE_URL (optional for local mode)
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
- Health: `http://127.0.0.1:8000/health`
- Docs: `http://127.0.0.1:8000/docs`
- Tests: `python -m pytest -q`

### Deployment Checklist
1. **TiDB Cloud:** Run `backend/sql/schema.sql` (17 tables) in SQL Editor.
2. **Render:** Set `DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`, `GEMINI_TIMEOUT_SECONDS=0`, `PUBLIC_APP_BASE_URL`, `CORS_ORIGINS`, and `APP_ENV=production`.
3. **Vercel:** Root Directory = `frontend`, Output Directory = `.`, `cleanUrls: true` (configured in `frontend/vercel.json`).
