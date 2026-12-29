/* BriefReady Full-Page Translator + Complete Oasis & SoloByte Parity Suite
 * - Full-page cached parallel translator (MyMemory free API, zero key, 18 languages, 0ms repeat loads)
 * - Instant Interactive Inline MCQ Answering (+pts & activities unblocked, live brief/score/graph update!)
 * - Included-or-Not + Who Decides Scope Matrix (Oasis)
 * - Structured Markdown Editor + Live Document Preview + Dual Client/Internal Copy (SoloByte + Oasis)
 * - Record a Proposed Change vs Confirmed Commitment Form (SoloByte)
 * - RAF-coalesced rendering + zero innerHTML + strict CSP compliance
 */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly') node[k] = Boolean(v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false || c === true) continue;
      node.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return node;
  };
  const studio = () => window.BriefReadyStudio;
  const activeProj = () => studio()?.getActiveProject?.() || null;

  // -------------------------------------------------------------------------
  // 1. Fast Cached Full-Page DOM Translator (skips user quotes/inputs/pre/code!)
  // -------------------------------------------------------------------------
  const LANG_TO_ISO = {
    en: 'en', or: 'or', odlish: 'or', hi: 'hi', hinglish: 'hi',
    bn: 'bn', as: 'as', te: 'te', ta: 'ta', mr: 'mr', gu: 'gu',
    kn: 'kn', ml: 'ml', pa: 'pa', ur: 'ur', es: 'es', fr: 'fr', de: 'de'
  };
  const LANG_TO_NAME = {
    en: 'English', or: 'Odia', odlish: 'Odlish (Odia + English)', hi: 'Hindi', hinglish: 'Hinglish (Hindi + English)',
    bn: 'Bengali', as: 'Assamese', te: 'Telugu', ta: 'Tamil', mr: 'Marathi', gu: 'Gujarati',
    kn: 'Kannada', ml: 'Malayalam', pa: 'Punjabi', ur: 'Urdu', es: 'Spanish', fr: 'French', de: 'German'
  };
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'INPUT', 'SELECT', 'OPTION']);
  const SKIP_IDS = new Set([
    'source-input', 'reply-input', 'outgoing-draft-inp', 'cr-input', 'ui-lang-select',
    'br-loader-timer', 'intake-char-counter', 'hud-verified', 'hud-hazards', 'hud-desks',
    'live-call-transcript', 'round3-chat-message', 'br-i18n-badge'
  ]);
  // Never send user/project content containers to third-party GET translation APIs (prevents PII leakage!).
  const PRIVATE_USER_IDS = new Set([
    'audit-source-hl', 'audit-list', 'audit-chat-bubbles', 'brief-fields',
    'project-tabs', 'copilot-history', 'sources-thread-panel', 'wireframe-pin-panel',
    'questions-pre', 'desk3-alerts-box', 'auth-saved-projects-box'
  ]);

  function isPrivateNode(node) {
    let cur = node.nodeType === 1 ? node : node.parentElement;
    while (cur && cur !== document.body) {
      if (PRIVATE_USER_IDS.has(cur.id)) return true;
      cur = cur.parentElement;
    }
    return false;
  }
  const origTextMap = new WeakMap();
  const origPlaceholderMap = new WeakMap();
  const origOptionMap = new WeakMap();
  const origTitleMap = new WeakMap();
  const appliedTextMap = new WeakMap();
  const CACHE_KEY = 'br_i18n_cache_v3';
  let txCache = {};
  try { txCache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch { txCache = {}; }
  let activeUiLang = localStorage.getItem('briefready_ui_lang') || 'en';
  let txRunId = 0;
  let txApplying = false;
  let mutDebounce = null;

  function saveCache() {
    try {
      const serialized = JSON.stringify(txCache);
      if (serialized.length < 400000) localStorage.setItem(CACHE_KEY, serialized);
    } catch { /* ignore quota */ }
  }

  function showTxBadge(msg) {
    let badge = $('br-i18n-badge');
    if (!msg) { badge?.remove(); return; }
    if (!badge) {
      badge = el('div', { id: 'br-i18n-badge', className: 'br-i18n-badge', 'aria-live': 'polite' });
      document.body.appendChild(badge);
    }
    badge.textContent = msg;
  }

  function shouldSkipEl(node) {
    let cur = node.nodeType === 1 ? node : node.parentElement;
    while (cur && cur !== document.body) {
      if (SKIP_TAGS.has(cur.tagName) || SKIP_IDS.has(cur.id)) return true;
      if (cur.getAttribute?.('data-no-translate') === '1') return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function collectTranslatableNodes() {
    const textNodes = [];
    const placeholderEls = [];
    const optionEls = [];
    const titleEls = [];
    const roots = [
      $('top-hud'), $('hero-stage'), $('desk-drawer'), $('br-tour-card'),
      $('br-live-loader'), $('approval-portal-root'), $('desk-tooltip'), $('br-footer'),
      ...document.querySelectorAll('.modal-overlay')
    ].filter(Boolean);
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        if (shouldSkipEl(n)) continue;
        // Detect if a framework re-render replaced text under an existing node.
        const curVal = n.nodeValue || '';
        const prevApplied = appliedTextMap.get(n);
        if (!origTextMap.has(n) || (prevApplied !== undefined && curVal !== prevApplied)) {
          origTextMap.set(n, curVal);
        }
        const orig = origTextMap.get(n);
        const trimmed = (orig || '').trim();
        if (!trimmed || trimmed.length < 2 || trimmed.length > 1000) continue;
        if (/^[\d\s.,:%/+\-→←✕✓!•|·()[\]#$₹€£@]+$/.test(trimmed)) continue;
        textNodes.push(n);
      }
      root.querySelectorAll('input[placeholder], textarea[placeholder]').forEach((inp) => {
        if (inp.id === 'ui-lang-select') return;
        const orig = origPlaceholderMap.has(inp) ? origPlaceholderMap.get(inp) : inp.getAttribute('placeholder');
        if (!orig || orig.length < 2) return;
        if (!origPlaceholderMap.has(inp)) origPlaceholderMap.set(inp, orig);
        placeholderEls.push(inp);
      });
      root.querySelectorAll('select').forEach((sel) => {
        if (sel.id === 'ui-lang-select' || sel.id === 'round3-builder-language' || sel.id === 'round3-client-language') return;
        sel.querySelectorAll('option').forEach((opt) => {
          const orig = origOptionMap.has(opt) ? origOptionMap.get(opt) : (opt.textContent || '');
          const t = orig.trim();
          if (!t || t.length < 2) return;
          if (!origOptionMap.has(opt)) origOptionMap.set(opt, orig);
          optionEls.push(opt);
        });
      });
      root.querySelectorAll('[title]').forEach((elTitle) => {
        if (elTitle.id === 'ui-lang-select') return;
        const orig = origTitleMap.has(elTitle) ? origTitleMap.get(elTitle) : elTitle.getAttribute('title');
        if (!orig || orig.length < 2) return;
        if (!origTitleMap.has(elTitle)) origTitleMap.set(elTitle, orig);
        titleEls.push(elTitle);
      });
    }
    return { textNodes, placeholderEls, optionEls, titleEls };
  }

  function restoreEnglish() {
    txApplying = true;
    try {
      const { textNodes, placeholderEls, optionEls, titleEls } = collectTranslatableNodes();
      for (const n of textNodes) {
        if (origTextMap.has(n)) {
          const orig = origTextMap.get(n);
          n.nodeValue = orig;
          appliedTextMap.set(n, orig);
        }
      }
      for (const inp of placeholderEls) {
        if (origPlaceholderMap.has(inp)) inp.setAttribute('placeholder', origPlaceholderMap.get(inp));
      }
      for (const opt of optionEls) {
        if (origOptionMap.has(opt)) opt.textContent = origOptionMap.get(opt);
      }
      for (const tEl of titleEls) {
        if (origTitleMap.has(tEl)) tEl.setAttribute('title', origTitleMap.get(tEl));
      }
    } finally {
      txApplying = false;
    }
    showTxBadge('');
  }

  async function fetchGtxBatchChromeOnly(items, iso) {
    if (!items.length) return {};
    const out = {};
    const chunks = [];
    let cur = [];
    let len = 0;
    for (const s of items) {
      if (s.length > 480) continue;
      if (cur.length && (len + s.length + 1 > 1600 || cur.length >= 20)) {
        chunks.push(cur);
        cur = [];
        len = 0;
      }
      cur.push(s);
      len += s.length + 1;
    }
    if (cur.length) chunks.push(cur);

    await Promise.all(chunks.map(async (ch) => {
      const joined = ch.map((s) => s.replace(/\r?\n/g, ' ⏎ ')).join('\n');
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 7000) : null;
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(iso)}&dt=t&q=${encodeURIComponent(joined)}`;
        const resp = await fetch(url, { signal: ctrl?.signal });
        if (resp.ok) {
          const data = await resp.json();
          const merged = (Array.isArray(data?.[0]) ? data[0] : []).map((seg) => seg?.[0] || '').join('');
          const lines = merged.split('\n');
          if (lines.length === ch.length) {
            ch.forEach((origS, i) => {
              const cleaned = (lines[i] || '').replace(/\s*⏎\s*/g, '\n').trim();
              if (cleaned) out[origS] = cleaned;
            });
            return;
          }
        }
      } catch { /* fall through to MyMemory */ }
      finally { if (timer) clearTimeout(timer); }
      await Promise.all(ch.slice(0, 12).map(async (s) => {
        const tx = await fetchTranslation(s, iso);
        if (tx && tx !== s) out[s] = tx;
      }));
    }));
    return out;
  }

  function paintTranslatedNodes(iso, textNodes, placeholderEls, optionEls, titleEls) {
    txApplying = true;
    try {
      for (const n of textNodes) {
        const origRaw = origTextMap.get(n);
        const orig = origRaw?.trim();
        const tx = orig && (txCache[`${activeUiLang}::${orig}`] || txCache[`${iso}::${orig}`]);
        if (tx) {
          const lead = origRaw.match(/^\s*/)[0];
          const trail = origRaw.match(/\s*$/)[0];
          const next = `${lead}${tx}${trail}`;
          if (n.nodeValue !== next) n.nodeValue = next;
          appliedTextMap.set(n, next);
        }
      }
      for (const inp of placeholderEls) {
        const orig = origPlaceholderMap.get(inp)?.trim();
        const tx = orig && (txCache[`${activeUiLang}::${orig}`] || txCache[`${iso}::${orig}`]);
        if (tx && inp.getAttribute('placeholder') !== tx) inp.setAttribute('placeholder', tx);
      }
      for (const opt of optionEls) {
        const orig = origOptionMap.get(opt)?.trim();
        const tx = orig && (txCache[`${activeUiLang}::${orig}`] || txCache[`${iso}::${orig}`]);
        if (tx && opt.textContent !== tx) opt.textContent = tx;
      }
      for (const tEl of titleEls) {
        const orig = origTitleMap.get(tEl)?.trim();
        const tx = orig && (txCache[`${activeUiLang}::${orig}`] || txCache[`${iso}::${orig}`]);
        if (tx && tEl.getAttribute('title') !== tx) tEl.setAttribute('title', tx);
      }
    } finally {
      txApplying = false;
    }
  }

  async function applyFullPageTranslation(langCode, silent = false) {
    activeUiLang = langCode || 'en';
    try { localStorage.setItem('briefready_ui_lang', activeUiLang); } catch { /* ignore */ }
    const myRun = ++txRunId;
    if (activeUiLang === 'en') {
      restoreEnglish();
      return;
    }
    const iso = LANG_TO_ISO[activeUiLang] || 'en';
    if (iso === 'en') return;

    const startedAt = performance.now();
    const { textNodes, placeholderEls, optionEls, titleEls } = collectTranslatableNodes();
    const missingSet = new Set();
    const collectMissing = (orig) => {
      const k = (orig || '').trim();
      if (!k || k.length < 2) return;
      if (!txCache[`${activeUiLang}::${k}`] && !txCache[`${iso}::${k}`]) missingSet.add(k);
    };
    textNodes.forEach((n) => collectMissing(origTextMap.get(n)));
    placeholderEls.forEach((inp) => collectMissing(origPlaceholderMap.get(inp)));
    optionEls.forEach((opt) => collectMissing(origOptionMap.get(opt)));
    titleEls.forEach((tEl) => collectMissing(origTitleMap.get(tEl)));

    // Paint cached strings immediately (0ms!)
    paintTranslatedNodes(iso, textNodes, placeholderEls, optionEls, titleEls);

    const toFetch = Array.from(missingSet);
    if (!toFetch.length) {
      showTxBadge('');
      return;
    }
    const targetName = LANG_TO_NAME[activeUiLang] || activeUiLang;
    if (!silent) showTxBadge(`🌐 Translating ${toFetch.length} strings (${targetName})...`);

    const cfg = studio()?.getApiConfig?.();
    const stillMissing = [];
    // Fast path: backend batch proxy powered strictly by dedicated translation APIs (GTX -> Lingva -> MyMemory).
    // Never calls Gemini/LLMs. PII is masked locally before leaving the server!
    if (cfg?.online) {
      for (let i = 0; i < toFetch.length && myRun === txRunId; i += 350) {
        const chunk = toFetch.slice(i, i + 350);
        try {
          const resp = await studio().apiFetch('/api/v1/translate/batch', {
            method: 'POST',
            timeoutMs: 15000,
            body: { strings: chunk, target_language: targetName, target_iso: iso, source_iso: 'auto', mode: 'fast' }
          });
          if (resp && !resp.fallback_used && Array.isArray(resp.translations) && resp.translations.length === chunk.length) {
            chunk.forEach((s, idx) => {
              const tx = String(resp.translations[idx] || '').trim();
              if (tx) {
                txCache[`${activeUiLang}::${s}`] = tx;
                if (activeUiLang !== 'odlish' && activeUiLang !== 'hinglish') txCache[`${iso}::${s}`] = tx;
              }
            });
          } else {
            stillMissing.push(...chunk);
          }
        } catch {
          stillMissing.push(...chunk);
        }
      }
    } else {
      stillMissing.push(...toFetch);
    }

    // Direct free keyless browser fallback — ONLY for non-private UI chrome (never leaks client PII!).
    const chromeOnly = stillMissing.filter((s) => {
      const matched = textNodes.find((n) => origTextMap.get(n)?.trim() === s);
      if (matched) return !isPrivateNode(matched);
      return true;
    });
    if (chromeOnly.length && myRun === txRunId) {
      const batchMap = await fetchGtxBatchChromeOnly(chromeOnly, iso);
      Object.entries(batchMap).forEach(([origS, tx]) => {
        txCache[`${activeUiLang}::${origS}`] = tx;
        txCache[`${iso}::${origS}`] = tx;
      });
    }
    if (myRun !== txRunId) return;
    saveCache();
    paintTranslatedNodes(iso, textNodes, placeholderEls, optionEls, titleEls);
    const secs = ((performance.now() - startedAt) / 1000).toFixed(1);
    if (!silent) {
      showTxBadge(`✓ ${targetName} (${secs}s)`);
      setTimeout(() => { if (myRun === txRunId) showTxBadge(''); }, 1800);
    } else {
      showTxBadge('');
    }
  }

  // -------------------------------------------------------------------------
  // 2. Per-Project State for Interactive MCQs, Scope Matrix & MD Editor
  // -------------------------------------------------------------------------
  const extraState = new Map();
  function getES(id) {
    if (!extraState.has(id)) {
      extraState.set(id, {
        showAllMcqs: false,
        answeredMap: {},      // {itemId: chosenOptionText}
        selectedDraft: {},    // {itemId: stagedOptionBeforeBatchApply}
        prevSnapshots: {},    // {itemId: {status, quote, note, sourceType, briefVal}}
        aiMcqs: {},           // {itemId: {question, options[], why}}
        aiMcqEngine: '',
        aiMcqSig: '',
        aiMcqLoading: false,
        includedMatrix: {
          'Maintenance (30-day warranty)': 'tbd',
          'Revision Cap (2 consolidated rounds)': 'in',
          'Source Code / Assets Handover': 'tbd',
          'App Store / Domain Publishing': 'out',
          'Hosting & SSL Setup': 'tbd',
          'Analytics & Basic SEO': 'tbd'
        },
        whoDecides: {
          'Visual Style & Brand': 'Client decides',
          'Core Feature Scope': 'Decide together',
          'Target Launch Date': 'Decide together',
          'Technical Architecture': 'Builder decides'
        },
        mdMode: 'edit',
        customMd: null,
        proposedLog: []
      });
    }
    return extraState.get(id);
  }

  // -------------------------------------------------------------------------
  // 3. Interactive Inline MCQ Q&A (Select → Instant Apply OR Batch Re-Analyze!)
  // -------------------------------------------------------------------------
  const CAT_TO_BRIEF = {
    DELIVERABLE: 'summary', PAGES_SCOPE: 'pages', FEATURES: 'features',
    BUDGET: 'budget', CONTENT_OWNER: 'contentOwner', DEADLINE: 'deadline',
    DEFINITION_OF_DONE: 'definitionOfDone'
  };

  const isClientMode = () => document.body.dataset.brRole === 'client';

  function currentOutputLangName() {
    const sel = $('ui-lang-select');
    const txt = sel?.options?.[sel.selectedIndex]?.text || 'English';
    return txt.replace(/^[^\w(]+/, '').split('(')[0].trim() || 'English';
  }

  function buildOpenMcqSig(proj, openItems) {
    const role = isClientMode() ? 'client' : 'builder';
    const lang = $('ui-lang-select')?.value || 'en';
    const ids = openItems.slice(0, 10).map((i) => `${i.id}:${i.status}`).join(',');
    return `${role}::${lang}::${(proj?.sourceText || '').length}::${ids}`;
  }

  async function generateAiMcqs(proj, { manual = false } = {}) {
    if (!proj) return;
    const cfg = studio()?.getApiConfig?.();
    if (!cfg?.online || cfg.engineMode === 'local') {
      if (manual) studio()?.toast('SWITCH TO GEMINI AI + CONNECT BACKEND FOR AI MCQS');
      return;
    }
    const openItems = (proj.items || []).filter((i) => i.status !== 'confirmed');
    if (!openItems.length) return;

    const es = getES(proj.id);
    const sig = buildOpenMcqSig(proj, openItems);
    if (!manual && (es.aiMcqLoading || es.aiMcqSig === sig)) return;

    es.aiMcqLoading = true;
    es.aiMcqSig = sig;
    renderInteractiveMcqs();

    const ac = manual && typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (manual) {
      window.BriefReadyLoader?.show({
        title: 'Generating Tailored AI MCQs...',
        stage: `Crafting project-specific A/B/C questions in ${currentOutputLangName()}...`,
        hint: 'No artificial timeout — waiting for Gemini',
        cancelFn: ac ? () => ac.abort() : null
      });
    }
    try {
      const resp = await studio().apiFetch('/api/v1/intelligence/mcqs', {
        method: 'POST',
        timeoutMs: 0,
        signal: ac?.signal,
        body: {
          source_text: (proj.sourceText || '').slice(0, 20000),
          findings: openItems.slice(0, 10).map((i) => ({
            id: i.id,
            category: i.cat || 'OTHER',
            label: i.label || 'Requirement',
            status: i.status || 'missing',
            quote: i.quote || '',
            note: i.note || ''
          })),
          role: isClientMode() ? 'client' : 'builder',
          language: currentOutputLangName(),
          mask_pii: window.__BR_MASK_PII !== false
        }
      });
      if (resp && !resp.fallback_used && Array.isArray(resp.mcqs) && resp.mcqs.length) {
        const map = {};
        for (const m of resp.mcqs) {
          if (m?.item_id && Array.isArray(m.options) && m.options.length >= 2) map[m.item_id] = m;
        }
        es.aiMcqs = map;
        es.aiMcqEngine = resp.engine || 'gemini';
        if (manual) studio()?.toast(`TAILORED ${resp.mcqs.length} MCQ(S) WITH ${(resp.model || 'GEMINI').toUpperCase()}`, true);
      } else if (manual) {
        studio()?.toast(`USING SMART LOCAL MCQS (${resp?.reason || 'fallback'})`);
      }
    } catch (err) {
      if (manual) studio()?.toast(`AI MCQ NOTICE: ${err.message} — KEEPING LOCAL MCQS`);
    } finally {
      es.aiMcqLoading = false;
      if (manual) window.BriefReadyLoader?.hide();
      renderInteractiveMcqs();
    }
  }

  function buildMcqQuestionLabel(it, es = null) {
    if (es?.aiMcqs?.[it.id]?.question) return es.aiMcqs[it.id].question;
    if (!isClientMode()) return it.label;
    if (it.cat === 'DELIVERABLE') return 'What do you want the team to build for you?';
    if (it.cat === 'PAGES_SCOPE') return 'Which pages or sections do you need?';
    if (it.cat === 'FEATURES') return 'Which features must work on launch day?';
    if (it.cat === 'CONDITIONAL_SCOPE') return `Should "${it.quote || it.label}" be included at launch or saved for later?`;
    if (it.cat === 'DEADLINE') return 'When would you ideally like to launch?';
    if (it.cat === 'CONTENT_OWNER') return 'Who will provide the text, logo, and photos?';
    if (it.cat === 'BUDGET') return 'What budget range are you comfortable with?';
    if (it.cat === 'DEFINITION_OF_DONE') return 'How will you know the project is complete and ready?';
    if (it.cat === 'VAGUE_WORD') return `When you wrote "${it.quote || it.label}", which style or meaning fits best?`;
    return `Can you clarify: ${it.label}?`;
  }

  function buildMcqOptions(it, es = null) {
    if (es?.aiMcqs?.[it.id]?.options?.length >= 2) return es.aiMcqs[it.id].options;
    if (isClientMode()) {
      if (it.cat === 'DELIVERABLE') return ['A simple website for my business', 'A web app / portal with user accounts', 'An online store where people can buy'];
      if (it.cat === 'PAGES_SCOPE') return ['Just 1–3 pages (Home, About, Contact)', '5–7 standard pages (incl. Services/FAQ)', '8+ pages or a blog/catalog'];
      if (it.cat === 'FEATURES') return ['Just a contact / inquiry form', 'Login, profiles, or a dashboard', 'Online payments, booking, or Excel sync'];
      if (it.cat === 'CONDITIONAL_SCOPE') return ['Please include it in launch (Phase 1)', 'Save it for a later update (Phase 2)', 'Skip this — not needed right now'];
      if (it.cat === 'DEADLINE') return ['In 2–3 weeks (smaller starter version)', 'In 4–6 weeks (full version)', 'I have a fixed launch date (type below)'];
      if (it.cat === 'CONTENT_OWNER') return ['I will send all text, logo & photos', 'Please have the team write it for me', 'We will split it — I share notes, team polishes'];
      if (it.cat === 'BUDGET') return ['Starter budget (₹25k / $300–$600)', 'Standard budget (₹60k–₹1.5L / $750–$2k)', 'I have a fixed limit (type below)'];
      if (it.cat === 'VAGUE_WORD') return ['Clean, bright & minimal look', 'Bold, modern & dark look', 'I will share 2–3 websites I like'];
      if (it.cat === 'DEFINITION_OF_DONE') return ['Live on my domain & works on phone/laptop', 'After I test it and approve 2 rounds of edits', 'Hand over final files + a short guide'];
      return ['Yes, I need this at launch', 'Nice to have later (Phase 2)', 'No, skip this for now'];
    }
    if (it.cPic && it.dPic) {
      return [it.cPic, it.dPic, 'Defer to Phase 2 / Decide on kickoff call'];
    }
    if (it.cat === 'DELIVERABLE') return ['Responsive marketing website', 'Custom web app / portal with login', 'E-commerce store with checkout'];
    if (it.cat === 'PAGES_SCOPE') return ['1–3 core pages (lean landing site)', '5–7 standard pages (Home, About, Services, Contact, FAQ)', '8+ pages including CMS/blog'];
    if (it.cat === 'FEATURES') return ['Inquiry/contact form only (no login)', 'Auth/login + user dashboard', 'Payments, booking, or third-party sync'];
    if (it.cat === 'CONDITIONAL_SCOPE') return ['Include in Phase 1 (adjust quote & date)', 'Explicitly defer to Phase 2 backlog', 'Exclude from this project'];
    if (it.cat === 'DEADLINE') return ['Within 2–3 weeks (lean MVP)', 'Within 4–6 weeks (full scope)', 'Fixed date: 2027-06-15'];
    if (it.cat === 'CONTENT_OWNER') return ['Client supplies all copy & assets', 'Builder writes copy (add-on)', 'Split: client drafts, builder polishes'];
    if (it.cat === 'BUDGET') return ['Lean MVP tier (₹25k / $300–$600)', 'Standard production tier (₹60k–₹1.5L / $750–$2k)', 'Custom fixed cap (type below)'];
    if (it.cat === 'VAGUE_WORD') return ['Minimal light editorial theme', 'Bold modern dark studio', 'Will share 2–3 reference links'];
    if (it.cat === 'DEFINITION_OF_DONE') return ['Live deploy + mobile/desktop QA', 'Staging UAT + 2 revision rounds', 'Handover source files + guide'];
    return ['Include standard version in Phase 1', 'Defer to Phase 2 backlog', 'Exclude from this project'];
  }

  function calcLocalScore(proj) {
    const items = proj?.items || [];
    const brief = proj?.brief || {};
    if (!items.length) return 0;
    const scoreOf = (pred, fallback = 30) => {
      const matched = items.filter(pred);
      if (!matched.length) return fallback;
      const pts = matched.reduce((s, it) => s + (it.status === 'confirmed' ? 1 : (it.status === 'unclear' ? 0.45 : 0)), 0);
      return Math.round((pts / matched.length) * 100);
    };
    const isConf = (k) => brief[k]?.confirmed && (brief[k]?.value || '').trim().length > 0;
    const pillars = [
      { weight: 25, score: scoreOf((i) => ['PAGES_SCOPE', 'FEATURES', 'CONDITIONAL_SCOPE', 'VAGUE_WORD'].includes(i.cat), 40) },
      { weight: 20, score: isConf('summary') ? 100 : scoreOf((i) => i.cat === 'DELIVERABLE', 20) },
      { weight: 20, score: isConf('deadline') ? 100 : scoreOf((i) => i.cat === 'DEADLINE', 0) },
      { weight: 15, score: isConf('contentOwner') ? 100 : scoreOf((i) => i.cat === 'CONTENT_OWNER', 0) },
      { weight: 20, score: isConf('definitionOfDone') ? 100 : scoreOf((i) => i.cat === 'DEFINITION_OF_DONE', 0) }
    ];
    return Math.round(pillars.reduce((acc, p) => acc + p.score * p.weight, 0) / 100);
  }

  function syncProjectMetaAfterMcq(proj) {
    const items = proj?.items || [];
    if (!items.length) return;
    const missCount = items.filter((i) => i.status === 'missing').length;
    const newScore = Math.max(0, Math.min(100, calcLocalScore(proj)));
    if (proj.backendMeta && typeof proj.backendMeta === 'object') {
      proj.backendMeta.readiness_score = newScore;
      proj.backendMeta.risk_level = newScore >= 75 && missCount === 0 ? 'low' : (newScore >= 45 ? 'medium' : 'high');
    }
    if (Array.isArray(proj.checklist)) {
      for (const ck of proj.checklist) {
        const matched = items.find((i) => i.status === 'confirmed' && ck.text.toLowerCase().includes(i.label.toLowerCase().split(':')[0].trim()));
        if (matched) { ck.conf = true; ck.done = true; }
      }
    }
    // Keep project diff stats readable
    if (Array.isArray(proj.scoreLog)) proj.scoreLog.push({ v: proj.scoreLog.length + 1, score: newScore });
    else proj.scoreLog = [{ v: 1, score: newScore }];
  }

  function applyInstantAnswer(proj, item, answerText, silent = false) {
    const es = getES(proj.id);
    const beforeScore = calcLocalScore(proj);
    const bKey = CAT_TO_BRIEF[item.cat];
    if (!es.prevSnapshots[item.id]) {
      es.prevSnapshots[item.id] = {
        status: item.status,
        quote: item.quote || '',
        sourceType: item.sourceType || 'gap',
        note: item.note || '',
        briefVal: bKey && proj.brief?.[bKey] ? { ...proj.brief[bKey] } : null
      };
    }
    es.answeredMap[item.id] = answerText;
    delete es.selectedDraft[item.id];
    const prevStatus = item.status;
    item.status = 'confirmed';
    item.quote = answerText;
    item.sourceType = 'reply_quote';
    item.note = `Confirmed via interactive MCQ: "${answerText}"`;
    item.humanReviewed = true;

    if (bKey && proj.brief) {
      proj.brief[bKey] = { value: answerText, confirmed: true, source: 'mcq_answer' };
    }
    proj.diffLog = [`[MCQ Q&A] ${item.label}: ${prevStatus.toUpperCase()} → CONFIRMED ("${answerText}")`, ...(proj.diffLog || []).slice(0, 7)];
    syncProjectMetaAfterMcq(proj);

    const cfg = studio()?.getApiConfig?.();
    if (cfg?.online && proj.backendId && item.backendId) {
      studio().apiFetch(`/api/v1/projects/${proj.backendId}/findings/${item.backendId}`, {
        method: 'PATCH',
        body: { status: 'confirmed', human_reviewed: true, human_notes: `Client answered: ${answerText}` }
      }).catch(() => {});
    }
    if (!silent) {
      const afterScore = calcLocalScore(proj);
      const delta = afterScore - beforeScore;
      studio()?.scheduleSave?.();
      studio()?.renderAll();
      studio()?.toast(`CONFIRMED: ${item.label.toUpperCase()} (${delta >= 0 ? '+' : ''}${delta}% SCORE)`, true);
    }
  }

  function undoInstantAnswer(proj, item) {
    const es = getES(proj.id);
    const snap = es.prevSnapshots[item.id];
    if (!snap) return;
    item.status = snap.status;
    item.quote = snap.quote;
    item.sourceType = snap.sourceType;
    item.note = snap.note;
    item.humanReviewed = false;
    const bKey = CAT_TO_BRIEF[item.cat];
    if (bKey && snap.briefVal && proj.brief) {
      proj.brief[bKey] = snap.briefVal;
    }
    delete es.answeredMap[item.id];
    delete es.prevSnapshots[item.id];
    syncProjectMetaAfterMcq(proj);
    studio()?.scheduleSave?.();
    studio()?.renderAll();
    studio()?.toast(`REVERTED: ${item.label.toUpperCase()}`);
  }

  function applyBatchAndReanalyze(proj) {
    const es = getES(proj.id);
    const entries = Object.entries(es.selectedDraft);
    if (!entries.length) return;
    const beforeScore = calcLocalScore(proj);
    const replyLines = [];
    let appliedCount = 0;

    for (const [itemId, ans] of entries) {
      const item = (proj.items || []).find((i) => i.id === itemId);
      if (!item || !String(ans || '').trim()) continue;
      applyInstantAnswer(proj, item, String(ans).trim(), true);
      replyLines.push(`- ${item.label}: ${String(ans).trim()}`);
      appliedCount++;
    }
    es.selectedDraft = {};

    // Append confirmed MCQ answers as a clean trace entry in sourceText (avoiding false regex conflicts!)
    if (replyLines.length) {
      const block = `\n\n--- MCQ Clarifications Confirmed ---\n${replyLines.join('\n')}`;
      proj.sourceText = `${(proj.sourceText || '').trim()}${block}`.trim().slice(0, 15000);
      const srcInp = $('source-input');
      if (srcInp) srcInp.value = proj.sourceText;
      proj.diffLog = [
        `[Batch MCQ Re-Analysis] Confirmed ${appliedCount} decision(s) — Score: ${beforeScore}% → ${calcLocalScore(proj)}%`,
        ...(proj.diffLog || []).slice(0, 7)
      ];
    }
    syncProjectMetaAfterMcq(proj);
    const afterScore = calcLocalScore(proj);
    const delta = afterScore - beforeScore;
    studio()?.scheduleSave?.();
    studio()?.renderAll();
    studio()?.toast(`APPLIED ${appliedCount} ANSWER(S) & RE-ANALYZED (+${Math.max(0, delta)}% SCORE)`, true);
  }

  function renderMcqCallouts(proj, openCount) {
    const ids = ['desk2-mcq-callout', 'desk4-mcq-callout'];
    for (const cid of ids) {
      const box = $(cid);
      if (!box) continue;
      if (!proj || openCount === 0) {
        box.classList.add('is-hidden');
        continue;
      }
      box.classList.remove('is-hidden');
      const clientMode = isClientMode();
      box.replaceChildren(
        el('div', { style: { minWidth: '0', flex: '1 1 240px' } },
          el('div', { className: 'mono-label accent-text' },
            clientMode
              ? `⚡ ${openCount} DETAIL${openCount === 1 ? '' : 'S'} THE TEAM STILL NEEDS FROM YOU`
              : `⚡ ${openCount} OPEN MCQ QUESTION${openCount === 1 ? '' : 'S'} READY`),
          el('div', { className: 'muted-copy', style: { fontSize: '12.5px' } },
            clientMode
              ? `Answer these quick A/B/C questions so the team can give you an accurate quote right away.`
              : `Pick A/B/C answers to confirm missing decisions and re-analyze the brief instantly (est. +${Math.min(100, openCount * 10)}% clarity boost).`)),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-accent',
          onClick: () => studio()?.openDesk5Mcqs?.()
        }, clientMode ? 'Fill Missing Details →' : 'Answer MCQs & Re-Analyze →')
      );
    }
  }

  function renderInteractiveMcqs() {
    const box = $('interactive-mcq-panel');
    const proj = activeProj();
    if (!box || !proj) return;
    const es = getES(proj.id);
    const allItems = proj.items || [];
    const openItems = allItems.filter((i) => i.status !== 'confirmed');
    renderMcqCallouts(proj, openItems.length);

    if (!allItems.length) {
      box.replaceChildren(
        el('div', { className: 'br-empty-card' },
          el('div', { className: 'mono-label accent-text' }, isClientMode() ? 'YOUR MISSING-INFO CHECKLIST' : 'INTERACTIVE MCQ Q&A'),
          el('strong', { style: { fontSize: '14px' } }, isClientMode() ? 'Paste your project message first' : 'No client message analyzed yet'),
          el('div', { className: 'muted-copy', style: { fontSize: '12.5px', maxWidth: '380px' } },
            isClientMode()
              ? 'Paste what you want built in Intake — we will show you exactly what else the team needs, with simple A/B/C choices to answer.'
              : 'Paste a client message in Intake (or load an optional example) to automatically generate clickable A/B/C questions you can answer and re-analyze here.'),
          el('div', { className: 'btn-group', style: { justifyContent: 'center' } },
            el('button', { type: 'button', className: 'btn btn-sm btn-accent', onClick: () => studio()?.selectDesk(0) }, '← Go to Intake'),
            el('button', { type: 'button', className: 'btn btn-sm btn-violet', onClick: () => $('hero-demo-btn')?.click() }, 'Load Optional Example')))
      );
      return;
    }

    const pending = allItems.filter((i) => i.status !== 'confirmed' || es.answeredMap[i.id]);
    if (!pending.length) {
      box.replaceChildren(
        el('div', { className: 'card-sub row-between' },
          el('span', { className: 'stamp stamp-conf' }, isClientMode() ? '✓ READY FOR THE TEAM' : '✓ ALL FINDINGS CONFIRMED'),
          el('span', { className: 'mono-copy' }, isClientMode() ? 'All key details answered — copy and send to your team!' : 'Zero open MCQ questions left — ready to share & lock!'))
      );
      return;
    }

    const ranked = [...pending].sort((a, b) => {
      const score = (x) => (es.answeredMap[x.id] ? -10 : (x.status === 'missing' ? 30 : 20) + (x.priority === 'P1' ? 15 : 0));
      return score(b) - score(a);
    });
    const visible = es.showAllMcqs ? ranked : ranked.slice(0, 7);
    const stagedCount = Object.keys(es.selectedDraft).filter((id) => String(es.selectedDraft[id] || '').trim()).length;
    const cfg = studio()?.getApiConfig?.();
    const canUseGemini = Boolean(cfg?.online && cfg.engineMode !== 'local');
    const hasAiMcqs = Object.keys(es.aiMcqs || {}).length > 0;
    const curSig = buildOpenMcqSig(proj, openItems);
    const onMcqDesk = Boolean($('sec-4')?.classList.contains('is-active'));
    // Only auto-trigger Gemini MCQs when the user is actually viewing MCQs & Shield (prevents wasted quota & stuck badges).
    if (onMcqDesk && canUseGemini && !es.aiMcqLoading && es.aiMcqSig !== curSig && (proj.sourceText || '').trim().length > 15) {
      setTimeout(() => generateAiMcqs(proj, { manual: false }), 120);
    }

    box.replaceChildren(...[
      el('div', { className: 'row-between' },
        el('div', { className: 'btn-group' },
          el('span', { className: 'mono-label accent-text' },
            isClientMode()
              ? `⚡ YOUR QUICK QUESTIONS (${openItems.length} TO ANSWER — PICK A/B/C)`
              : `⚡ MCQ QUESTIONS (${openItems.length} OPEN · SELECT A/B/C OR TYPE ANSWER)`),
          es.aiMcqLoading
            ? el('span', { className: 'stamp stamp-unc', 'data-no-translate': '1' }, '✨ Gemini tailoring...')
            : (hasAiMcqs ? el('span', { className: 'stamp stamp-conf', 'data-no-translate': '1' }, `✨ ${es.aiMcqEngine.replace('gemini:', '')}`) : null)),
        el('div', { className: 'btn-group' },
          canUseGemini ? el('button', {
            type: 'button',
            className: 'btn btn-sm btn-violet',
            disabled: es.aiMcqLoading,
            onClick: () => generateAiMcqs(proj, { manual: true })
          }, hasAiMcqs ? '↻ Regenerate AI MCQs' : '✨ Generate AI MCQs') : null,
          ranked.length > 7 ? el('button', {
            type: 'button',
            className: 'btn btn-sm btn-subtle',
            onClick: () => { es.showAllMcqs = !es.showAllMcqs; renderInteractiveMcqs(); }
          }, es.showAllMcqs ? 'Show Top 7' : `Show All (${ranked.length})`) : null)),
      stagedCount > 0 ? el('div', { className: 'br-mcq-batch-bar' },
        el('span', { className: 'mono-label', style: { color: 'var(--conf)' } }, `${stagedCount} answer(s) selected — ready to update brief`),
        el('div', { className: 'btn-group' },
          el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => { es.selectedDraft = {}; renderInteractiveMcqs(); } }, 'Clear'),
          el('button', { type: 'button', className: 'btn btn-sm btn-emerald', onClick: () => applyBatchAndReanalyze(proj) }, isClientMode() ? `Save Answers (${stagedCount}) & Check →` : `Apply Selected (${stagedCount}) & Re-Analyze →`))) : null,
      ...visible.map((it, qIdx) => {
        const picked = es.answeredMap[it.id];
        const staged = es.selectedDraft[it.id];
        const pts = it.status === 'missing' ? 12 : 7;
        const opts = buildMcqOptions(it, es);
        const aiWhy = es.aiMcqs?.[it.id]?.why || it.note;
        const customInp = el('input', {
          type: 'text',
          value: (!picked && staged && !opts.includes(staged)) ? staged : '',
          placeholder: isClientMode() ? 'Or type your own answer...' : 'Or type custom client answer...'
        });
        return el('div', { className: `br-mcq-card ${picked ? 'is-answered' : ''}` },
          el('div', { className: 'row-between' },
            el('strong', { style: { fontSize: '13px' } }, `Q${qIdx + 1}. ${buildMcqQuestionLabel(it, es)}`),
            picked
              ? el('div', { className: 'btn-group' },
                el('span', { className: 'stamp stamp-conf' }, '✓ ANSWERED'),
                el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => undoInstantAnswer(proj, it) }, 'Undo'))
              : el('span', { className: 'stamp stamp-accent' }, `+${pts} pts · ${it.priority || 'P2'}`)),
          aiWhy ? el('div', { className: 'muted-copy', style: { fontSize: '11.5px' } }, aiWhy) : null,
          el('div', { className: 'br-mcq-opts' },
            ...opts.map((opt, oi) => {
              const letter = String.fromCharCode(65 + oi);
              const isPicked = picked === opt;
              const isSelected = !picked && staged === opt;
              return el('button', {
                type: 'button',
                className: `br-mcq-opt-btn ${isPicked ? 'is-picked' : (isSelected ? 'is-selected' : '')}`,
                onClick: () => {
                  if (picked) {
                    applyInstantAnswer(proj, it, opt);
                    return;
                  }
                  if (es.selectedDraft[it.id] === opt) delete es.selectedDraft[it.id];
                  else es.selectedDraft[it.id] = opt;
                  renderInteractiveMcqs();
                }
              },
              el('span', { className: 'br-mcq-letter' }, letter),
              el('span', {}, opt));
            })),
          el('div', { className: 'add-row' },
            customInp,
            el('button', {
              type: 'button',
              className: 'btn btn-sm btn-emerald',
              onClick: () => {
                const v = customInp.value.trim() || es.selectedDraft[it.id] || '';
                if (!v) { studio()?.toast('SELECT AN OPTION OR TYPE AN ANSWER FIRST'); return; }
                applyInstantAnswer(proj, it, v);
              }
            }, picked ? 'Update' : (staged ? 'Apply Now ✓' : 'Apply'))));
      })
    ].filter(Boolean));
  }

  // -------------------------------------------------------------------------
  // 4. Included-or-Not & Who Decides Matrix (Oasis Flagship!)
  // -------------------------------------------------------------------------
  function renderIncludedAndWhoDecides() {
    const box = $('desk4-included-matrix');
    const proj = activeProj();
    if (!box || !proj) return;
    const es = getES(proj.id);

    box.replaceChildren(
      el('div', { className: 'mono-label accent-text' }, 'INCLUDED OR NOT · STANDARD SCOPE BOUNDARIES'),
      el('div', { className: 'stack', style: { gap: '5px' } },
        ...Object.entries(es.includedMatrix).map(([label, state]) => el('div', { className: 'br-src-row' },
          el('strong', { style: { fontSize: '12px' } }, label),
          el('div', { className: 'btn-group' },
            ...[['in', 'Included'], ['out', 'Excluded'], ['tbd', 'TBD']].map(([k, txt]) => el('button', {
              type: 'button',
              className: `br-toggle-pill ${state === k ? `is-${k}` : ''}`,
              onClick: () => { es.includedMatrix[label] = k; renderIncludedAndWhoDecides(); renderMdEditor(); }
            }, txt)))))),
      el('div', { className: 'mono-label', style: { marginTop: '6px' } }, 'WHO DECIDES? (OWNERSHIP MATRIX)'),
      el('div', { className: 'stack', style: { gap: '5px' } },
        ...Object.entries(es.whoDecides).map(([topic, owner]) => el('div', { className: 'br-src-row' },
          el('span', { style: { fontWeight: '700', fontSize: '12px' } }, topic),
          el('select', {
            className: 'br-inline-select',
            onChange: (e) => { es.whoDecides[topic] = e.target.value; renderMdEditor(); }
          },
          ...['Client decides', 'Decide together', 'Builder decides'].map((opt) => el('option', { value: opt, selected: owner === opt }, opt))))))
    );
  }

  // -------------------------------------------------------------------------
  // 5. Structured Markdown Brief Editor + Document Preview (SoloByte + Oasis!)
  // -------------------------------------------------------------------------
  function generateFullMarkdown(proj, es) {
    const conf = (proj.items || []).filter((i) => i.status === 'confirmed');
    const open = (proj.items || []).filter((i) => i.status !== 'confirmed');
    const inc = Object.entries(es.includedMatrix).filter(([, v]) => v === 'in').map(([k]) => `- [x] ${k}`);
    const exc = Object.entries(es.includedMatrix).filter(([, v]) => v === 'out').map(([k]) => `- [ ] ${k} (Excluded)`);
    return [
      `# ${proj.name} — Project Brief`,
      '',
      '## Confirmed Scope (Evidence-Backed)',
      ...(conf.length ? conf.map((i) => `- **${i.label}**${i.quote ? ` — "${i.quote}"` : ''}`) : ['- _Pending confirmation_']),
      '',
      '## Included / Excluded Boundaries',
      ...(inc.length ? inc : ['- _None locked yet_']),
      ...exc,
      '',
      '## Pending / Out of Scope Until Confirmed',
      ...(open.length ? open.map((i) => `- [${i.status.toUpperCase()}] ${i.label}`) : ['- None open.']),
      '',
      '## Decision Ownership',
      ...Object.entries(es.whoDecides).map(([k, v]) => `- **${k}:** ${v}`)
    ].join('\n');
  }

  function renderMdEditor() {
    const box = $('desk4-md-editor-panel');
    const proj = activeProj();
    if (!box || !proj) return;
    const es = getES(proj.id);
    const md = es.customMd !== null ? es.customMd : generateFullMarkdown(proj, es);

    const editorEl = es.mdMode === 'edit'
      ? el('textarea', { rows: '7', value: md, onInput: (e) => { es.customMd = e.target.value; } })
      : (window.BriefReadyMD
        ? (() => {
            const d = el('div', { className: 'br-md-preview' });
            window.BriefReadyMD.render(d, md);
            return d;
          })()
        : el('div', { className: 'br-md-preview' }, md));
    if (es.mdMode === 'edit') editorEl.value = md;

    box.replaceChildren(...[
      el('div', { className: 'row-between' },
        el('div', { className: 'btn-group' },
          el('span', { className: 'mono-label accent-text' }, 'MARKDOWN BRIEF EDITOR'),
          el('button', { type: 'button', className: `btn btn-sm ${es.mdMode === 'edit' ? 'btn-accent' : 'btn-subtle'}`, onClick: () => { es.mdMode = 'edit'; renderMdEditor(); } }, 'Edit Markdown'),
          el('button', { type: 'button', className: `btn btn-sm ${es.mdMode === 'preview' ? 'btn-accent' : 'btn-subtle'}`, onClick: () => { es.mdMode = 'preview'; renderMdEditor(); } }, 'Document Preview')),
        el('div', { className: 'btn-group' },
          el('button', { type: 'button', className: 'btn btn-sm btn-sky', onClick: () => studio()?.copyText(md, 'CLIENT BRIEF COPIED') }, 'Copy Client Copy'),
          el('button', { type: 'button', className: 'btn btn-sm btn-amber', onClick: () => studio()?.copyText(`${md}\n\n---\nINTERNAL NOTES:\n${(proj.diffLog || []).join('\n') || 'None'}`, 'INTERNAL FULL NOTES COPIED') }, 'Copy My Copy (Internal)'))),
      editorEl
    ].filter(Boolean));
  }

  // -------------------------------------------------------------------------
  // 6. Record a Proposed Change Form (SoloByte Flagship!)
  // -------------------------------------------------------------------------
  function renderProposedChangeForm() {
    const box = $('proposed-change-panel');
    const proj = activeProj();
    if (!box || !proj) return;
    const es = getES(proj.id);
    const confirmed = (proj.items || []).filter((i) => i.status === 'confirmed');
    const sel = el('select', { 'aria-label': 'Confirmed commitment' },
      ...(confirmed.length ? confirmed.map((c) => el('option', { value: c.label }, c.label)) : [el('option', { value: 'Baseline Scope' }, 'Baseline Scope (none confirmed yet)')]));
    const ta = el('textarea', { rows: '2', placeholder: 'Client proposed wording (e.g., "Actually change deadline to next Friday and add Stripe")...' });

    box.replaceChildren(
      el('div', { className: 'mono-label', style: { color: 'var(--accent)' } }, '⇄ RECORD A PROPOSED CHANGE AGAINST CONFIRMED COMMITMENT'),
      sel,
      ta,
      el('button', {
        type: 'button',
        className: 'btn btn-sm btn-accent',
        style: { alignSelf: 'flex-start' },
        onClick: () => {
          const msg = ta.value.trim();
          if (!msg) return;
          es.proposedLog.unshift({ commitment: sel.value, proposed: msg, at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
          proj.diffLog = [`[Proposed Change] vs "${sel.value}": "${msg}"`, ...(proj.diffLog || []).slice(0, 7)];
          ta.value = '';
          renderProposedChangeForm();
          studio()?.toast('PROPOSED CHANGE LOGGED FOR REVIEW', true);
        }
      }, 'Review Proposed Change →'),
      ...es.proposedLog.slice(0, 4).map((l) => el('div', { className: 'card-sub mono-copy' }, `[${l.at}] Vs "${l.commitment}" → Proposed: "${l.proposed}"`))
    );
  }

  // -------------------------------------------------------------------------
  // 7. RAF-Coalesced Render Scheduler (Fast, Zero Jank!)
  // -------------------------------------------------------------------------
  let rafPending = false;
  function scheduleRenderAll() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      renderInteractiveMcqs();
      renderIncludedAndWhoDecides();
      renderMdEditor();
      renderProposedChangeForm();
      if (activeUiLang !== 'en') applyFullPageTranslation(activeUiLang, true);
    });
  }

  function installDomObserver() {
    if (typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      if (txApplying || activeUiLang === 'en') return;
      if (mutDebounce) clearTimeout(mutDebounce);
      mutDebounce = setTimeout(() => {
        if (activeUiLang !== 'en' && !txApplying) applyFullPageTranslation(activeUiLang, true);
      }, 220);
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  window.__BR_GET_MCQ_FOR_ITEM = (projId, item) => {
    const es = getES(projId);
    return {
      question: buildMcqQuestionLabel(item, es),
      options: buildMcqOptions(item, es)
    };
  };

  window.BriefReadyI18n = Object.freeze({
    apply: (langCode, silent = false) => applyFullPageTranslation(langCode, silent),
    getLang: () => activeUiLang
  });

  window.addEventListener('briefready:ready', () => {
    const sel = $('ui-lang-select');
    sel?.addEventListener('change', (e) => {
      applyFullPageTranslation(e.target.value, false);
    });
    scheduleRenderAll();
    installDomObserver();
    if (activeUiLang !== 'en') setTimeout(() => applyFullPageTranslation(activeUiLang, false), 150);
  });
  window.addEventListener('briefready:rendered', scheduleRenderAll);
})();
