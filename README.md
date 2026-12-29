# BriefReady — Evidence-Grounded Requirement Clarification Office

> **Quote-backed project briefs, zero assumptions.**
> Turn messy client chats, PDFs, DOCX files, voice notes and wireframes into quote-grounded project briefs, before you quote or build.

**[Live Demo](https://briefready-integrated-1.vercel.app/)** · **[Open the Office](https://briefready-integrated-1.vercel.app/office)** · **[Source Code](https://github.com/rudracodesdev/Briefready_Integrated)**

| Layer | Technology |
|---|---|
| Frontend (Vercel) | Static HTML, CSS, JavaScript, Three.js |
| Backend API (Render) | FastAPI, SQLAlchemy, PyMySQL |
| Database | TiDB Cloud Serverless, 17 normalized tables |
| AI | Gemini and Gemma models, plus instant local rules |

---

## 🎯 The Problem

Project requirements rarely arrive as a clean document. They are scattered across chats, attachments, voice notes and sketches. Vague wording gets filled in with guesses, and those guesses become rework, missed expectations and scope disputes.

## ✨ The Solution

BriefReady grounds the brief in what the client actually said, keeps AI advice separate from facts, and surfaces what still needs to be asked.

## ⚡ Quick Access for Judges

No login or signup is required.

- **Guest mode:** open the [home page](https://briefready-integrated-1.vercel.app/) and click **Open Office →** to start with a fresh workspace.
- **Demo accounts** (1-click buttons in Sign-In and Hero):

| Role | Email | Password |
|---|---|---|
| Builder (Agency / Team) | `builder@briefready.demo` | `Demo@1234` |
| Client Self-Check | `client@briefready.demo` | `Demo@1234` |

There is no OTP and no mandatory T&C checkbox. Optional accounts save and restore your multi-project tabbed workspace and role in TiDB Cloud.

---

## 🏢 36 Built-In Features Across 6 Desks

| Desk | Purpose | Key Features |
|---|---|---|
| **Intake** | Multimodal intake and noise cleanup | PDF/DOCX/TXT/MD/image/audio upload (15 MB), WhatsApp/Slack cleaner, wireframe spatial pinning, timestamped audio replay, multi-source conflict merger, local PII Shield |
| **Live Call** | Real-time meeting companion | Live speech capture in 18 languages, ticks off open decisions and catches red flags, 1-click send to Intake |
| **Evidence Audit** | Anti-hallucination trust layer | Bidirectional quote highlighting, deterministic word-boundary and fuzzy verifier (`POST /api/v1/verify/test`), explainable labels, edit provenance, 4-Reader Simulator |
| **Risks & Graph** | Intelligence and scope radar | 5-pillar readiness score, contradiction/iceberg/red-flag radar, negation-safe detection, cross-file conflict checks, 3-column dependency graph, "Like X" deconstructor |
| **Project Brief** | Strict brief vs. advisory sandbox | Factual-only brief separated from AI tips, auto Out-of-Scope block, testable DoD builder, dependency milestones, safe Markdown preview, live FX conversion, PDF export, zero-login SHA-256 Client Approval Portal |
| **MCQs & Shield** | Alignment and scope protection | Tailored A/B/C MCQs for builders and clients, plain-text Copy and Web Share, `v1 → v2` visual diff, Scope Negotiation Copilot, post-approval "Quick Favor" change-order detector |

---

## 🏗️ Engineering Highlights

### Realistic interactive office
Built on core Three.js with no external scripts: ACES filmic tone mapping, soft shadows, procedural environment reflections and PBR textures, a day/night sky dome, contact AO shadows, frosted glass partitions and a tuned quarter-resolution bloom pass.

### Local rules plus AI resilience
Deterministic analysis runs in the browser in under 25 ms. AI mode cascades across 10 models with per-model cooldowns:

`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-helium`, `gemini-4-hydrogen`, `gemini-3-flash-preview`, `gemini-2.5-flash-lite`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`

### LLM-free translation in 18 languages
A machine translation cascade (Google Translate GTX → Lingva → MyMemory) with local PII masking before outbound calls, shared browser and server LRU caching, and no LLM waits.

English, Hindi, Hinglish, Odia, Odlish, Bengali, Assamese, Telugu, Tamil, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Urdu (RTL), Spanish, French and German.

### Security
- Strict CSP: no `innerHTML`, `outerHTML`, `eval` or inline `style=`, with a safe DOM Markdown renderer ([md-render.js](frontend/md-render.js)).
- Local PII Shield masks emails, phones, UPI, PAN, Aadhaar, GSTIN, AWS/Slack tokens, JWTs and Luhn-valid 16-digit cards.
- `require_project_access` enforces BOLA/IDOR protection on all project routes.
- Approval locking is blocker-gated and atomic (`UPDATE ... WHERE is_locked IS FALSE`).
- CORS uses `allow_credentials=False`; rate limiting reads the rightmost `X-Forwarded-For` address.

---

## 📁 Project Layout

```text
BriefReady_Integrated/
├── frontend/
│   ├── index.html               # Home overview and showcase (/)
│   ├── home-showcase.css/.js    # Scroll bands and 6-desk walkthrough
│   ├── office/index.html        # 6-Desk workspace (/office)
│   ├── md-render.js             # CSP-safe Markdown renderer
│   ├── app.js                   # Core state, API client, local rules, 3D office
│   ├── award-features.js/.css   # Verifier, stress tests, approval portal, copilot, DoD
│   ├── winners-features.js      # Live Call, 4-Reader Simulator, chat bubbles, sitemap, reply check
│   ├── full-i18n-and-extras.js  # Translator, interactive MCQs, MD editor
│   ├── auth-ui.js               # Optional auth and demo logins
│   ├── styles.css               # Responsive light/dark design system (320px–1920px+)
│   ├── three.min.js             # Bundled Three.js core
│   └── vercel.json              # Rewrites, redirects and security headers
├── backend/
│   ├── app/                     # FastAPI app, routes, services, models and schemas
│   ├── sql/schema.sql           # 17-table TiDB/MySQL schema
│   ├── tests/                   # Pytest suite
│   ├── Dockerfile               # Production container
│   ├── docker-compose.yml       # Local API and MySQL
│   └── .env.example             # Environment template (never commit .env)
└── render.yaml                  # Render deployment blueprint
```

---

## 🚀 Local Development

```bash
git clone https://github.com/rudracodesdev/Briefready_Integrated.git
cd Briefready_Integrated
```

### Frontend
Serve `frontend/` over HTTP, which clean `/office` routing requires:

```powershell
python -m http.server 5500 --directory frontend
```

Open `http://127.0.0.1:5500/` and `http://127.0.0.1:5500/office`.

### Backend (FastAPI with TiDB Cloud or SQLite)

```powershell
cd backend
Copy-Item .env.example .env   # Add GEMINI_API_KEY and DATABASE_URL (optional for local mode)
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

On macOS or Linux, use `cp .env.example .env` instead of `Copy-Item`.

- Health: `http://127.0.0.1:8000/health`
- API docs: `http://127.0.0.1:8000/docs`
- Tests: `python -m pytest -q`

## ☁️ Deployment

1. **TiDB Cloud:** run `backend/sql/schema.sql` in the SQL Editor.
2. **Render:** set `DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`, `GEMINI_TIMEOUT_SECONDS=0`, `PUBLIC_APP_BASE_URL`, `CORS_ORIGINS` and `APP_ENV=production`.
3. **Vercel:** set Root Directory to `frontend` and Output Directory to `.` (`cleanUrls: true` is set in `frontend/vercel.json`).
