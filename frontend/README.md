# BriefReady — 3D Requirement Clarification Studio

BriefReady is a **100% client-side, zero-build** web application that turns unstructured client emails, WhatsApp messages, and chats into structured, reviewable project briefs—helping freelancers and agencies spot missing decisions, surface hidden scope risks, and track client replies without guessing.

---

## Tech Stack

| Layer | Technology / Details |
| :--- | :--- |
| **Markup** | **HTML5** (`index.html`) with semantic landmarks, ARIA attributes (`role="dialog"`, `aria-modal`, `aria-live`, `role="tablist"`), `<noscript>` fallback, and inline SVG data-URI favicon. |
| **Styling** | **CSS3** (`styles.css`) using CSS Custom Properties (Light & Dark themes), CSS Grid & Flexbox, `backdrop-filter` glassmorphism, `color-mix()`, `clamp()` fluid typography, 3D CSS `rotateY(180deg)` flip cards, custom `::-webkit-scrollbar` pill scrollbars, `@media (prefers-reduced-motion)`, `@media print`, and multi-breakpoint responsive layouts. |
| **Application Logic** | **Vanilla JavaScript (ES2020+)** (`app.js`) wrapped in an IIFE—no frameworks, no bundler, no Node.js runtime required. Uses `Proxy`-backed reactive state, DOM APIs (`el()` helper, zero `innerHTML` templating), `ResizeObserver`, `Blob` downloads, and `navigator.clipboard`. |
| **3D Graphics** | **Three.js** (self-hosted `./three.min.js`) rendering a full-screen interactive 3D IT studio (`WebGLRenderer`, `ACESFilmicToneMapping`, `PCFSoftShadowMap`, `PerspectiveCamera`, `Raycaster` desk picking, procedural `CanvasTexture` monitor/sign sprites, animated data packets along a `CatmullRomCurve3` cable, and a live 3D-to-2D SVG tether line). |
| **Persistence** | **Browser `localStorage`** (opt-in Auto-Save toggle) with schema versioning, validation, migration (`_v1`/`_v2` → `v3`), debounced writes, and `QuotaExceededError` handling. |
| **Security** | Strict **Content Security Policy (CSP)** (`default-src 'self'; script-src 'self'; style-src 'self'; ...`), zero inline `<script>` or `on*` handlers, self-hosted assets, and reversible email/phone PII masking. |

---

## File Structure

```text
Brief ready/
├── index.html      # App shell, CSP meta, 3D canvas, SVG tether, Hero stage, 5 desk sections, & modals
├── styles.css      # Theme variables, HUD/tabs, 3D wing layouts, card borders, flip cards, print & responsive CSS
├── app.js          # Parser, clarity scoring, persistence, safe DOM UI controllers, & Three.js 3D engine
├── three.min.js    # Self-hosted Three.js library (offline & file:// compatible)
└── README.md       # Project technical stack and architecture documentation
```

---

## Application Architecture (`app.js`)

1. **Parser, PII Masking, Dates, Budgets & Reply Loop**
   - `parseBrief()`: Deterministic regex-based extractor categorizing findings into `CATEGORY` enums (`Deliverable`, `Pages & Scope`, `Features`, `Content Owner`, `Timeline / Deadline`, `Budget`, `Definition of Done`) with status `CONFIRMED`, `UNCLEAR`, or `MISSING`.
   - `maskPII()`: Masks email addresses and phone numbers while preserving `rawUnmaskedText` for reversible restoration.
   - `parseDateToken()` & `parseBudget()`: Supports day-first (`dd/mm/yyyy`) date parsing, local-timezone past/near deadline flags, and multi-currency budget parsing.
   - `applyClientReplyToProject()` & `undoLastReply()`: Appends client replies to `project.sourceText`, detects conflicts with already-confirmed facts, flags scope expansion relative to `originalSourceText`, and supports multi-step undo.

2. **Clarity Summary & Exports**
   - `computeClaritySummary()`: Single shared formula calculating confirmed core fields (`0/7`–`7/7`) and readiness bands (`Needs Clarification`, `Partially Scoped`, `Well Scoped`).
   - Export generators for **Email / WhatsApp / Slack** follow-up questions, **Markdown** briefs, **JSON** project state downloads, and **Print / PDF** output.

3. **Persistence & Multi-Project State**
   - `validateAndMigrate()`, `loadAppData()`, `saveAppData()`: Validates project schemas, `openTabIds` (multitasking tabs), `currentProjectId`, and category colors (`PROJECT_CATEGORIES`).

4. **Safe DOM Helpers & Dialogs**
   - `el()`: Safe element builder using `document.createElement` and `textContent` (preventing XSS from pasted client text).
   - `createDialogController()`: Accessible modal management with focus trapping, `Escape` key closing, and focus restoration.

5. **Application Boot & UI Controllers**
   - **Multi-Project Tabs & All Projects Modal**: Color-coded category tabs (`Web App`, `Website`, `E-Commerce`, `Mobile App`, `Branding`, `General`), rename/category editor, and tab close/restore.
   - **Hero & Scroll Navigation**: Centered `#hero-stage` on startup (re-opened anytime by clicking **BriefReady** in the navbar) and debounced `wheel` desk navigation (`Hero ↔ Desk 1–5`) that respects internal card scroll boundaries.

6. **3D Studio Engine (`init3DStudioOffice`)**
   - Builds the 5-station 3D office with animated staff, dual-monitor live status textures, floor cable packet flow, orbit/zoom (`Ctrl + Scroll` / drag), WebGL fallback (`#webgl-fallback`), and automatic pause when hidden or on mobile (`<= 768px`).

---

## 5-Desk Workflow Loop

| Step | Desk | Purpose |
| :--- | :--- | :--- |
| **1** | **Paste Message** | Paste raw client email/chat (or load a sample), optionally mask emails/phones, and click **Analyze Now**. |
| **2** | **Spot Gaps** | Filter `Confirmed`, `Unclear`, and `Missing` items and click any card to highlight its exact quote in the original message. |
| **3** | **Check Risks** | Interactive 3D flip cards comparing what the client wrote vs. what a builder might assume. |
| **4** | **Project Brief** | Edit brief fields, manually confirm/unconfirm decisions, and manage the deliverables checklist. |
| **5** | **Send & Reply** | Copy formatted questions (Email/WhatsApp/Slack), export Markdown/JSON/PDF, or paste a client reply to append to the initial request and loop back to **Desk 2**. |

---

## Responsive Design

- **Desktop & Laptops (`>= 1020px`)**: Full-screen 3D studio with desk-specific floating card wings (`desk-mode-0`–`4`) that keep the active 3D desk visible.
- **Tablets (`769px – 1019px`)**: 3D studio background with single-column stacked cards inside a unified scrollable workspace.
- **Mobile (`<= 768px`)**: Disables 3D rendering and wheel-switching for battery/performance; displays a normal vertical-scrolling single-page flow with compact color-coded project tabs and smooth scroll-to-section actions.

---

## Running Locally

No installation or build step is required. Double-click `index.html` or open it in any modern browser (Chrome, Edge, Firefox, Safari).
