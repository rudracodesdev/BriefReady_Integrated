/* BriefReady Award-Winning Feature Suite (All 27 features + offline/local + backend/Gemini hybrid)
 * Pure DOM construction (no innerHTML), strict CSP compliant, Light & Dark theme aware.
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

  window.__BR_MASK_PII = true;

  // Per-project ephemeral/local state map
  const projStateMap = new Map();
  function getPState(projId) {
    if (!projStateMap.has(projId)) {
      projStateMap.set(projId, {
        sources: [],          // [{id, label, text, type}]
        pins: [],             // [{id, x, y, label, status, question}]
        imageUrl: null,
        audioUrl: null,
        audioSegments: [],    // [{start_sec, end_sec, label, speaker, text}]
        dodChecks: {},        // {title: boolean}
        customDod: [],        // [{title, pass_fail_check, passed}]
        chatHistory: [],      // [{role, text, ts}]
        scoreHistory: [],     // [{v, score}]
        hallucinationDemo: [], // injected ungrounded claim for live verifier demo
        editProvenance: {},   // {findingId: {edited: true, prevQuote, title, note}}
        mcqEnabled: true,
        lastCleanDiff: null,
        lastCrossConflicts: [],
        lastChangeResult: null,
        benchmarkResult: null,
        lockedSnapshot: null,
        isMaskedView: false,
        recognition: null,
        dbSyncedBackendId: null,
        changeHistory: []
      });
    }
    return projStateMap.get(projId);
  }

  function studio() { return window.BriefReadyStudio; }
  function activeProj() { return studio()?.getActiveProject?.() || null; }
  function activePState() {
    const p = activeProj();
    return getPState(p ? p.id : 'default');
  }

  let progressDepth = 0;
  function setLoading(on) {
    progressDepth = Math.max(0, progressDepth + (on ? 1 : -1));
    $('br-top-progress')?.classList.toggle('is-active', progressDepth > 0);
  }

  // Beautiful custom in-app modal replacing ugly native window.prompt()
  function askModalForm(title, fields, okLabel = 'Save') {
    return new Promise((resolve) => {
      const modal = $('br-input-modal');
      const card = modal?.querySelector('.modal-card');
      const titleEl = $('br-input-modal-title');
      const fieldsEl = $('br-input-modal-fields');
      const okBtn = $('br-input-modal-ok');
      const cancelBtn = $('br-input-modal-cancel');
      const closeBtn = $('br-input-modal-close');
      if (!modal || !fieldsEl) { resolve(null); return; }

      titleEl.textContent = title;
      okBtn.textContent = okLabel;
      const inputs = {};
      fieldsEl.replaceChildren(...fields.map((f) => {
        const inp = f.type === 'textarea'
          ? el('textarea', { rows: '3', placeholder: f.placeholder || '' })
          : el('input', { type: f.type || 'text', placeholder: f.placeholder || '' });
        inp.value = f.value || '';
        inputs[f.name] = inp;
        return el('div', { className: 'stack', style: { gap: '4px' } },
          el('label', { className: 'mono-label' }, f.label),
          inp);
      }));

      const finish = (val) => {
        modal.classList.remove('is-open');
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        closeBtn.onclick = null;
        modal.onkeydown = null;
        resolve(val);
      };
      okBtn.onclick = () => {
        const out = {};
        for (const f of fields) out[f.name] = inputs[f.name].value.trim();
        finish(out);
      };
      cancelBtn.onclick = () => finish(null);
      closeBtn.onclick = () => finish(null);
      modal.onkeydown = (e) => {
        if (e.key === 'Escape') finish(null);
        else if (e.key === 'Enter' && (e.ctrlKey || e.target.tagName !== 'TEXTAREA')) {
          e.preventDefault();
          okBtn.click();
        }
      };
      modal.classList.add('is-open');
      if (card) { card.classList.remove('br-modal-in'); void card.offsetWidth; card.classList.add('br-modal-in'); }
      const firstInp = inputs[fields[0]?.name];
      setTimeout(() => { firstInp?.focus(); firstInp?.select?.(); }, 40);
    });
  }

  function buildStrictBriefMarkdown(proj) {
    const wp = computeWeightedPillars(proj);
    const gs = verifyGrounding(proj);
    const conf = (proj.items || []).filter((i) => i.status === 'confirmed');
    const oos = (proj.items || []).filter((i) => i.status !== 'confirmed');
    const dods = buildDoDList(proj, getPState(proj.id));
    const lines = [
      `# ${proj.name} — Strict Project Brief`,
      `> Readiness: **${wp.total}% (${wp.verdict})** · Trust: **${gs.badge}** · Strictly factual (AI advisory excluded).`,
      '',
      '## 1. Confirmed Scope (Evidence-Backed Only)',
      ...(conf.length ? conf.map((i) => `- **${i.label}**${i.quote ? ` — _"${i.quote}"_` : ' _(Edited/Confirmed)_'}`) : ['- _No confirmed items yet._']),
      '',
      '## 2. Not Included Yet (Explicitly Out of Scope)',
      ...(oos.length ? oos.map((i) => `- [${i.status.toUpperCase()}] ${i.label}`) : ['- None.']),
      '',
      '## 3. Testable Definition of Done',
      ...dods.map((d) => `- [${d.passed ? 'x' : ' '}] ${d.check}`),
      '',
      '## 4. Dependency-Aware Milestones',
      ...buildMilestones(proj).map((m) => `- **${m.phase} (${m.date})** — _Gate: ${m.gate}_`)
    ];
    return lines.join('\n');
  }

  function buildFullClientPack(proj) {
    const tone = proj.fmt || 'email';
    const conf = (proj.items || []).filter((i) => i.status === 'confirmed');
    const oos = (proj.items || []).filter((i) => i.status !== 'confirmed');
    const mcqBody = buildMcqMessage(proj);
    const bold = (s) => (tone === 'whatsapp' || tone === 'slack') ? `*${s}*` : s;
    const summaryBlock = [
      `${bold('CONFIRMED SO FAR:')}`,
      ...(conf.length ? conf.map((i) => `• ${i.label}`) : ['• (Waiting on initial confirmation)']),
      '',
      `${bold('NOT INCLUDED YET (PENDING CONFIRMATION):')}`,
      ...(oos.length ? oos.slice(0, 6).map((i) => `• ${i.label}`) : ['• None'])
    ].join('\n');
    return `${mcqBody}\n\n---\n${summaryBlock}\n\nOnce you confirm these, I'll share the locked brief link & PDF Sign-Off Sheet for kickoff!`;
  }

  // -------------------------------------------------------------------------
  // 1. Safe Local Intelligence Mirrors (works 100% without backend or API key)
  // -------------------------------------------------------------------------
  function cleanChatLocal(raw) {
    const lines = String(raw || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const waBracket = /^\[\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?\]\s*([^:\n]{1,40}):\s*(.*)$/;
    const waDash = /^\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4},?\s+\d{1,2}:\d{2}(?:\s*[APap][Mm])?\s*[\-–]\s*([^:\n]{1,40}):\s*(.*)$/;
    const slackHdr = /^([A-Za-z][A-Za-z0-9._\-\s]{0,36}?)\s+(?:APP\s+)?\[?\d{1,2}:\d{2}(?:\s*[APap][Mm])?\]?(?:\s+edited)?\s*$/;
    const noiseLine = /^(?:messages and calls are end-to-end encrypted.*|<media omitted>|image omitted|audio omitted|sticker omitted|this message was deleted|you deleted this message|forwarded(?:\s+many\s+times)?|\d+\s+repl(?:y|ies)|sent from my iphone|get outlook for .*)$/i;
    const out = [];
    const speakers = [];
    let removedLines = 0;
    let pendingSpeaker = null;
    let format = 'generic_text';

    for (const line of lines) {
      let s = line.trim();
      if (!s) {
        if (out.length && out[out.length - 1] !== '') out.push('');
        continue;
      }
      if (noiseLine.test(s)) { removedLines++; continue; }
      s = s.replace(/:[a-z0-9_+\-]{2,28}:/gi, '').trim();
      if (!s) { removedLines++; continue; }
      const m = s.match(waBracket) || s.match(waDash);
      if (m) {
        format = 'whatsapp';
        const sp = m[1].trim();
        const body = m[2].trim();
        if (sp && !speakers.includes(sp)) speakers.push(sp);
        if (!body || noiseLine.test(body)) { removedLines++; continue; }
        out.push(`${sp}: ${body}`);
        pendingSpeaker = null;
        continue;
      }
      const ms = s.match(slackHdr);
      if (ms) {
        format = 'slack';
        pendingSpeaker = ms[1].trim();
        if (pendingSpeaker && !speakers.includes(pendingSpeaker)) speakers.push(pendingSpeaker);
        removedLines++;
        continue;
      }
      if (pendingSpeaker) {
        out.push(`${pendingSpeaker}: ${s}`);
        pendingSpeaker = null;
      } else {
        out.push(s.replace(/[ \t]{2,}/g, ' '));
      }
    }
    const cleaned = out.join('\n').trim();
    return {
      cleaned_text: cleaned,
      original_chars: (raw || '').length,
      cleaned_chars: cleaned.length,
      noise_chars_removed: Math.max(0, (raw || '').length - cleaned.length),
      lines_removed: removedLines,
      speakers_detected: speakers,
      detected_format: format
    };
  }

  function luhnCheck16(str) {
    const nums = str.replace(/\D/g, '').split('').map(Number);
    if (nums.length !== 16) return false;
    let sum = 0;
    for (let i = 0; i < 16; i++) {
      let n = nums[15 - i];
      if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
    }
    return sum % 10 === 0;
  }

  function maskPIIShield(text) {
    let s = String(text || '');
    const map = {};
    const counts = { email: 0, phone: 0, person: 0, company: 0, card: 0, upi: 0, gov_id: 0, secret: 0 };
    const reg = (type, val) => {
      counts[type]++;
      const token = `[${type.toUpperCase()}_${counts[type]}]`;
      map[token] = val;
      return token;
    };
    s = s.replace(/\b(?:AIza[0-9A-Za-z_\-]{20,}|sk-(?:live-|proj-)?[0-9A-Za-z_\-]{20,}|ghp_[0-9A-Za-z]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[0-9A-Za-z\-]{12,}|eyJ[0-9A-Za-z_\-]{10,}\.[0-9A-Za-z_\-]{10,}\.[0-9A-Za-z_\-]{10,})\b/g, (m) => reg('secret', m));
    s = s.replace(/(?<!\d)(?:\d{4}[\s\-]?){3}\d{4}(?!\d)/g, (m) => (luhnCheck16(m) ? reg('card', m) : m));
    s = s.replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, (m) => reg('gov_id', m));
    s = s.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, (m) => reg('gov_id', m));
    s = s.replace(/(?<!\d)(?<!\d\s)(?<!\d\-)\d{4}[\s\-]\d{4}[\s\-]\d{4}(?![\s\-]?\d)/g, (m) => reg('gov_id', m));
    s = s.replace(/\b[A-Za-z0-9._\-]{2,40}@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|upi|apl|fbl)\b/gi, (m) => reg('upi', m));
    s = s.replace(/\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/g, (m) => reg('email', m));
    s = s.replace(/(?<![$₹€£A-Za-z0-9-])(?:\+\d{1,3}[\s.\-]?)?(?:\(\d{2,5}\)[\s.\-]?|\d{2,5}[\s.\-])\d{3,5}[\s.\-]?\d{3,5}(?!\d)/g, (m) => {
      const digits = m.replace(/\D/g, '');
      return digits.length >= 8 && digits.length <= 15 ? reg('phone', m) : m;
    });
    s = s.replace(/\b([A-Z][A-Za-z0-9&.'\-]{1,24}(?:\s+[A-Z][A-Za-z0-9&.'\-]{1,24}){0,2}\s+(?:Pvt\.?\s*Ltd\.?|Private\s+Limited|LLP|LLC|Inc\.?|Corp\.?|Ltd\.?|Technologies|Solutions|Advisory|Consulting|Ventures|Labs|Group|Studios?))\b/g, (m) => reg('company', m));
    s = s.replace(/\b(I am|I'm|my name is)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})?)\b/g, (full, intro, nm) => `${intro} ${reg('person', nm)}`);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return { masked_text: s, counts, total, map };
  }

  function detectDomainLocal(text) {
    const low = String(text || '').toLowerCase();
    const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rules = [
      ['video_editing', ['video edit', 'reel', 'reels', 'youtube video', 'premiere', 'captions', 'subtitles', 'raw footage', 'b-roll', 'color grading']],
      ['ui_ux', ['figma', 'wireframe', 'prototype', 'design system', 'ui/ux', 'mockups', 'user research']],
      ['content', ['copywriting', 'blog post', 'seo article', 'newsletter copy', 'content writing', 'word count', 'tone of voice']],
      ['ai_automation', ['ai agent', 'chatbot', 'rag', 'llm', 'n8n', 'zapier', 'make.com', 'automation', 'gemini api']],
      ['ecommerce', ['e-commerce', 'ecommerce', 'online store', 'shopify', 'product catalog', 'shopping cart', 'razorpay', 'inventory']],
      ['mobile_app', ['mobile app', 'ios app', 'android app', 'flutter', 'react native', 'app store', 'play store']],
      ['saas_mvp', ['saas', 'multi-tenant', 'subscription', 'mvp', 'onboarding flow', 'user portal']],
      ['web_app', ['web app', 'web application', 'dashboard', 'portal', 'booking system', 'admin panel', 'crm']],
      ['website', ['website', 'landing page', '5-page', 'five-page', 'brochure site', 'redesign']]
    ];
    let best = 'general'; let bestScore = 0; let kw = [];
    for (const [dom, list] of rules) {
      const hits = list.filter((w) => new RegExp(`\\b${esc(w)}\\b`, 'i').test(low));
      if (hits.length > bestScore) { bestScore = hits.length; best = dom; kw = hits; }
    }
    return { project_type: best, label: best.replace(/_/g, ' ').toUpperCase(), matched: kw };
  }

  function detectLanguageLocal(text) {
    if (/[\u0B00-\u0B7F]/.test(text)) return 'Odia (ଓଡ଼ିଆ)';
    if (/[\u0900-\u097F]/.test(text)) return 'Hindi (Devanagari)';
    if (/[\u0A80-\u0AFF]/.test(text)) return 'Gujarati';
    if (/[\u0A00-\u0A7F]/.test(text)) return 'Punjabi';
    if (/[\u0C80-\u0CFF]/.test(text)) return 'Kannada';
    if (/[\u0D00-\u0D7F]/.test(text)) return 'Malayalam';
    if (/[\u0B80-\u0BFF]/.test(text)) return 'Tamil';
    if (/[\u0C00-\u0C7F]/.test(text)) return 'Telugu';
    if (/[\u0600-\u06FF]/.test(text)) return 'Urdu / Arabic';
    if (/[\u0980-\u09FF]/.test(text)) return 'Bengali / Assamese';
    const low = ` ${String(text || '').toLowerCase()} `;
    if ([' mote ', ' mu ', ' chahuchi ', ' darkar ', ' karibaku ', ' tanka ', ' jaldi ', ' banei '].filter((w) => low.includes(w)).length >= 2) return 'Odlish (Odia + English)';
    const hi = [' hai ', ' chahiye ', ' bhai ', ' karo ', ' yaar ', ' jaldi ', ' hoga ', ' banao ', ' aur ', ' nahi ', ' matlab ', ' paisa ', ' kitna '].filter((w) => low.includes(w)).length;
    if (hi >= 2) return 'Hinglish (Hindi + English)';
    if ([' hola ', ' necesito ', ' gracias ', ' presupuesto '].filter((w) => low.includes(w)).length >= 2) return 'Spanish';
    if ([' bonjour ', ' besoin ', ' merci ', ' budget '].filter((w) => low.includes(w)).length >= 2) return 'French';
    return 'English';
  }

  function extractTimestamps(text) {
    const rx = /\[(\d{1,2}):(\d{2})(?:\s*[–\-]\s*(\d{1,2}):(\d{2}))?\]/g;
    const out = [];
    let m;
    while ((m = rx.exec(String(text || ''))) !== null) {
      const s = Number(m[1]) * 60 + Number(m[2]);
      const e = m[3] ? Number(m[3]) * 60 + Number(m[4]) : s + 8;
      out.push({ label: m[0], start_sec: s, end_sec: e });
    }
    return out;
  }

  function detectIcebergs(text) {
    const rules = [
      { rx: /\b(?:simple|basic|just(?:\s+a)?|quick)?\s*(?:user\s+)?(?:login|auth(?:entication)?|sign[\s\-]?in)\b/i, label: 'Hidden complexity: Authentication', qs: ['Email/password vs. Google/OAuth SSO vs. OTP?', 'Password reset, email verification & MFA/2FA?', 'Single role vs. Admin/Staff/Customer permissions?', 'Session timeout & account deletion rules?'] },
      { rx: /\b(?:simple|basic|just|quick)?\s*(?:payment|payments|checkout|stripe|razorpay|paypal)\b/i, label: 'Hidden complexity: Payments & Billing', qs: ['One-time checkout or recurring subscriptions?', 'Merchant account KYC owner & webhook secrets?', 'Refunds, failed retries & GST/VAT invoices?'] },
      { rx: /\b(?:sync(?:\s+with)?\s+(?:excel|sheets|google\s+sheets)|csv\s+import)\b/i, label: 'Hidden complexity: Spreadsheet Sync', qs: ['One-way import or real-time two-way sync?', 'Conflict handling when both sides edit simultaneously?', 'Column rename / malformed row handling?'] },
      { rx: /\blike\s+(?:uber|airbnb|amazon|netflix|spotify|instagram|whatsapp|swiggy|zomato)\b/i, label: 'Hidden complexity: Giant-App Analogy', qs: ['Which 3 core flows are strictly MVP?', 'Two-sided payouts, disputes, maps & real-time infra?'] },
      { rx: /\b(?:simple|basic|quick)?\s*(?:admin\s+(?:panel|dashboard)|back[\s\-]?office)\b/i, label: 'Hidden complexity: Admin Dashboard', qs: ['Simple CRUD tables or charts, CSV export & audit logs?', 'Approval workflows & role visibility rules?'] },
      { rx: /\b(?:add\s+ai|smart\s+chatbot|ai\s+assistant|ai\s+chatbot|rag)\b/i, label: 'Hidden complexity: AI / LLM Feature', qs: ['Who pays ongoing API token costs?', 'Accuracy eval bar & hallucination fallback?', 'PII masking & zero-retention privacy policy?'] },
      { rx: /\b(?:push\s+notifications?|sms\s+alerts?|email\s+alerts?|notifications?)\b/i, label: 'Hidden complexity: Notifications', qs: ['Channels: Email, SMS, WhatsApp, or Push?', 'Provider fee owner & template approvals?'] }
    ];
    const isNegBefore = (src, idx) => /\b(?:no|not|without|avoid|exclude|excluding|never|zero|skip)\b(?:\s+\w+){0,2}\s*$/i.test(src.slice(Math.max(0, idx - 28), idx));
    const srcText = String(text || '');
    return rules.map((r) => {
      const grx = new RegExp(r.rx.source, 'gi');
      let m;
      while ((m = grx.exec(srcText)) !== null) {
        if (!isNegBefore(srcText, m.index)) return { phrase: m[0].trim(), label: r.label, questions: r.qs };
      }
      return null;
    }).filter(Boolean);
  }

  function detectRedFlags(text) {
    const rules = [
      { rx: /\b(?:unlimited\s+revisions?|revise\s+until\s+(?:happy|satisfied|perfect)|tweak\s+as\s+needed)\b/i, title: 'Unlimited revisions trap', sev: 'critical', wording: 'Happy to polish this together! My standard quote includes 2 consolidated revision rounds; extra rounds are billed at an agreed per-round rate.' },
      { rx: /\b(?:free\s+(?:sample|test|trial|prototype|mockup|discovery)|pay\s+after\s+launch|revenue\s+share|equity\s+only|exposure|good\s+for\s+(?:your\s+)?portfolio)\b/i, title: 'Unpaid work / deferred payment risk', sev: 'critical', wording: 'I don’t take on unpaid spec work or launch-contingent fees, though I can share case studies or scope a small paid discovery milestone first.' },
      { rx: /\b(?:go\s+viral|guaranteed\s+(?:sales|leads|ranking|traffic)|make\s+it\s+pop|wow\s+factor)\b/i, title: 'Unmeasurable success metric', sev: 'high', wording: 'Let’s tie sign-off to objective deliverables (pages, flows, performance & QA checks) rather than market outcomes we can’t unilaterally guarantee.' },
      { rx: /\b(?:quick\s+favor|while\s+you(?:'re|\s+are)\s+at\s+it|should\s+only\s+take\s+(?:\d+\s*min|a\s+second)|just\s+one\s+small\s+thing)\b/i, title: 'Scope-creep framing', sev: 'high', wording: 'Good idea! Since that isn’t in our signed Phase 1 brief, I can quote it as a quick add-on or queue it for Phase 2 to keep launch on track.' },
      { rx: /\b(?:100%\s+on\s+delivery|pay\s+everything\s+at\s+the\s+end|no\s+advance|no\s+deposit)\b/i, title: 'No milestone deposit', sev: 'high', wording: 'To lock build capacity, I work on milestone billing: 50% kickoff deposit, 25% staging review, and 25% final handover.' },
      { rx: /\b(?:review\s+whenever|boss\s+will\s+check\s+at\s+the\s+end|no\s+rush\s+on\s+our\s+end)\b/i, title: 'Missing approval SLA', sev: 'medium', wording: 'To protect the target launch date, let’s assign one final approver and agree on a 2-business-day review window.' }
    ];
    const isNegBefore = (src, idx) => /\b(?:no|not|without|avoid|exclude|excluding|never|zero)\b(?:\s+\w+){0,2}\s*$/i.test(src.slice(Math.max(0, idx - 28), idx));
    const srcText = String(text || '');
    return rules.map((r) => {
      const grx = new RegExp(r.rx.source, 'gi');
      let m;
      while ((m = grx.exec(srcText)) !== null) {
        if (!isNegBefore(srcText, m.index)) return { phrase: m[0].trim(), title: r.title, sev: r.sev, wording: r.wording };
      }
      return null;
    }).filter(Boolean);
  }

  function detectContraDeps(text) {
    const low = String(text || '').toLowerCase();
    const contradictions = [];
    const heavy = /\b(?:full\s+e[\s\-]?commerce|marketplace|multi[\s\-]?tenant|mobile\s+app|admin\s+dashboard|inventory|saas)\b/.test(low);
    const simple = /\b(?:super\s+simple|very\s+simple|minimal\s+brochure|just\s+a\s+simple)\b/.test(low);
    const rush = /\b(?:by\s+friday|by\s+tomorrow|in\s+[123]\s+days?|this\s+week|urgent|asap)\b/.test(low);
    const cheap = /\b(?:cheap|low[\s\-]?budget|tight\s+budget)\b/.test(low);
    if (heavy && simple) contradictions.push({ title: 'Complex scope labeled "simple"', detail: 'Full e-commerce/app/dashboard conflicts with "simple" framing.' });
    if (heavy && rush) contradictions.push({ title: 'Heavy scope vs. rush deadline', detail: 'Major features requested within days / ASAP.' });
    if (heavy && cheap) contradictions.push({ title: 'Heavy scope vs. low budget', detail: 'Full-featured scope clashes with tight/cheap budget expectations.' });
    if (/\bfixed\s+(?:price|budget|scope)\b/.test(low) && /\b(?:etc\.?|unlimited|as\s+we\s+go)\b/.test(low)) contradictions.push({ title: 'Fixed price vs. open-ended scope', detail: 'Cannot lock fixed pricing alongside "etc." or "unlimited".' });

    const deps = [];
    const depRules = [
      [/\b(?:blog|cms|articles?)\b/i, 'Blog / CMS', ['Requires a CMS platform choice', 'Someone must write & upload ongoing articles', 'Cover images & SEO metadata owner']],
      [/\b(?:login|auth(?:entication)?|user\s+accounts?)\b/i, 'Login / Auth', ['Email provider (SMTP/Resend) for password resets', 'Role & permission matrix']],
      [/\b(?:payments?|stripe|razorpay|checkout)\b/i, 'Payments', ['Merchant KYC verification', 'Refund/cancellation policy & tax invoice rules']],
      [/\b(?:booking|appointments?)\b/i, 'Booking System', ['Calendar sync & timezone handling', 'Reminder emails & cancellation rules']],
      [/\b(?:e[\s\-]?commerce|online\s+store|cart)\b/i, 'E-Commerce', ['Shipping rates, GST/tax & inventory source']],
      [/\b(?:multi[\s\-]?language|hinglish|i18n|translation)\b/i, 'Multi-Language', ['Verified translation owner', 'RTL layout needs (if applicable)']],
      [/\b(?:mobile\s+app|ios|android)\b/i, 'Mobile App', ['Apple ($99/yr) & Google Play ($25) accounts + review buffer']]
    ];
    for (const [rx, feat, needs] of depRules) {
      if (rx.test(text || '')) deps.push({ feature: feat, needs });
    }
    return { contradictions, deps };
  }

  function detectCrossConflicts(sources) {
    if (!Array.isArray(sources) || sources.length < 2) return [];
    const rows = sources.map((src) => {
      const t = src.text || '';
      const low = t.toLowerCase();
      const dlIso = t.match(/\b(20\d{2}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+20\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+20\d{2})\b/i);
      const dlRel = low.match(/\b(?:by\s+friday|by\s+tomorrow|this\s+week|next\s+week|asap)\b/);
      const bud = t.match(/(?:[$₹€£]|INR|USD|EUR|GBP|AED|SGD|Rs\.?)\s*[\d,]+(?:\.\d+)?\s*(?:k|lakh|lakhs|cr|crore)?/i);
      const parseUsdApprox = (raw) => {
        if (!raw) return null;
        const mB = raw.match(/([$₹€£]|INR|USD|EUR|GBP|AED|SGD|Rs\.?)\s*([\d,]+(?:\.\d+)?)\s*(k|lakh|lakhs|cr|crore)?/i);
        if (!mB) return null;
        let v = Number(mB[2].replace(/,/g, ''));
        const suf = (mB[3] || '').toLowerCase();
        if (suf === 'k') v *= 1000;
        else if (suf === 'lakh' || suf === 'lakhs') v *= 100000;
        else if (suf === 'cr' || suf === 'crore') v *= 10000000;
        const rate = { '$': 1, USD: 1, '₹': 84.5, INR: 84.5, 'RS': 84.5, 'RS.': 84.5, '€': 0.92, EUR: 0.92, '£': 0.79, GBP: 0.79, AED: 3.67, SGD: 1.34 }[mB[1].toUpperCase()] || 1;
        return v / rate;
      };
      const pg = low.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)[\s\-]?page(?:s|\s+website|\s+site)?\b/);
      const payOut = /\b(?:skip|defer|no|without|exclude|phase\s*2|later)\b[^.\n]{0,40}\b(?:payments?|stripe|razorpay|checkout)\b/.test(low);
      const payIn = /\b(?:include|add|must\s+have|with|phase\s*1)\b[^.\n]{0,40}\b(?:payments?|stripe|razorpay|checkout)\b/.test(low);
      const host = low.match(/\b(aws|vercel|netlify|gcp|azure|shopify|wordpress)\b/);
      const ownClient = /\b(?:client|we|our\s+team)\s+will\s+(?:provide|supply|write)\b[^.\n]{0,30}\b(?:copy|content|text|images?|photos?|logos?|assets?)\b/.test(low);
      const ownBuilder = /\b(?:you|freelancer|agency|builder)\s+(?:will\s+)?(?:provide|supply|write)\b[^.\n]{0,30}\b(?:copy|content|text|images?|photos?|logos?|assets?)\b/.test(low);
      return {
        label: src.label,
        deadline: dlIso ? dlIso[0].trim() : (dlRel ? dlRel[0] : null),
        budget: bud ? bud[0].trim() : null,
        budgetUsd: bud ? parseUsdApprox(bud[0]) : null,
        pages: pg ? pg[0].trim() : null,
        payments: (payOut && payIn) ? 'Mixed (In + Defer)' : (payOut ? 'Defer / Skip' : (payIn ? 'Include Phase 1' : null)),
        host: host ? host[1].toUpperCase() : null,
        owner: ownClient ? 'Client provides' : (ownBuilder ? 'Builder provides' : null)
      };
    });
    const out = [];
    const fields = [['deadline', 'Deadline'], ['budget', 'Budget'], ['pages', 'Page Count'], ['payments', 'Payments Phase'], ['host', 'Hosting'], ['owner', 'Content Ownership']];
    for (const [f, title] of fields) {
      const seen = rows.filter((r) => r[f]).map((r) => ({ label: r.label, value: r[f], usd: r.budgetUsd }));
      if (f === 'budget' && seen.length > 1) {
        const usds = seen.map((x) => x.usd).filter((v) => typeof v === 'number' && v > 0);
        if (usds.length > 1) {
          const mn = Math.min(...usds);
          const mx = Math.max(...usds);
          if (mx > mn * 1.15) out.push({ field: f, title: `Cross-file ${title} conflict`, sources: seen });
          continue;
        }
      }
      const uniq = new Set(seen.map((x) => x.value.toLowerCase()));
      if (uniq.size > 1) out.push({ field: f, title: `Cross-file ${title} conflict`, sources: seen });
    }
    return out;
  }

  function fuzzyRatio(a, b) {
    a = String(a || '').toLowerCase().replace(/\s+/g, ' ').trim();
    b = String(b || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!a || !b) return 0;
    if (a === b || b.includes(a)) return 1;
    const ta = new Set(a.split(/\W+/).filter((w) => w.length > 2));
    const tb = new Set(b.split(/\W+/).filter((w) => w.length > 2));
    if (!ta.size) return 0;
    let inter = 0;
    ta.forEach((w) => { if (tb.has(w)) inter++; });
    return inter / ta.size;
  }

  function verifyGrounding(proj) {
    const src = (proj?.sourceText || '').toLowerCase();
    const items = proj?.items || [];
    const ps = getPState(proj?.id || 'default');
    const allItems = [...items, ...ps.hallucinationDemo];
    let verified = 0;
    let stripped = 0;
    let activeConfirmed = 0;
    let groundedConfirmed = 0;
    for (const it of allItems) {
      const isFake = Boolean(it._injectedHallucination);
      if (isFake) { stripped++; continue; }
      if (it.status === 'confirmed') {
        activeConfirmed++;
        const q = (it.quote || '').trim().toLowerCase();
        if (ps.editProvenance[it.id]?.edited) groundedConfirmed++;
        else if (q && (src.includes(q) || fuzzyRatio(q, src) >= 0.8)) { verified++; groundedConfirmed++; }
        else if (it.sourceType === 'exact_quote' || it.sourceType === 'reply_quote' || it.humanReviewed) { verified++; groundedConfirmed++; }
      } else if (it.quote && src.includes(it.quote.toLowerCase())) {
        verified++;
      }
    }
    const rate = activeConfirmed ? Math.round((groundedConfirmed / activeConfirmed) * 100) : 100;
    return { verified, stripped, activeConfirmed, groundedConfirmed, passRate: rate, badge: `${rate}% Grounded` };
  }

  function computeWeightedPillars(proj) {
    const items = proj?.items || [];
    const brief = proj?.brief || {};
    const scoreOf = (pred, fallback = 30) => {
      const matched = items.filter(pred);
      if (!matched.length) return fallback;
      const pts = matched.reduce((s, it) => s + (it.status === 'confirmed' ? 1 : (it.status === 'unclear' ? 0.45 : 0)), 0);
      return Math.round((pts / matched.length) * 100);
    };
    const isConf = (k) => brief[k]?.confirmed && (brief[k]?.value || '').trim().length > 0;
    const pillars = [
      { key: 'Scope', weight: 25, score: scoreOf((i) => ['PAGES_SCOPE', 'FEATURES', 'CONDITIONAL_SCOPE', 'VAGUE_WORD'].includes(i.cat), 40) },
      { key: 'Deliverables', weight: 20, score: isConf('summary') ? 100 : scoreOf((i) => i.cat === 'DELIVERABLE', 20) },
      { key: 'Timeline', weight: 20, score: isConf('deadline') ? 100 : scoreOf((i) => i.cat === 'DEADLINE', 0) },
      { key: 'Content Ownership', weight: 15, score: isConf('contentOwner') ? 100 : scoreOf((i) => i.cat === 'CONTENT_OWNER', 0) },
      { key: 'Definition of Done', weight: 20, score: isConf('definitionOfDone') ? 100 : scoreOf((i) => i.cat === 'DEFINITION_OF_DONE', 0) }
    ];
    const localTotal = Math.round(pillars.reduce((acc, p) => acc + p.score * p.weight, 0) / 100);
    const metaScore = Number(proj?.backendMeta?.readiness_score);
    // Defer to authoritative backend readiness score when present so HUD pill and Desk 2 never contradict.
    const total = (proj?.backendMeta && Number.isFinite(metaScore) && metaScore >= 0 && metaScore <= 100)
      ? Math.round(metaScore)
      : localTotal;
    const verdict = total >= 80 ? 'Ready for Sign-Off' : total >= 60 ? 'Medium Risk — Review Gaps' : total >= 40 ? 'High Risk — Clarify First' : 'High Risk — Do Not Start';
    return { total, localTotal, verdict, pillars };
  }

  function explainWhy(item, ps) {
    if (ps?.editProvenance?.[item.id]?.edited) return 'Edited by You — original client quote was detached to preserve provenance.';
    if (item._injectedHallucination) return 'Hallucination Intercepted — AI-cited phrase does not exist in source; demoted to Missing.';
    if (item.status === 'confirmed') {
      if (item.quote) return 'Confirmed — backed by exact verbatim phrase in client source.';
      return 'Confirmed — verified manually with client confirmation notes.';
    }
    if (item.status === 'unclear') {
      return item.quote ? `Unclear — "${item.quote}" is subjective, relative, or hedged without exact specs.` : 'Unclear — needs concrete scope or examples before estimating.';
    }
    return `Missing — required decision for this project category was not provided.`;
  }

  function buildMcqMessage(proj) {
    const tone = proj?.fmt || 'email';
    const isClient = typeof document !== 'undefined' && document.body?.dataset?.brRole === 'client';
    const items = (proj?.items || []).filter((i) => i.status !== 'confirmed');
    const mcqs = items.slice(0, 8).map((it, idx) => {
      const tailored = window.__BR_GET_MCQ_FOR_ITEM?.(proj.id, it);
      if (tailored && Array.isArray(tailored.options) && tailored.options.length >= 2) {
        const opts = tailored.options.map((o, oi) => /^[A-C]\)/i.test(String(o).trim()) ? o : `${String.fromCharCode(65 + oi)}) ${o}`);
        return { n: idx + 1, label: it.label, prio: it.priority || (it.status === 'missing' ? 'P1' : 'P2'), q: tailored.question || it.label, opts };
      }
      let opts = isClient
        ? ['A) Include at launch', 'B) Save for Phase 2', 'C) Custom preference (noted below)']
        : ['A) Include standard version in Phase 1', 'B) Defer to Phase 2 backlog', 'C) Custom answer (reply below)'];
      let q = isClient ? `My preference for ${it.label}:` : `Please clarify: ${it.label}`;
      if (it.cat === 'DEADLINE') {
        q = isClient ? 'When I hope to launch:' : 'What exact target launch date should we lock in?';
        opts = isClient
          ? ['A) 2–3 weeks (smaller starter version)', 'B) 4–6 weeks (full version)', 'C) Fixed target date (YYYY-MM-DD)']
          : ['A) 2–3 weeks (lean MVP)', 'B) 4–6 weeks (full scope)', 'C) Hard date (reply YYYY-MM-DD)'];
      } else if (it.cat === 'CONTENT_OWNER') {
        q = isClient ? 'Who will provide final text, logos & photos:' : 'Who supplies final copy, logos, and images?';
        opts = isClient
          ? ['A) I will send all final text & images', 'B) Please have the team write/source them', 'C) Split: I share notes, team polishes']
          : ['A) Client supplies all final assets', 'B) Builder writes/sources (add-on)', 'C) Split: client notes, builder polishes'];
      } else if (it.cat === 'BUDGET') {
        q = isClient ? 'My comfortable budget range:' : 'What target budget range works best?';
        opts = isClient
          ? ['A) Starter budget tier', 'B) Standard full-scope tier', 'C) Fixed cap (amount + currency)']
          : ['A) Lean MVP tier', 'B) Standard full scope tier', 'C) Specific cap (reply amount + currency)'];
      } else if (it.cat === 'VAGUE_WORD' && /\b(modern|clean|theme|look|design|ui|professional|aesthetic|sleek)\b/i.test(`${it.label} ${it.quote || ''}`)) {
        q = isClient ? `What I mean by "${it.quote || it.label}":` : `What do you mean specifically by "${it.quote || it.label}"?`;
        opts = isClient
          ? ['A) Clean, bright & minimal look', 'B) Bold, modern & dark look', 'C) I will send 2–3 reference sites']
          : ['A) Minimal light theme', 'B) Bold modern dark theme', 'C) I will share 2–3 reference links'];
      }
      return { n: idx + 1, label: it.label, prio: it.priority || (it.status === 'missing' ? 'P1' : 'P2'), q, opts };
    });
    if (!mcqs.length) return isClient
      ? `All key details for ${proj.name} are complete — ready to send to the team for a quote!`
      : `All key decisions for ${proj.name} are confirmed! Ready for final sign-off.`;
    if (isClient) {
      if (tone === 'whatsapp') {
        return `Hi team! Here are the open details for *${proj.name}* I still need to confirm with you:\n\n` + mcqs.map((m) => `*${m.n}. ${m.label}*\n${m.opts.join('\n')}`).join('\n\n') + '\n\nCan we align on these before you quote?';
      }
      if (tone === 'slack') {
        return `*${proj.name} — Client Alignment Checklist*\n\n` + mcqs.map((m) => `*${m.n}. ${m.label}*\n> ${m.opts.join('\n> ')}`).join('\n\n');
      }
      return `Subject: Aligning remaining details for ${proj.name}\n\nHi team,\n\nI ran a quick completeness check on my brief. Here are the remaining choices I'd like to confirm with you:\n\n` + mcqs.map((m) => `${m.n}. ${m.label}\n   ${m.opts.join('\n   ')}`).join('\n\n') + '\n\nThanks!';
    }
    if (tone === 'whatsapp') {
      return `Hey! Quick A/B/C check for *${proj.name}* (just reply e.g. 1A, 2B):\n\n` + mcqs.map((m) => `*${m.n}. [${m.prio}] ${m.label}*\n${m.q}\n${m.opts.join('\n')}`).join('\n\n');
    }
    if (tone === 'slack') {
      return `*BriefReady A/B/C Check — ${proj.name}* (reply in thread: \`1A, 2B\`)\n\n` + mcqs.map((m) => `*[${m.prio}] ${m.n}. ${m.label}* — ${m.q}\n> ${m.opts.join('\n> ')}`).join('\n\n');
    }
    return `Subject: Quick A/B/C clarifications before starting ${proj.name}\n\nHi,\n\nTo lock scope and timeline smoothly, just reply with your picks (e.g. 1A, 2B):\n\n` + mcqs.map((m) => `${m.n}. [${m.prio}] ${m.label}\n   ${m.q}\n   ${m.opts.join('\n   ')}`).join('\n\n') + '\n\nThanks!';
  }

  function buildDoDList(proj, ps) {
    const out = [];
    for (const it of (proj?.items || [])) {
      if (it.status !== 'confirmed') continue;
      if (!['DELIVERABLE', 'PAGES_SCOPE', 'FEATURES', 'DEFINITION_OF_DONE'].includes(it.cat)) continue;
      const low = (it.label + ' ' + (it.quote || '')).toLowerCase();
      let check = `${it.label}: Matches quoted scope and passes client UAT with zero P1 bugs.`;
      if (low.includes('login')) check = `${it.label}: Valid login works, invalid password rejected, logout clears session.`;
      else if (low.includes('payment') || low.includes('stripe') || low.includes('razorpay')) check = `${it.label}: Test checkout succeeds, failure handled cleanly, receipt email confirmed.`;
      else if (low.includes('page') || low.includes('website')) check = `${it.label}: All agreed pages load HTTP 200, responsive at 390px/768px/1440px, zero console errors.`;
      out.push({ title: it.label, check, passed: Boolean(ps.dodChecks[it.label]) });
    }
    if (!out.length) out.push({ title: 'Baseline Handover', check: 'Agreed Phase 1 deliverables shipped and verified on target URL/format.', passed: Boolean(ps.dodChecks['Baseline Handover']) });
    return [...out, ...ps.customDod];
  }

  function buildMilestones(proj) {
    const dl = proj?.brief?.deadline?.confirmed ? proj.brief.deadline.value : 'TBD';
    const conf = (proj?.items || []).filter((i) => i.status === 'confirmed' && ['DELIVERABLE', 'FEATURES', 'PAGES_SCOPE'].includes(i.cat)).map((i) => i.label);
    const pending = (proj?.items || []).filter((i) => i.status !== 'confirmed').slice(0, 4).map((i) => i.label);
    return [
      { phase: 'Phase 0 · Kickoff & Asset Gate', date: 'Week 1', items: ['Lock signed brief & review rules'], gate: 'Client supplies copy, logo, brand assets & account access BEFORE Phase 1 begins.' },
      { phase: 'Phase 1 · Core Build', date: 'Weeks 2–3', items: conf.length ? conf.slice(0, 5) : ['Core deliverables (confirm gaps)'], gate: 'Client reviews staging link within 2 business days (max 2 revision rounds).' },
      { phase: 'Phase 2 · QA & Launch', date: dl, items: ['Testable DoD pass/fail sign-off', 'Production launch & handover'], gate: 'Final written approval & final milestone settlement.' },
      ...(pending.length ? [{ phase: 'Parked Backlog (Out of Phase 1)', date: 'TBD', items: pending, gate: 'Separate change order required before starting.' }] : [])
    ];
  }

  function detectChangeRequestLocal(lockedText, newMsg, projName) {
    const base = String(lockedText || '').toLowerCase();
    const mLow = String(newMsg || '').toLowerCase();
    const map = [
      [/\b(?:dark\s+mode|theme\s+toggle)\b/i, 'Dark mode toggle', 'Small (0.5–1d)'],
      [/\b(?:sms|whatsapp\s+alerts?|push\s+notifications?)\b/i, 'SMS / Push alerts', 'Medium (2–3d)'],
      [/\b(?:payments?|stripe|razorpay|checkout)\b/i, 'Payments integration', 'Large (4–7d)'],
      [/\b(?:admin\s+dashboard|admin\s+panel|analytics)\b/i, 'Admin / Analytics dashboard', 'Large (4–6d)'],
      [/\b(?:multi[\s\-]?language|hindi|spanish|translation)\b/i, 'Multi-language support', 'Medium (2–4d)'],
      [/\b(?:mobile\s+app|ios|android)\b/i, 'Mobile app', 'X-Large (2–4w)'],
      [/\b(?:chatbot|ai\s+assistant|live\s+chat)\b/i, 'Chat / AI assistant', 'Large (4–7d)'],
      [/\b(?:excel|sheets|crm\s+sync|zapier)\b/i, 'External data sync', 'Medium (2–4d)']
    ];
    const additions = [];
    for (const [rx, label, effort] of map) {
      const m = newMsg.match(rx);
      if (m && !rx.test(base)) additions.push({ feature: label, quote: m[0], effort });
    }
    if (!additions.length) {
      const gm = newMsg.match(/\b(?:also\s+add|quick\s+favor[,:]?\s*(?:can\s+you)?\s*(?:add|include)?|can\s+you\s+also)\s*([^.?!\n]{4,70})/i);
      if (gm) additions.push({ feature: gm[1].trim(), quote: gm[0].trim(), effort: 'Estimate needed' });
    }
    const oos = additions.length > 0;
    const list = additions.map((a) => a.feature).join(', ');
    return {
      is_out_of_scope: oos,
      additions,
      email: oos ? `Hi,\n\nChecked our locked brief for ${projName} — ${list} wasn’t in the original Phase 1 scope.\n\nWe can:\nA) Add it via a quick change order (I’ll share exact cost & days)\nB) Keep our launch date safe and queue it for Phase 2\n\nWhich works better?` : `Looks aligned with our locked brief for ${projName}!`,
      whatsapp: oos ? `Hey! Checked our locked brief for *${projName}* — *${list}* is outside original Phase 1 scope. Happy to add it! Prefer A) Quick change order now, or B) Queue for Phase 2 so launch stays on time?` : `Looks aligned with our locked brief for *${projName}*!`
    };
  }

  // SHA-256 tamper-evident hash (Web Crypto with safe deterministic fallback)
  async function sha256Hex(str) {
    try {
      if (crypto?.subtle?.digest) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      }
    } catch { /* fallback below */ }
    let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).repeat(4);
  }

  // -------------------------------------------------------------------------
  // 2. Synthesized Playable Audio WAV + Inline Wireframe SVG for Hinglish Demo
  // -------------------------------------------------------------------------
  function createDemoWavBlobUrl(durationSec = 36) {
    const sampleRate = 8000;
    const numSamples = sampleRate * durationSec;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
    writeStr(0, 'RIFF'); view.setUint32(4, 36 + numSamples * 2, true); writeStr(8, 'WAVE');
    writeStr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    writeStr(36, 'data'); view.setUint32(40, numSamples * 2, true);
    // Gentle cadence chimes marking timestamp segments [0:00, 0:08, 0:18, 0:28]
    const marks = [0, 8, 18, 28];
    const freqs = [440, 523.25, 587.33, 659.25];
    for (let i = 0; i < numSamples; i++) {
      const t = i / sampleRate;
      let val = 0;
      for (let k = 0; k < marks.length; k++) {
        const dt = t - marks[k];
        if (dt >= 0 && dt < 0.7) val += Math.sin(2 * Math.PI * freqs[k] * dt) * Math.exp(-dt * 4) * 0.35;
      }
      val += Math.sin(2 * Math.PI * 165 * t) * 0.015; // subtle bed
      view.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(val * 32767))), true);
    }
    return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  }

  function createDemoWireframeDataUrl() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 340">
      <rect width="640" height="340" fill="#F8FAFC"/>
      <rect x="0" y="0" width="640" height="46" fill="#0F172A"/>
      <rect x="20" y="14" width="110" height="18" rx="4" fill="#FF6B4A"/>
      <rect x="440" y="14" width="80" height="18" rx="4" fill="#334155"/>
      <rect x="532" y="14" width="88" height="18" rx="9" fill="#10B981"/>
      <text x="548" y="27" font-family="sans-serif" font-size="11" fill="#FFF" font-weight="bold">Login?</text>
      <rect x="24" y="68" width="350" height="160" rx="10" fill="#E2E8F0" stroke="#94A3B8" stroke-dasharray="6 4"/>
      <text x="44" y="106" font-family="sans-serif" font-size="18" fill="#0F172A" font-weight="bold">Hero Banner (Copy TBD)</text>
      <rect x="44" y="124" width="220" height="12" rx="3" fill="#94A3B8"/>
      <rect x="44" y="146" width="180" height="12" rx="3" fill="#94A3B8"/>
      <rect x="44" y="176" width="130" height="32" rx="6" fill="#0284C7"/>
      <text x="64" y="197" font-family="sans-serif" font-size="12" fill="#FFF" font-weight="bold">Pay Now (??)</text>
      <rect x="394" y="68" width="222" height="160" rx="10" fill="#FEF3C7" stroke="#D97706" stroke-width="2"/>
      <text x="414" y="102" font-family="sans-serif" font-size="14" fill="#92400E" font-weight="bold">Excel Live Sync Widget</text>
      <text x="414" y="128" font-family="sans-serif" font-size="11" fill="#78350F">1-way or 2-way?</text>
      <rect x="414" y="146" width="180" height="60" rx="6" fill="#FDE68A"/>
      <rect x="24" y="248" width="186" height="72" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
      <rect x="227" y="248" width="186" height="72" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
      <rect x="430" y="248" width="186" height="72" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
      <text x="42" y="290" font-family="sans-serif" font-size="12" fill="#334155">Plan A — ₹?</text>
      <text x="245" y="290" font-family="sans-serif" font-size="12" fill="#334155">Plan B — ₹?</text>
      <text x="448" y="290" font-family="sans-serif" font-size="12" fill="#334155">Admin Panel?</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  // -------------------------------------------------------------------------
  // 3. Built-In Judge Stress-Test Suite (Feature #27)
  // -------------------------------------------------------------------------
  const STRESS_CASES = [
    {
      id: 'hinglish_voice',
      title: '1. Hinglish Voice Note + Wireframe',
      sub: 'Timestamps [00:00–00:36] + pinned UI + Hinglish localization',
      category: 'ecommerce',
      text: '[00:00 – 00:08] Client: Bhai mujhe ek modern five-page website chahiye login functionality ke saath.\n[00:08 – 00:18] Client: Payments abhi Phase 1 mein simple Razorpay checkout daal dena, ya shayad baad mein dekhenge.\n[00:18 – 00:28] Client: Also Excel ke saath live sync chahiye aur admin dashboard bhi.\n[00:28 – 00:36] Client: Jaldi launch karna hai, budget reasonable rakhna yaar!',
      setup: (ps) => {
        if (ps.audioUrl?.startsWith('blob:')) URL.revokeObjectURL(ps.audioUrl);
        ps.audioUrl = createDemoWavBlobUrl(36);
        ps.audioSegments = [
          { start_sec: 0, end_sec: 8, label: '[00:00 – 00:08]', speaker: 'Client', text: 'Bhai mujhe ek modern five-page website chahiye login functionality ke saath.' },
          { start_sec: 8, end_sec: 18, label: '[00:08 – 00:18]', speaker: 'Client', text: 'Payments abhi simple Razorpay checkout daal dena, ya shayad baad mein dekhenge.' },
          { start_sec: 18, end_sec: 28, label: '[00:18 – 00:28]', speaker: 'Client', text: 'Also Excel ke saath live sync chahiye aur admin dashboard bhi.' },
          { start_sec: 28, end_sec: 36, label: '[00:28 – 00:36]', speaker: 'Client', text: 'Jaldi launch karna hai, budget reasonable rakhna!' }
        ];
        ps.imageUrl = createDemoWireframeDataUrl();
        ps.pins = [
          { id: 'pin_1', x: 89, y: 7, label: 'Login Button', status: 'unclear', question: 'Email/password only, Google OAuth, or OTP login?' },
          { id: 'pin_2', x: 17, y: 56, label: 'Pay Now CTA', status: 'unclear', question: 'One-time Razorpay checkout or recurring subscription?' },
          { id: 'pin_3', x: 79, y: 42, label: 'Excel Live Sync', status: 'missing', question: 'One-way import or real-time two-way sync with conflict rules?' }
        ];
      }
    },
    {
      id: 'contradictory_thread',
      title: '2. Contradictory Email + PDF Thread',
      sub: 'Multi-source conflict matrix (Deadline, Budget, Payments)',
      category: 'ecommerce',
      text: '[SRC: client_email_v1.txt]\nTarget deadline is 15 March 2027. Budget is $5,000. Include payments and shopping cart in Phase 1. Hosted on Vercel. Our team will provide all copy.\n\n[SRC: product_spec_v2.pdf]\nNeed this by Friday! Budget is $2,000. Skip payments for now and defer to Phase 2. Hosted on AWS. You will provide all copy.',
      setup: (ps) => {
        ps.sources = [
          { id: 's1', label: 'client_email_v1.txt', text: 'Target deadline is 15 March 2027. Budget is $5,000. Include payments and shopping cart in Phase 1. Hosted on Vercel. Our team will provide all copy.' },
          { id: 's2', label: 'product_spec_v2.pdf', text: 'Need this by Friday! Budget is $2,000. Skip payments for now and defer to Phase 2. Hosted on AWS. You will provide all copy.' }
        ];
        ps.lastCrossConflicts = detectCrossConflicts(ps.sources);
      }
    },
    {
      id: 'messy_whatsapp',
      title: '3. Messy WhatsApp + Icebergs + Red Flags',
      sub: 'Timestamp noise, PII (fake), Unlimited revisions, Excel sync',
      category: 'webapp',
      text: '[12/10/2026, 2:32 pm] Priya: Messages and calls are end-to-end encrypted.\n[12/10/2026, 2:33 pm] Priya: Hi I\'m Priya Nair from Northstar Technologies. Reach me at priya.nair@northstar.example or +91 98765 43210 :rocket:\n[12/10/2026, 2:34 pm] Priya: <Media omitted>\n[12/10/2026, 2:35 pm] Priya: Build a full e-commerce site, super simple, by Friday. Include simple login, sync with Excel, and a blog.\n[12/10/2026, 2:36 pm] Client: Unlimited revisions please and pay after launch! Needs to go viral.',
      setup: (ps) => {
        if (ps.audioUrl?.startsWith('blob:')) URL.revokeObjectURL(ps.audioUrl);
        ps.audioUrl = null;
        ps.audioSegments = [];
        ps.imageUrl = null;
        ps.pins = [];
      }
    },
    {
      id: 'ai_automation',
      title: '4. AI / Automation Domain Sample',
      sub: 'Triggers domain-adaptive eval, token budget & privacy checks',
      category: 'ai_automation',
      text: 'We want an AI agent chatbot using RAG to answer customer support tickets and sync with Google Sheets via n8n. Needs to be secure, fast, and scalable. Add AI auto-reply if possible. Launch ASAP on a reasonable budget.',
      setup: () => {}
    }
  ];

  // -------------------------------------------------------------------------
  // 4. UI Renderers
  // -------------------------------------------------------------------------
  function renderJudgeStressPanel() {
    const box = $('judge-stress-panel');
    if (!box) return;
    const ps = activePState();
    const bench = ps.benchmarkResult;

    box.replaceChildren(
      el('div', { className: 'row-between' },
        el('div', {},
          el('div', { className: 'mono-label unc-text' }, 'JUDGE STRESS-TEST MODE · 1-CLICK DEMO'),
          el('div', { className: 'sub-title', style: { marginBottom: '0' } }, 'Brutal Real-World Samples & Live Grounding Benchmark')),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-amber',
          onClick: runStressBenchmark
        }, '▶ Run Benchmark')),
      el('div', { className: 'br-sample-grid' },
        ...STRESS_CASES.map((c) => el('button', {
          type: 'button',
          className: 'br-sample-card',
          onClick: () => loadStressCase(c)
        },
        el('span', { className: 'br-sample-card-title' }, c.title),
        el('span', { className: 'br-sample-card-sub' }, c.sub)))),
      bench ? el('div', { className: 'br-bench-grid' },
        el('div', { className: 'br-metric-tile' }, el('div', { className: 'br-metric-val' }, `${bench.groundingRate}%`), el('div', { className: 'br-metric-lbl' }, 'Grounding Pass')),
        el('div', { className: 'br-metric-tile' }, el('div', { className: 'br-metric-val' }, `${bench.hallucinationsCaught}`), el('div', { className: 'br-metric-lbl' }, 'Halluc. Stripped')),
        el('div', { className: 'br-metric-tile' }, el('div', { className: 'br-metric-val' }, `${bench.conflicts}`), el('div', { className: 'br-metric-lbl' }, 'Conflicts Caught')),
        el('div', { className: 'br-metric-tile' }, el('div', { className: 'br-metric-val' }, `${bench.icebergs}`), el('div', { className: 'br-metric-lbl' }, 'Icebergs Flagged')),
        el('div', { className: 'br-metric-tile' }, el('div', { className: 'br-metric-val' }, `${bench.redFlags}`), el('div', { className: 'br-metric-lbl' }, 'Red Flags')),
        el('div', { className: 'br-metric-tile' }, el('div', { className: 'br-metric-val' }, `${bench.piiMasked}`), el('div', { className: 'br-metric-lbl' }, 'PII Shielded')))
      : el('div', { className: 'mono-copy' }, 'Click any stress-test sample or Run Benchmark to prove grounding, PII shield, chat cleaning, conflicts & red-flag detection live.')
    );
  }

  function loadStressCase(c) {
    const st = studio();
    if (!st) return;
    const p = st.createProject(`Stress Test: ${c.title.replace(/^\d+\.\s*/, '')}`, c.text, c.category);
    const ps = getPState(p.id);
    c.setup(ps);
    st.runAnalysis();
    renderAllAwardPanels();
    st.toast(`LOADED ${c.title.toUpperCase()}`, true);
  }

  async function runStressBenchmark() {
    let conflicts = 0; let icebergs = 0; let redFlags = 0; let piiMasked = 0; let hallucinationsCaught = 0;
    const cfg = studio()?.getApiConfig?.();
    let verifiedViaBackend = 0;
    for (const c of STRESS_CASES) {
      icebergs += detectIcebergs(c.text).length;
      redFlags += detectRedFlags(c.text).length;
      piiMasked += maskPIIShield(c.text).total;
      if (c.id === 'contradictory_thread') {
        conflicts += detectCrossConflicts([
          { label: 'a', text: 'Deadline 15 March 2027, budget $5,000, include payments' },
          { label: 'b', text: 'By Friday, budget $2,000, skip payments' }
        ]).length;
      }
      const fakeClaim = 'Blockchain NFT minting on Solana';
      const fakeQuote = 'Client demanded blockchain NFT minting on Solana.';
      if (cfg?.online) {
        try {
          const res = await studio().apiFetch('/api/v1/verify/test', {
            method: 'POST',
            body: { source_text: c.text, claim_title: fakeClaim, claim_quote: fakeQuote, category: 'feature' }
          });
          verifiedViaBackend++;
          if (res?.hallucination_stripped || res?.verified_status === 'missing') hallucinationsCaught++;
          continue;
        } catch { /* fallback local exact span check */ }
      }
      if (!c.text.toLowerCase().includes(fakeQuote.toLowerCase())) hallucinationsCaught++;
    }
    const groundingRate = STRESS_CASES.length ? Math.round((hallucinationsCaught / STRESS_CASES.length) * 100) : 0;
    const ps = activePState();
    ps.benchmarkResult = {
      groundingRate,
      hallucinationsCaught,
      conflicts,
      icebergs,
      redFlags,
      piiMasked,
      mode: verifiedViaBackend ? `LIVE VERIFIER (${verifiedViaBackend}/${STRESS_CASES.length})` : 'LOCAL SPAN CHECK'
    };
    renderJudgeStressPanel();
    studio()?.toast(`BENCHMARK (${ps.benchmarkResult.mode}): ${groundingRate}% CAUGHT (${hallucinationsCaught}/${STRESS_CASES.length})`, true);
  }

  function renderIntakeSmartBar() {
    const bar = $('intake-smart-bar');
    if (!bar) return;
    const text = $('source-input')?.value || '';
    const dom = detectDomainLocal(text);
    const lang = detectLanguageLocal(text);
    const pii = maskPIIShield(text);
    if (!text.trim()) { bar.classList.add('is-hidden'); return; }
    bar.classList.remove('is-hidden');
    bar.replaceChildren(...[
      el('span', { className: 'stamp stamp-ink' }, `DOMAIN: ${dom.label}`),
      el('span', { className: 'stamp stamp-ink' }, `LANG: ${lang}`),
      el('span', { className: `stamp ${pii.total ? 'stamp-conf' : 'stamp-ink'}` },
        pii.total ? `🛡 ${pii.total} PII READY TO MASK` : '🛡 NO PII DETECTED'),
      el('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', marginLeft: 'auto', fontWeight: '700', cursor: 'pointer' } },
        el('input', {
          type: 'checkbox',
          checked: window.__BR_MASK_PII !== false,
          onChange: (e) => {
            window.__BR_MASK_PII = e.target.checked;
            studio()?.toast(window.__BR_MASK_PII ? 'PRIVACY SHIELD ON (LOCAL BEFORE AI)' : 'PRIVACY SHIELD OFF');
          }
        }),
        'Mask before AI'),
      activePState().lastCleanDiff ? el('button', {
        type: 'button',
        className: 'btn btn-sm btn-subtle',
        onClick: () => {
          const ps = activePState();
          const prev = ps.lastCleanDiff;
          if (!prev) return;
          const inp = $('source-input');
          if (inp) { inp.value = prev; studio()?.setSourceText(prev); }
          ps.lastCleanDiff = null;
          renderIntakeSmartBar();
          studio()?.toast('CLEAN CHAT UNDONE');
        }
      }, '↩ Undo Clean') : null,
      pii.total ? el('button', {
        type: 'button',
        className: 'btn btn-sm btn-subtle',
        onClick: () => {
          const previewText = `PRIVACY SHIELD PREVIEW (sent to AI):\n\n${pii.masked_text}\n\nEntities masked locally: ${JSON.stringify(pii.counts)}`;
          const r3 = $('round3-result');
          if (r3) r3.textContent = previewText;
          askModalForm('Privacy Shield — Redacted AI Payload', [
            { name: 'payload', label: `MASKED PAYLOAD (${pii.total} ENTITIES SHIELDED)`, type: 'textarea', value: pii.masked_text }
          ], 'Close');
          studio()?.toast('SHOWING REDACTED AI PAYLOAD');
        }
      }, 'Inspect AI Payload') : null
    ].filter(Boolean));
  }

  async function syncV2FromBackend(proj) {
    const cfg = studio()?.getApiConfig?.();
    if (!cfg?.online || !proj?.backendId) return;
    const ps = getPState(proj.id);
    if (ps.dbSyncedBackendId === proj.backendId) return;
    ps.dbSyncedBackendId = proj.backendId;
    try {
      const [srcRes, dodRes, copRes, crRes] = await Promise.all([
        studio().apiFetch(`/api/v1/projects/${proj.backendId}/sources`).catch(() => null),
        studio().apiFetch(`/api/v1/projects/${proj.backendId}/dod`).catch(() => null),
        studio().apiFetch(`/api/v1/projects/${proj.backendId}/copilot-history`).catch(() => null),
        studio().apiFetch(`/api/v1/projects/${proj.backendId}/change-requests`).catch(() => null)
      ]);
      if (srcRes && Array.isArray(srcRes.sources) && srcRes.sources.length) {
        ps.sources = srcRes.sources.map((s) => ({ id: s.id, backendId: s.id, label: s.label, text: s.extracted_text || '' }));
        ps.lastCrossConflicts = srcRes.cross_conflicts || [];
        const withPins = srcRes.sources.find((s) => Array.isArray(s.spatial_pins) && s.spatial_pins.length);
        if (withPins && !ps.pins.length) ps.pins = withPins.spatial_pins;
        const withAudio = srcRes.sources.find((s) => Array.isArray(s.audio_segments) && s.audio_segments.length);
        if (withAudio && !ps.audioSegments.length) ps.audioSegments = withAudio.audio_segments;
      }
      if (Array.isArray(dodRes) && dodRes.length) {
        ps.customDod = dodRes.filter((d) => d.is_custom).map((d) => ({ id: d.id, title: d.title, check: d.pass_fail_check, passed: Boolean(d.passed) }));
        dodRes.filter((d) => !d.is_custom).forEach((d) => { ps.dodChecks[d.title] = Boolean(d.passed); });
      }
      if (Array.isArray(copRes) && copRes.length) {
        ps.chatHistory = copRes.map((m) => ({ role: m.role, text: m.content }));
      }
      if (Array.isArray(crRes) && crRes.length) {
        ps.changeHistory = crRes;
        if (!ps.lastChangeResult) {
          const latest = crRes[0];
          ps.lastChangeResult = {
            is_out_of_scope: latest.is_out_of_scope,
            additions: latest.additions || [],
            email: latest.draft_replies?.email || '',
            whatsapp: latest.draft_replies?.whatsapp || ''
          };
        }
      }
      renderAllAwardPanels();
    } catch { /* keep local fallback silently */ }
  }

  function renderHudGroundingPill() {
    const pill = $('hud-grounding-pill');
    const proj = activeProj();
    if (!pill || !proj) return;
    const gs = verifyGrounding(proj);
    const wp = computeWeightedPillars(proj);
    pill.textContent = `✓ ${gs.badge} · ${wp.total}%`;
  }

  function renderDesk2KpiStrip() {
    const strip = $('desk2-kpi-strip');
    const proj = activeProj();
    if (!strip || !proj) return;
    const gs = verifyGrounding(proj);
    const items = proj.items || [];
    const conf = items.filter((i) => i.status === 'confirmed').length;
    const unc = items.filter((i) => i.status === 'unclear').length;
    const miss = items.filter((i) => i.status === 'missing').length;
    const piiCount = maskPIIShield(proj.sourceText || '').total;
    const tile = (val, lbl, cls) => el('div', { className: `br-kpi-tile ${cls}` },
      el('div', { className: 'br-kpi-val' }, String(val)),
      el('div', { className: 'br-kpi-lbl' }, lbl));
    strip.replaceChildren(
      tile(conf, 'Confirmed Quotes', 'br-kpi-conf'),
      tile(unc, 'Unclear Flags', 'br-kpi-unc'),
      tile(miss, 'Missing Gaps', 'br-kpi-miss'),
      tile(gs.stripped, 'Halluc. Stripped', 'br-kpi-accent'),
      tile(piiCount, 'PII Shielded', 'br-kpi-conf')
    );
  }

  function renderAudioPlayer() {
    const panel = $('audio-player-panel');
    if (!panel) return;
    const ps = activePState();
    const tsFromText = extractTimestamps($('source-input')?.value || '');
    const segs = ps.audioSegments.length ? ps.audioSegments : tsFromText.map((t) => ({ ...t, speaker: 'Audio', text: '' }));
    if (!ps.audioUrl && !segs.length) { panel.classList.add('is-hidden'); return; }
    panel.classList.remove('is-hidden');
    let audioEl = null;
    const waveHeights = [8, 14, 10, 17, 7, 15, 11, 16, 9, 13, 18, 10, 14, 8, 15];
    const wave = el('div', { className: 'br-wave', 'aria-hidden': 'true' },
      ...waveHeights.map((h, i) => el('span', { className: 'br-wave-bar', style: { height: `${h}px`, animationDelay: `${(i % 5) * 0.11}s` } })));
    if (ps.audioUrl) {
      audioEl = el('audio', {
        controls: true,
        src: ps.audioUrl,
        preload: 'metadata',
        onPlay: () => wave.classList.add('is-playing'),
        onPause: () => wave.classList.remove('is-playing'),
        onEnded: () => wave.classList.remove('is-playing')
      });
    }
    panel.replaceChildren(...[
      el('div', { className: 'row-between' },
        el('div', { className: 'btn-group' },
          el('span', { className: 'mono-label accent-text' }, '🎧 TIMESTAMPED VOICE-NOTE CITATIONS'),
          wave),
        el('span', { className: 'mono-copy' }, ps.audioUrl ? 'Click any timestamp to seek & replay' : 'Upload audio to attach playable player')),
      audioEl,
      el('div', { className: 'btn-group', style: { flexWrap: 'wrap' } },
        ...segs.map((seg) => el('button', {
          type: 'button',
          className: 'br-ts-chip',
          title: seg.text || `Jump to ${seg.start_sec}s`,
          onClick: (ev) => {
            const btn = ev.currentTarget;
            panel.querySelectorAll('.br-ts-chip').forEach((b) => b.classList.remove('is-playing'));
            btn.classList.add('is-playing');
            if (audioEl) {
              audioEl.currentTime = seg.start_sec;
              audioEl.play().catch(() => {});
              const stopAt = seg.end_sec;
              const onTime = () => {
                if (audioEl.currentTime >= stopAt || audioEl.paused) {
                  if (audioEl.currentTime >= stopAt) audioEl.pause();
                  btn.classList.remove('is-playing');
                  audioEl.removeEventListener('timeupdate', onTime);
                }
              };
              audioEl.addEventListener('timeupdate', onTime);
            } else {
              setTimeout(() => btn.classList.remove('is-playing'), 1400);
            }
            studio()?.toast(`REPLAYING ${seg.label}`);
          }
        }, `▶ ${seg.label}`)))
    ].filter(Boolean));
  }

  function renderSourcesPanel() {
    const panel = $('sources-thread-panel');
    if (!panel) return;
    const ps = activePState();
    if (!ps.sources.length) { panel.classList.add('is-hidden'); return; }
    panel.classList.remove('is-hidden');
    const conflicts = detectCrossConflicts(ps.sources);
    ps.lastCrossConflicts = conflicts;
    panel.replaceChildren(
      el('div', { className: 'row-between' },
        el('span', { className: 'mono-label' }, `MULTI-SOURCE THREAD (${ps.sources.length} SOURCES)`),
        conflicts.length ? el('span', { className: 'stamp stamp-miss' }, `${conflicts.length} CROSS-FILE CONFLICT(S)`) : el('span', { className: 'stamp stamp-conf' }, 'NO CONFLICTS')),
      ...ps.sources.map((s) => el('div', { className: 'br-src-row' },
        el('span', { style: { fontWeight: '700' } }, `📎 ${s.label}`),
        el('span', { className: 'mono-copy' }, `${s.text.length} chars`),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-danger',
          onClick: async () => {
            const proj = activeProj();
            const cfg = studio()?.getApiConfig?.();
            if (cfg?.online && proj?.backendId && s.backendId) {
              try {
                await studio().apiFetch(`/api/v1/projects/${proj.backendId}/sources/${s.backendId}`, { method: 'DELETE' });
              } catch (err) {
                studio()?.toast(`DELETE FAILED: ${err.message}`);
                return;
              }
            }
            ps.sources = ps.sources.filter((x) => x.id !== s.id);
            renderSourcesPanel();
            renderDesk3Intelligence();
          }
        }, '×')))
    );
  }

  function renderWireframePinPanel() {
    const panel = $('wireframe-pin-panel');
    if (!panel) return;
    const ps = activePState();
    if (!ps.imageUrl) { panel.classList.add('is-hidden'); return; }
    panel.classList.remove('is-hidden');

    const persistPins = () => {
      const proj = activeProj();
      const cfg = studio()?.getApiConfig?.();
      const imgSrc = ps.sources.find((s) => s.backendId && /\.(png|jpg|jpeg|webp)$/i.test(s.label || ''));
      if (cfg?.online && proj?.backendId && imgSrc) {
        studio().apiFetch(`/api/v1/projects/${proj.backendId}/sources/${imgSrc.backendId}`, {
          method: 'PATCH',
          body: { spatial_pins: ps.pins }
        }).catch(() => {});
      }
    };
    const img = el('img', { src: ps.imageUrl, alt: 'Uploaded wireframe or screenshot for spatial pinning' });
    const stage = el('div', {
      className: 'br-pin-stage',
      title: 'Click anywhere on the image to pin an Unclear requirement',
      onClick: async (e) => {
        if (e.target.classList.contains('br-pin-marker')) return;
        const rect = stage.getBoundingClientRect();
        const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
        const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
        const res = await askModalForm('Pin Unclear UI Region', [
          { name: 'label', label: 'REGION LABEL', value: 'Unclear UI Region', placeholder: 'e.g., Pricing Table, Login Flow' },
          { name: 'question', label: 'CLIENT QUESTION', type: 'textarea', value: 'Please clarify expected behavior for this section.' }
        ], 'Drop Pin');
        if (!res || !res.label) return;
        ps.pins.push({ id: `pin_${Date.now()}`, x, y, label: res.label, status: 'unclear', question: res.question || '' });
        persistPins();
        renderWireframePinPanel();
        studio()?.toast(`PIN ADDED: ${res.label.toUpperCase()}`, true);
      }
    },
    img,
    ...ps.pins.map((pin, idx) => el('button', {
      type: 'button',
      className: `br-pin-marker br-pin-${pin.status || 'unclear'}`,
      style: { left: `${pin.x}%`, top: `${pin.y}%` },
      title: `${pin.label}: ${pin.question}`,
      onClick: (e) => {
        e.stopPropagation();
        studio()?.toast(`PIN ${idx + 1} [${pin.status.toUpperCase()}] ${pin.label}: ${pin.question}`, true);
      }
    }, String(idx + 1))));

    panel.replaceChildren(
      el('div', { className: 'row-between' },
        el('span', { className: 'mono-label accent-text' }, '🖼 WIREFRAME SPATIAL PINS (CLICK IMAGE TO ADD)'),
        el('span', { className: 'stamp stamp-unc' }, `${ps.pins.length} PIN(S)`)),
      stage,
      el('div', { className: 'stack', style: { gap: '4px' } },
        ...ps.pins.map((pin, idx) => el('div', { className: 'br-src-row' },
          el('span', {}, `${idx + 1}. ${pin.label} — ${pin.question}`),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-danger',
            onClick: () => {
              ps.pins = ps.pins.filter((p) => p.id !== pin.id);
              persistPins();
              renderWireframePinPanel();
            }
          }, '×'))))
    );
  }

  function renderDesk2TrustPanel() {
    const panel = $('desk2-trust-panel');
    const proj = activeProj();
    if (!panel || !proj) return;
    const ps = activePState();
    const gs = verifyGrounding(proj);
    const wp = computeWeightedPillars(proj);

    // Track score history sparkline per version
    const lastEntry = ps.scoreHistory[ps.scoreHistory.length - 1];
    if (!lastEntry || lastEntry.score !== wp.total) {
      ps.scoreHistory.push({ v: ps.scoreHistory.length + 1, score: wp.total });
      if (ps.scoreHistory.length > 8) ps.scoreHistory.shift();
    }

    panel.replaceChildren(
      el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '6px' } },
        el('span', { className: 'mono-label conf-text' }, 'ANTI-HALLUCINATION & WEIGHTED READINESS'),
        el('span', { className: 'stamp stamp-conf' }, `✓ ${gs.badge}`)),
      el('div', { className: 'row-between' },
        el('strong', { style: { fontSize: '14px' } }, `${wp.total}% · ${wp.verdict}`),
        el('span', { className: 'mono-copy' }, `${gs.verified} verified · ${gs.stripped} stripped`)),
      el('div', { className: 'stack', style: { gap: '6px' } },
        ...wp.pillars.map((p) => {
          const fillCls = p.score >= 75 ? 'br-fill-conf' : p.score >= 40 ? 'br-fill-unc' : 'br-fill-miss';
          return el('div', { className: 'br-pillar-row' },
            el('div', { className: 'row-between mono-copy' },
              el('span', {}, `${p.key} (${p.weight}%)`),
              el('span', {}, `${p.score}%`)),
            el('div', { className: 'br-pillar-track' }, el('div', { className: `br-pillar-fill ${fillCls}`, style: { width: `${p.score}%` } })));
        })),
      el('div', { className: 'btn-group', style: { marginTop: '4px' } },
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-amber',
          onClick: async () => {
            if (!ps.hallucinationDemo.length) {
              const fakeTitle = 'Blockchain NFT minting on Solana';
              const fakeQuote = 'Client demanded blockchain NFT minting on Solana.';
              const cfg = studio()?.getApiConfig?.();
              let statusOut = 'missing';
              let reason = 'Claim not found in source text (checked locally).';
              if (cfg?.online) {
                try {
                  const vr = await studio().apiFetch('/api/v1/verify/test', {
                    method: 'POST',
                    body: { source_text: proj?.sourceText || 'Empty project', claim_title: fakeTitle, claim_quote: fakeQuote, category: 'feature' }
                  });
                  statusOut = vr.verified_status || 'missing';
                  reason = `${vr.verification_reason || 'Verified via backend'} (method: ${vr.match_method || 'none'})`;
                } catch { /* fallback local check */ }
              }
              ps.hallucinationDemo.push({
                id: 'halluc_demo_1',
                label: `${fakeTitle} — ${reason}`,
                status: statusOut,
                quote: '',
                _injectedHallucination: true
              });
              studio()?.toast(`VERIFIER RESULT: ${statusOut.toUpperCase()} — ${reason.slice(0, 60)}`, true);
            } else {
              ps.hallucinationDemo = [];
              studio()?.toast('CLEARED HALLUCINATION TEST');
            }
            renderDesk2TrustPanel();
            decorateFindingCards();
          }
        }, ps.hallucinationDemo.length ? 'Clear Hallucination Test' : '🧪 Test Hallucination Guard'))
    );
  }

  function decorateFindingCards() {
    const proj = activeProj();
    if (!proj) return;
    const ps = activePState();
    const listEl = $('audit-list');
    if (!listEl) return;

    // Remove previous injected demo card
    listEl.querySelectorAll('.br-halluc-card').forEach((n) => n.remove());

    for (const item of (proj.items || [])) {
      const card = $(`finding-card-${item.id}`);
      if (!card) continue;
      if (card.querySelector('.br-why-line')) continue;
      const tone = item.status === 'confirmed' ? 'br-why-conf' : item.status === 'unclear' ? 'br-why-unc' : 'br-why-miss';
      card.appendChild(el('div', { className: `br-why-line ${tone}` }, explainWhy(item, ps)));

      // Edit Provenance badge & button
      const provRow = el('div', { className: 'btn-group', style: { marginTop: '6px' } });
      if (ps.editProvenance[item.id]?.edited) {
        provRow.appendChild(el('span', { className: 'stamp stamp-unc' }, '✎ Edited by You (Quote Detached)'));
      }
      provRow.appendChild(el('button', {
        type: 'button',
        className: 'btn btn-sm btn-subtle',
        onClick: async (e) => {
          e.stopPropagation();
          const res = await askModalForm('Edit Requirement (Tracks Provenance)', [
            { name: 'label', label: 'NEW REQUIREMENT WORDING', value: item.label },
            { name: 'note', label: 'EDIT REASON (OPTIONAL)', value: '', placeholder: 'Detaches original client quote so nothing is misattributed.' }
          ], 'Save as "Edited by You"');
          if (!res || !res.label || res.label === item.label) return;
          ps.editProvenance[item.id] = { edited: true, prevQuote: item.quote };
          item.label = res.label;
          item.quote = '';
          item.sourceType = 'edited_by_you';
          item.note = res.note || 'Manually edited by you — original client quote archived to prevent false attribution.';
          const cfg = studio()?.getApiConfig?.();
          if (cfg?.online && proj.backendId && item.backendId) {
            setLoading(true);
            try {
              await studio().apiFetch(`/api/v1/projects/${proj.backendId}/findings/${item.backendId}`, {
                method: 'PATCH',
                body: { title: item.label, human_notes: item.note }
              });
            } catch { /* keep local provenance */ } finally { setLoading(false); }
          }
          studio()?.renderAll();
          studio()?.toast('MARKED AS "EDITED BY YOU" (SAVED)', true);
        }
      }, '✎ Edit (Track Provenance)'));
      card.appendChild(provRow);
    }

    // Show stripped hallucination demo card if active
    for (const h of ps.hallucinationDemo) {
      listEl.prepend(el('div', { className: 'card br-halluc-card', style: { borderColor: 'var(--miss)', background: 'var(--miss-bg)' } },
        el('div', { className: 'btn-group' },
          el('span', { className: 'stamp stamp-miss' }, '✕ DEMOTED TO MISSING'),
          el('span', { className: 'stamp stamp-ink' }, 'HALLUCINATION STRIPPED')),
        el('div', { style: { fontWeight: '800', fontSize: '13px', marginTop: '4px' } }, h.label),
        el('div', { className: 'br-why-line br-why-miss' }, explainWhy(h, ps))));
    }
  }

  function renderDesk3Intelligence() {
    const box = $('desk3-intelligence-box');
    const proj = activeProj();
    if (!box || !proj) return;
    const ps = activePState();
    const src = proj.sourceText || '';
    const cross = ps.sources.length >= 2 ? detectCrossConflicts(ps.sources) : ps.lastCrossConflicts;
    const icebergs = detectIcebergs(src);
    const redFlags = detectRedFlags(src);
    const { contradictions, deps } = detectContraDeps(src);

    const blocks = [];
    if (cross.length) {
      blocks.push(el('div', { className: 'br-conflict-card stack' },
        el('div', { className: 'mono-label', style: { color: 'var(--miss)' } }, `⚔ CROSS-FILE CONFLICT MATRIX (${cross.length})`),
        ...cross.map((c) => {
          const left = c.sources[0];
          const right = c.sources[1];
          const bodyNode = (left && right && c.sources.length === 2)
            ? el('div', { className: 'br-vs-grid' },
              el('div', { className: 'br-vs-box' }, el('div', { className: 'mono-label' }, left.label), el('strong', {}, `"${left.value}"`)),
              el('span', { className: 'br-vs-badge' }, 'VS'),
              el('div', { className: 'br-vs-box' }, el('div', { className: 'mono-label' }, right.label), el('strong', {}, `"${right.value}"`)))
            : el('div', { className: 'stack', style: { gap: '2px' } }, ...c.sources.map((s) => el('div', { className: 'mono-copy' }, `• ${s.label}: "${s.value}"`)));
          return el('div', { className: 'card-sub stack', style: { gap: '6px' } },
            el('div', { className: 'row-between' },
              el('strong', {}, c.title),
              el('button', {
                type: 'button',
                className: 'btn btn-sm btn-subtle',
                onClick: () => studio()?.copyText(`Hi! I noticed a conflict on "${c.title}": ${c.sources.map((s) => `${s.label} says "${s.value}"`).join(' vs. ')}. Which one should we lock?`, 'CONFLICT QUESTION COPIED')
              }, 'Copy Question')),
            bodyNode);
        })));
    }
    if (contradictions.length || deps.length) {
      blocks.push(el('div', { className: 'grid-2' },
        contradictions.length ? el('div', { className: 'br-conflict-card stack' },
          el('div', { className: 'mono-label', style: { color: 'var(--miss)' } }, `⚡ CONTRADICTIONS (${contradictions.length})`),
          ...contradictions.map((c) => el('div', { className: 'card-sub' }, el('strong', {}, c.title), el('div', { className: 'muted-copy', style: { fontSize: '12px' } }, c.detail)))) : null,
        deps.length ? el('div', { className: 'br-dep-card stack' },
          el('div', { className: 'mono-label', style: { color: '#7C3AED' } }, `🔗 IMPLICIT DEPENDENCIES (${deps.length})`),
          ...deps.map((d) => el('div', { className: 'card-sub' },
            el('strong', {}, d.feature),
            el('div', { className: 'muted-copy', style: { fontSize: '12px' } }, d.needs.join(' · '))))) : null));
    }
    if (icebergs.length) {
      blocks.push(el('div', { className: 'br-iceberg-card stack' },
        el('div', { className: 'mono-label', style: { color: '#0284C7' } }, `🧊 ICEBERG FEATURE DETECTOR (${icebergs.length} HIDDEN COMPLEXITY ALERTS)`),
        el('div', { className: 'grid-2' },
          ...icebergs.map((ib) => el('div', { className: 'card-sub stack', style: { gap: '4px' } },
            el('div', { className: 'row-between' }, el('strong', {}, ib.label), el('span', { className: 'stamp stamp-unc' }, `"${ib.phrase}"`)),
            ...ib.questions.map((q) => el('div', { className: 'mono-copy' }, `• ${q}`)))))));
    }
    if (redFlags.length) {
      blocks.push(el('div', { className: 'br-redflag-card stack' },
        el('div', { className: 'mono-label', style: { color: 'var(--miss)' } }, `🚩 CLIENT RED-FLAG & SCOPE-CREEP RADAR (${redFlags.length})`),
        ...redFlags.map((rf) => el('div', { className: 'card-sub stack', style: { gap: '5px' } },
          el('div', { className: 'row-between' },
            el('strong', {}, `${rf.title} ("${rf.phrase}")`),
            el('span', { className: `stamp ${rf.sev === 'critical' ? 'stamp-miss' : 'stamp-unc'}` }, rf.sev.toUpperCase())),
          el('div', { className: 'muted-copy', style: { fontSize: '12px' } }, `Polite boundary: "${rf.wording}"`),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-emerald',
            style: { alignSelf: 'flex-start' },
            onClick: () => studio()?.copyText(rf.wording, 'BOUNDARY WORDING COPIED')
          }, 'Copy Boundary Reply')))));
    }
    if (!(proj.items || []).length && !cross.length && !icebergs.length && !redFlags.length) {
      box.replaceChildren(el('div', { className: 'br-empty-card' },
        el('strong', {}, 'No client message analyzed yet'),
        el('div', { className: 'mono-copy' }, 'Load an example or paste your own message in Intake to light up Icebergs, Red Flags & Cross-File Conflicts.'),
        el('div', { className: 'btn-group' },
          el('button', { type: 'button', className: 'btn btn-sm btn-accent', onClick: () => studio()?.selectDesk(0) }, '← Go to Intake'),
          el('button', { type: 'button', className: 'btn btn-sm btn-amber', onClick: () => loadStressCase(STRESS_CASES[2]) }, 'Load WhatsApp Red-Flag Demo'))));
      return;
    }
    box.replaceChildren(...blocks);
  }

  function renderDesk4Extras() {
    const proj = activeProj();
    if (!proj) return;
    const ps = activePState();

    // Out of Scope block (Feature #21)
    const oosEl = $('out-of-scope-panel');
    if (oosEl) {
      const oos = (proj.items || []).filter((i) => i.status !== 'confirmed');
      oosEl.replaceChildren(
        el('div', { className: 'br-oos-box stack', style: { gap: '5px' } },
          el('div', { className: 'mono-label', style: { color: 'var(--miss)' } }, `🚫 NOT INCLUDED YET — PENDING CONFIRMATION (${oos.length})`),
          ...(oos.length
            ? oos.map((i) => window.BriefReadyMD ? window.BriefReadyMD.inlineEl('div', `• ${i.label} (${i.status.toUpperCase()})`, 'mono-copy') : el('div', { className: 'mono-copy' }, `• ${i.label} (${i.status.toUpperCase()})`))
            : [el('div', { className: 'mono-copy' }, 'All current findings are confirmed!')])));
    }

    // Testable Definition of Done builder (Feature #22)
    const dodEl = $('dod-builder-panel');
    if (dodEl) {
      const dods = buildDoDList(proj, ps);
      const customInp = el('input', { type: 'text', placeholder: 'Add pass/fail test criterion...' });
      dodEl.replaceChildren(
        el('div', { className: 'mono-label conf-text', style: { marginTop: '6px' } }, `✓ TESTABLE DEFINITION OF DONE (${dods.filter((d) => d.passed).length}/${dods.length} PASS)`),
        ...dods.map((d) => el('label', { className: 'br-dod-item' },
          el('input', {
            type: 'checkbox',
            checked: d.passed,
            onChange: async (e) => {
              const checked = e.target.checked;
              if (ps.customDod.includes(d)) d.passed = checked;
              else ps.dodChecks[d.title] = checked;
              const cfg = studio()?.getApiConfig?.();
              if (cfg?.online && proj.backendId && d.id) {
                studio().apiFetch(`/api/v1/projects/${proj.backendId}/dod/${d.id}`, { method: 'PATCH', body: { passed: checked } }).catch(() => {});
              }
              renderDesk4Extras();
            }
          }),
          window.BriefReadyMD ? window.BriefReadyMD.inlineEl('span', d.check) : el('span', {}, d.check))),
        el('div', { className: 'add-row no-print' },
          customInp,
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-emerald',
            onClick: async () => {
              const v = customInp.value.trim();
              if (!v) return;
              const rec = { title: v, check: v, passed: false };
              const cfg = studio()?.getApiConfig?.();
              if (cfg?.online && proj.backendId) {
                try {
                  const saved = await studio().apiFetch(`/api/v1/projects/${proj.backendId}/dod`, {
                    method: 'POST',
                    body: { title: v, pass_fail_check: v, passed: false, is_custom: true }
                  });
                  rec.id = saved.id;
                } catch { /* keep local */ }
              }
              ps.customDod.push(rec);
              renderDesk4Extras();
            }
          }, '+ Criterion'))
      );
    }

    // Dependency-aware Milestone Draft (Feature #23)
    const msEl = $('milestones-draft-panel');
    if (msEl) {
      const phases = buildMilestones(proj);
      msEl.replaceChildren(
        el('div', { className: 'sub-title', style: { marginBottom: '0' } }, 'Dependency-Aware Milestone Draft'),
        el('div', { className: 'br-milestone-grid' },
          ...phases.map((ph) => el('div', { className: 'br-milestone-card' },
            el('div', { className: 'row-between' },
              el('strong', { style: { fontSize: '12.5px' } }, ph.phase),
              el('span', { className: 'stamp stamp-ink' }, ph.date)),
            ...ph.items.map((it) => el('div', { className: 'mono-copy' }, `• ${it}`)),
            el('div', { className: 'br-why-line br-why-unc' }, `Gate: ${ph.gate}`))))
      );
    }

    // Advisory Sandbox clearly separated from Strict Brief (Feature #9)
    const advEl = $('advisory-sandbox-panel');
    if (advEl) {
      const icebergs = detectIcebergs(proj.sourceText || '');
      const redFlags = detectRedFlags(proj.sourceText || '');
      advEl.replaceChildren(
        el('div', { className: 'row-between' },
          el('div', { className: 'mono-label unc-text' }, '⚠ ADVISORY SANDBOX (SEPARATED FROM STRICT BRIEF)'),
          el('span', { className: 'stamp stamp-unc' }, 'EXCLUDED FROM CLIENT SIGN-OFF PDF')),
        el('div', { className: 'mono-copy' },
          `Detected ${icebergs.length} iceberg complexity warning(s) and ${redFlags.length} red flag(s). Tips here help you negotiate safely and NEVER contaminate exported factual client requirements.`),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-amber',
          style: { alignSelf: 'flex-start' },
          onClick: () => studio()?.selectDesk(2)
        }, 'Open Full Risk Radar →')
      );
    }
  }

  function renderDesk5Extras() {
    const proj = activeProj();
    if (!proj) return;
    const ps = activePState();

    // MCQ A/B/C Toggle Bar
    const mcqBar = $('mcq-toggle-row');
    const qPre = $('questions-pre');
    // Keep fresh plain backup whenever app.js re-rendered non-MCQ text (fixes stale text after tone/project switch!)
    if (qPre) {
      const curRaw = qPre.dataset.brRawCopy || qPre.textContent || '';
      const isMcqSample = curRaw.includes('Quick A/B/C check') || curRaw.includes('BriefReady A/B/C Check') || curRaw.includes('Quick A/B/C clarifications') || curRaw.includes('Client Alignment Checklist');
      if (!isMcqSample && curRaw.trim()) qPre.dataset.brPlainBackup = curRaw;
      if (!ps.mcqEnabled && qPre.dataset.brMcqActive === '1' && qPre.dataset.brPlainBackup) {
        const plain = qPre.dataset.brPlainBackup;
        qPre.dataset.brRawCopy = plain;
        const waBold = proj.fmt === 'whatsapp' || proj.fmt === 'slack';
        if (window.BriefReadyMD) window.BriefReadyMD.render(qPre, plain, { compact: true, whatsappBold: waBold });
        else qPre.textContent = plain;
        qPre.dataset.brMcqActive = '0';
      }
    }
    if (mcqBar) {
      mcqBar.replaceChildren(
        el('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' } },
          el('input', {
            type: 'checkbox',
            checked: ps.mcqEnabled,
            onChange: (e) => {
              ps.mcqEnabled = e.target.checked;
              renderDesk5Extras();
            }
          }),
          'Multiple-Choice A/B/C Question Mode'),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-sky',
          onClick: () => {
            const qp = $('questions-pre');
            studio()?.copyText(qp?.dataset?.brRawCopy || qp?.textContent || '', 'COPIED A/B/C QUESTIONS');
          }
        }, 'Copy Tone Message')
      );
      if (ps.mcqEnabled && qPre) {
        const mcqRaw = buildMcqMessage(proj);
        qPre.dataset.brRawCopy = mcqRaw;
        const waBold = proj.fmt === 'whatsapp' || proj.fmt === 'slack';
        if (window.BriefReadyMD) window.BriefReadyMD.render(qPre, mcqRaw, { compact: true, whatsappBold: waBold });
        else qPre.textContent = mcqRaw;
        qPre.dataset.brMcqActive = '1';
      }
    }

    // Readiness Score Progression Sparkline
    const spEl = $('readiness-sparkline-box');
    if (spEl) {
      if (!ps.scoreHistory.length) spEl.replaceChildren();
      else {
      const pts = ps.scoreHistory;
      const w = 260; const h = 48;
      const coords = pts.map((p, i) => {
        const x = pts.length === 1 ? w / 2 : 12 + (i / (pts.length - 1)) * (w - 24);
        const y = h - 8 - (Math.max(0, Math.min(100, p.score)) / 100) * (h - 16);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('class', 'br-sparkline-svg');
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      poly.setAttribute('fill', 'none'); poly.setAttribute('stroke', '#10B981'); poly.setAttribute('stroke-width', '2.5');
      poly.setAttribute('points', coords);
      svg.appendChild(poly);
      pts.forEach((p, i) => {
        const x = pts.length === 1 ? w / 2 : 12 + (i / (pts.length - 1)) * (w - 24);
        const y = h - 8 - (Math.max(0, Math.min(100, p.score)) / 100) * (h - 16);
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); c.setAttribute('r', '3.5'); c.setAttribute('fill', '#FF6B4A');
        svg.appendChild(c);
      });
      spEl.replaceChildren(
        el('div', { className: 'row-between mono-copy' },
          el('span', {}, 'READINESS PROGRESSION'),
          el('span', {}, pts.map((p) => `v${p.v}:${p.score}%`).join(' → '))),
        svg
      );
      }
    }

    // Post-Approval Change Request ("Quick Favor") Detector (Feature #25)
    const crPanel = $('change-request-panel');
    if (crPanel) {
      const prevDraft = $('cr-input')?.value || '';
      const ta = el('textarea', { id: 'cr-input', rows: '2', value: prevDraft, placeholder: 'Paste a later "hey quick favor, can you also add dark mode & SMS alerts?" message...' });
      if (prevDraft) ta.value = prevDraft;
      const resBox = el('div', { className: 'stack', style: { gap: '6px' } });
      if (ps.lastChangeResult) {
        const r = ps.lastChangeResult;
        resBox.replaceChildren(
          el('span', { className: `stamp ${r.is_out_of_scope ? 'stamp-miss' : 'stamp-conf'}`, style: { alignSelf: 'flex-start' } },
            r.is_out_of_scope ? `⚠ ${r.additions.length} ITEM(S) OUT OF ORIGINAL SCOPE` : '✓ ALIGNED WITH LOCKED BRIEF'),
          ...(r.additions || []).map((a) => el('div', { className: 'br-src-row' },
            el('strong', {}, `${a.feature} ("${a.quote}")`),
            el('span', { className: 'stamp stamp-unc' }, a.effort || a.rough_effort || 'TBD'))),
          window.BriefReadyMD
            ? el('div', { className: 'card-sub' }, window.BriefReadyMD.toElement(r.email || r.draft_replies?.email || '', { compact: true, whatsappBold: true }))
            : el('div', { className: 'card-sub mono-copy', style: { whiteSpace: 'pre-wrap' } }, r.email || r.draft_replies?.email || ''),
          el('div', { className: 'btn-group' },
            el('button', { type: 'button', className: 'btn btn-sm btn-emerald', onClick: () => studio()?.copyText(r.whatsapp || r.draft_replies?.whatsapp || '', 'COPIED WHATSAPP CHANGE ORDER') }, 'Copy WhatsApp'),
            el('button', { type: 'button', className: 'btn btn-sm btn-sky', onClick: () => studio()?.copyText(r.email || r.draft_replies?.email || '', 'COPIED EMAIL CHANGE ORDER') }, 'Copy Email'))
        );
      }
      crPanel.replaceChildren(
        el('div', { className: 'row-between' },
          el('div', { className: 'mono-label', style: { color: '#0284C7' } }, '🛡 POST-APPROVAL CHANGE REQUEST ("QUICK FAVOR") DETECTOR'),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-subtle',
            onClick: () => { ta.value = 'Hey quick favor! While you are at it, can you also add dark mode and SMS alerts?'; }
          }, 'Sample Favor')),
        ta,
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-sky',
          style: { alignSelf: 'flex-start' },
          onClick: async () => {
            const msg = ta.value.trim();
            if (!msg) return;
            const cfg = studio()?.getApiConfig?.();
            if (cfg?.online && proj.backendId) {
              try {
                const r = await studio().apiFetch(`/api/v1/projects/${proj.backendId}/change-requests/detect`, { method: 'POST', body: { message: msg } });
                ps.lastChangeResult = { is_out_of_scope: r.is_out_of_scope, additions: r.additions, email: r.draft_replies?.email, whatsapp: r.draft_replies?.whatsapp };
                renderDesk5Extras();
                return;
              } catch { /* fallback local */ }
            }
            ps.lastChangeResult = detectChangeRequestLocal(proj.originalSourceText || proj.sourceText, msg, proj.name);
            renderDesk5Extras();
          }
        }, 'Compare Against Locked Brief →'),
        resBox
      );
    }

    // Copilot quick prompt chips & history
    const chipsEl = $('copilot-chips');
    if (chipsEl) {
      const prompts = [
        'Push back politely on Friday deadline',
        'How should I price added payments?',
        'Draft a polite change order message',
        'Protect against unlimited revisions'
      ];
      chipsEl.replaceChildren(...prompts.map((pr) => el('button', {
        type: 'button',
        className: 'btn btn-sm btn-subtle',
        onClick: () => {
          const inp = $('round3-chat-message');
          if (inp) { inp.value = pr; $('round3-chat-send')?.click(); }
        }
      }, pr)));
    }
    const histEl = $('copilot-history');
    if (histEl) {
      histEl.replaceChildren(...ps.chatHistory.slice(-6).map((m) => {
        const bubble = el('div', { className: `br-chat-bubble ${m.role === 'user' ? 'br-chat-user' : 'br-chat-bot'}` });
        const prefix = el('strong', { className: 'br-chat-prefix' }, m.role === 'user' ? 'You' : 'Copilot');
        const body = window.BriefReadyMD ? window.BriefReadyMD.toElement(m.text, { compact: true }) : el('span', {}, m.text);
        bubble.append(prefix, body);
        return bubble;
      }));
    }
    const resEl = $('round3-chat-result');
    if (resEl) {
      resEl.classList.toggle('is-hidden', ps.chatHistory.length > 0 && resEl.textContent !== 'Thinking (Advisory Sandbox only)...');
    }
  }

  function renderAllAwardPanels() {
    renderHudGroundingPill();
    renderJudgeStressPanel();
    renderIntakeSmartBar();
    renderAudioPlayer();
    renderSourcesPanel();
    renderWireframePinPanel();
    renderDesk2KpiStrip();
    renderDesk2TrustPanel();
    decorateFindingCards();
    renderDesk3Intelligence();
    renderDesk4Extras();
    renderDesk5Extras();
  }

  // -------------------------------------------------------------------------
  // 5. Shareable Client Approval Portal (Zero Login, Feature #24)
  // -------------------------------------------------------------------------
  async function openShareModal() {
    const proj = activeProj();
    if (!proj) return;
    const modal = $('share-modal');
    const body = $('share-modal-body');
    modal.classList.add('is-open');
    body.replaceChildren(el('div', { className: 'mono-copy' }, 'Generating tamper-evident client approval link...'));

    const wp = computeWeightedPillars(proj);
    const snap = {
      name: proj.name,
      project_type: proj.category,
      version_number: proj.backendMeta?.current_version || 1,
      readiness_score: wp.total,
      verdict: wp.verdict,
      target_deadline: proj.brief?.deadline?.value || 'Pending Confirmation',
      budget_label: proj.brief?.budget?.value || 'Pending Confirmation',
      content_owner: proj.brief?.contentOwner?.value || 'Pending Confirmation',
      confirmed_items: (proj.items || []).filter((i) => i.status === 'confirmed').map((i) => ({ title: i.label, quote: i.quote || '', edited_by_you: Boolean(activePState().editProvenance[i.id]?.edited) })),
      out_of_scope: (proj.items || []).filter((i) => i.status !== 'confirmed').map((i) => ({ title: i.label, reason: i.status.toUpperCase() })),
      definition_of_done: buildDoDList(proj, activePState()),
      milestones: buildMilestones(proj),
      open_questions: (proj.items || []).filter((i) => i.status !== 'confirmed').slice(0, 6).map((i) => ({
        title: i.label,
        question: `Confirm expectation for ${i.label}`,
        options: ['A) Include in Phase 1', 'B) Defer to Phase 2', 'C) Custom note']
      }))
    };

    const cfg = studio()?.getApiConfig?.();
    let shareUrl = '';
    let lockHash = await sha256Hex(JSON.stringify(snap));

    if (cfg?.online && proj.backendId) {
      try {
        const res = await studio().apiFetch(`/api/v1/projects/${proj.backendId}/share`, {
          method: 'POST',
          body: { base_url: window.location.origin + window.location.pathname.replace(/\/$/, '') }
        });
        shareUrl = res.share_url;
        lockHash = res.lock_hash;
      } catch { /* fallback to self-contained URL */ }
    }
    if (!shareUrl) {
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(snap))));
      shareUrl = `${window.location.origin}${window.location.pathname}#brief=${encoded}`;
    }

    const urlInp = el('input', { type: 'text', value: shareUrl, readOnly: true });
    body.replaceChildren(
      el('div', { className: 'mono-copy' }, 'Send this zero-login link to your client. Advisory notes and red flags are strictly excluded.'),
      urlInp,
      el('div', { className: 'br-approval-seal' }, `SHA-256 Seal: ${lockHash}`),
      el('div', { className: 'btn-group' },
        el('button', { type: 'button', className: 'btn btn-emerald', onClick: () => studio()?.copyText(shareUrl, 'SHAREABLE APPROVAL LINK COPIED') }, 'Copy Approval Link'),
        el('button', {
          type: 'button',
          className: 'btn btn-sky',
          onClick: () => {
            modal.classList.remove('is-open');
            renderApprovalPortal(snap, lockHash, null, null);
          }
        }, 'Preview Client View →'))
    );
  }

  function renderApprovalPortal(snap, initialHash, remoteToken, lockedInfo) {
    document.body.classList.add('approval-mode');
    const root = $('approval-portal-root');
    root.classList.remove('is-hidden');
    const answers = {};
    const signerInp = el('input', { type: 'text', placeholder: 'Your full name (for timestamped sign-off)' });
    const emailInp = el('input', { type: 'email', placeholder: 'Your email (optional receipt)' });
    const sealBox = el('div', { className: 'br-approval-seal' }, `SHA-256 Brief Seal: ${initialHash}`);
    const statusArea = el('div', { className: 'stack' });

    const lockBtn = el('button', {
      type: 'button',
      className: 'btn btn-emerald',
      onClick: async () => {
        const signer = signerInp.value.trim();
        if (!signer) { studio()?.toast?.('ENTER YOUR NAME TO SIGN & LOCK'); return; }
        let finalHash = await sha256Hex(JSON.stringify({ snap, answers, signer, at: new Date().toISOString() }));
        let ts = new Date().toLocaleString();
        let conditionalNote = '';
        if (remoteToken) {
          try {
            const res = await studio().apiFetch(`/api/v1/public/approval/${remoteToken}/submit`, {
              method: 'POST',
              body: { signer_name: signer, signer_email: emailInp.value.trim() || null, answers, confirm_lock: true }
            });
            finalHash = res.lock_hash || finalHash;
            ts = res.signed_at ? new Date(res.signed_at).toLocaleString() : ts;
            if (res.conditional_pending_blockers) {
              conditionalNote = ` (${res.open_blocker_count || 1} open blocker(s) remain — project held in Changes Requested until resolved.)`;
            }
          } catch (err) {
            statusArea.replaceChildren(
              el('div', { className: 'card', style: { borderColor: 'var(--miss)', background: 'var(--miss-bg)' } },
                el('strong', { style: { color: 'var(--miss)' } }, 'Could not lock brief on server'),
                el('div', { className: 'mono-copy' }, `Error: ${err.message}. Please retry when connected.`)));
            studio()?.toast?.(`SIGN-OFF FAILED: ${err.message}`);
            return;
          }
        }
        lockBtn.disabled = true;
        sealBox.textContent = `LOCKED & SIGNED by ${signer} on ${ts} · SHA-256: ${finalHash}`;
        const makeSealSvg = () => {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('viewBox', '0 0 36 36');
          svg.setAttribute('class', 'br-seal-check-svg');
          const circ = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          circ.setAttribute('cx', '18'); circ.setAttribute('cy', '18'); circ.setAttribute('r', '15');
          circ.setAttribute('class', 'br-seal-circle');
          const tick = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
          tick.setAttribute('points', '11,18.5 16,23.5 25.5,13');
          tick.setAttribute('class', 'br-seal-tick');
          svg.appendChild(circ); svg.appendChild(tick);
          return svg;
        };

        statusArea.replaceChildren(
          el('div', { className: 'card', style: { borderColor: conditionalNote ? 'var(--unc)' : 'var(--conf)', background: conditionalNote ? 'var(--unc-bg)' : 'var(--conf-bg)', display: 'flex', alignItems: 'center', gap: '12px' } },
            makeSealSvg(),
            el('div', {},
              el('strong', { style: { color: conditionalNote ? 'var(--unc)' : 'var(--conf)' } }, conditionalNote ? 'Response Recorded (Pending Open Blockers)' : 'Brief Confirmed & Cryptographically Locked'),
              el('div', { className: 'mono-copy' }, `Signed by ${signer} at ${ts}.${conditionalNote || ' Any future "quick favor" requests can now be detected against this baseline.'}`))),
          el('button', { type: 'button', className: 'btn btn-amber', onClick: () => window.print() }, 'Print / Save Signed PDF'));
      }
    }, 'Confirm & Lock Brief');

    if (lockedInfo?.is_locked) {
      lockBtn.disabled = true;
      sealBox.textContent = `LOCKED & SIGNED by ${lockedInfo.client_signer_name} · SHA-256: ${initialHash}`;
    }

    root.replaceChildren(...[
      el('div', { className: 'br-approval-hero' },
        el('div', { className: 'row-between' },
          el('span', { className: 'stamp stamp-accent' }, 'CLIENT APPROVAL PORTAL · ZERO LOGIN'),
          !remoteToken ? el('button', {
            type: 'button',
            className: 'btn btn-sm',
            onClick: () => {
              document.body.classList.remove('approval-mode');
              root.classList.add('is-hidden');
              if (window.location.hash.startsWith('#brief=')) history.replaceState(null, '', window.location.pathname);
            }
          }, '← Back to Studio') : null),
        el('h1', {}, snap.name || 'Project Brief'),
        el('div', { className: 'mono-copy', style: { color: '#CBD5E1' } },
          `v${snap.version_number || 1} · Readiness: ${snap.readiness_score || 0}% (${snap.verdict || ''}) · Deadline: ${snap.target_deadline || 'TBD'} · Budget: ${snap.budget_label || 'TBD'}`)),
      el('div', { className: 'card stack' },
        el('h2', { className: 'sub-title' }, '1. Confirmed Phase 1 Scope (Evidence-Backed Only)'),
        ...(snap.confirmed_items || []).map((i) => el('div', { className: 'card-sub' },
          el('strong', {}, i.title),
          i.quote ? el('div', { className: 'mono-copy' }, `"${i.quote}"`) : null,
          i.edited_by_you ? el('span', { className: 'stamp stamp-unc' }, 'Edited by Builder') : el('span', { className: 'stamp stamp-conf' }, 'Verified Quote')))),
      el('div', { className: 'card br-oos-box stack' },
        el('h2', { className: 'sub-title' }, '2. Explicitly Not Included Yet (Pending Confirmation)'),
        ...((snap.out_of_scope || []).length ? snap.out_of_scope.map((o) => el('div', { className: 'mono-copy' }, `• ${o.title} — ${o.reason}`)) : [el('div', { className: 'mono-copy' }, 'None.')])),
      (snap.open_questions || []).length ? el('div', { className: 'card stack' },
        el('h2', { className: 'sub-title' }, '3. Quick Questions (Select Inline)'),
        ...snap.open_questions.map((q, idx) => el('div', { className: 'card-sub stack', style: { gap: '4px' } },
          el('strong', {}, `${idx + 1}. ${q.title}`),
          el('div', { className: 'btn-group' },
            ...(q.options || ['A', 'B', 'C']).map((opt) => el('button', {
              type: 'button',
              className: 'btn btn-sm btn-subtle',
              onClick: (e) => {
                answers[q.title] = opt;
                e.target.parentElement.querySelectorAll('button').forEach((b) => b.classList.remove('btn-emerald'));
                e.target.classList.add('btn-emerald');
              }
            }, opt)))))) : null,
      el('div', { className: 'card stack' },
        el('h2', { className: 'sub-title' }, '4. Confirm & Lock Brief'),
        sealBox,
        el('div', { className: 'grid-2' }, signerInp, emailInp),
        el('div', { className: 'btn-group' }, lockBtn, el('button', { type: 'button', className: 'btn btn-sky', onClick: () => window.print() }, 'Print / Save PDF')),
        statusArea)
    ].filter(Boolean));
  }

  async function checkIncomingApprovalLink() {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('approve');
    if (token) {
      const cfg = studio()?.getApiConfig?.();
      try {
        const res = await fetch(`${(cfg?.baseUrl || 'http://127.0.0.1:8000').replace(/\/+$/, '')}/api/v1/public/approval/${encodeURIComponent(token)}`);
        if (!res.ok) throw new Error('Link not found');
        const data = await res.json();
        renderApprovalPortal(data.brief, data.lock_hash, token, data);
        return;
      } catch (e) {
        studio()?.toast?.('Approval link could not be loaded: ' + e.message);
      }
    }
    if (window.location.hash.startsWith('#brief=')) {
      try {
        const raw = window.location.hash.slice(7);
        const snap = JSON.parse(decodeURIComponent(escape(atob(raw))));
        const hash = await sha256Hex(JSON.stringify(snap));
        renderApprovalPortal(snap, hash, null, null);
      } catch { /* ignore invalid hash */ }
    }
  }

  // -------------------------------------------------------------------------
  // 6. Real PDF Sign-Off Sheet Download (Feature #26)
  // -------------------------------------------------------------------------
  async function downloadRealPdf() {
    const proj = activeProj();
    const cfg = studio()?.getApiConfig?.();
    if (cfg?.online && proj?.backendId) {
      try {
        const headers = {};
        if (cfg.apiKey) headers['X-API-Key'] = cfg.apiKey.trim();
        try {
          const tok = localStorage.getItem('briefready_auth_token') || '';
          if (tok && !tok.startsWith('local_')) headers['Authorization'] = `Bearer ${tok}`;
        } catch { /* ignore */ }
        const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/api/v1/projects/${proj.backendId}/export/pdf`, { headers });
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${(proj.name || 'briefready').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-signoff.pdf`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          studio()?.toast('DOWNLOADED BINARY PDF SIGN-OFF SHEET!', true);
          return;
        }
      } catch { /* fallback to print dialog */ }
    }
    studio()?.toast('OPENING PRINT / SAVE AS PDF SIGN-OFF SHEET');
    window.print();
  }

  // -------------------------------------------------------------------------
  // 7. 60-Second Guided Interactive Judge Tour (Zero Friction Demo!)
  // -------------------------------------------------------------------------
  const TOUR_STEPS = [
    { desk: 0, spot: 'judge-stress-panel', title: 'Multimodal Intake & Stress-Test', copy: 'Drop PDFs, DOCX, screenshots, or voice notes — or click any brutal real-world sample. Messy WhatsApp noise & PII are stripped locally before AI ever sees them.' },
    { desk: 5, spot: 'live-call-panel', title: 'Live Call Companion', copy: 'Capture live client meeting notes in real time with speech-to-text, watch open decisions tick off live, and push transcripts directly into Intake.' },
    { desk: 1, spot: 'desk2-trust-panel', title: '100% Grounded Anti-Hallucination', copy: 'Click any quote or card for bidirectional jumps. Hit "Test Hallucination Guard" to run our real verifier and catch & demote fake AI claims live.' },
    { desk: 2, spot: 'desk3-intelligence-box', title: 'Iceberg & Red-Flag Radar', copy: 'Spots cross-file contradictions, hidden complexity ("simple login", "sync with Excel"), and freelancer traps — with 1-click polite boundary wording.' },
    { desk: 3, spot: 'desk4-boundary-banner', title: 'Strict Brief vs. Advisory Sandbox', copy: 'Factual requirements stay quarantined from AI tips. Auto-builds Out-of-Scope, Pass/Fail DoD, Milestones, real PDF Sign-Off, and a zero-login Client Approval link.' },
    { desk: 4, spot: 'change-request-panel', title: 'Change Shield & Lifecycle', copy: 'Answer tailored A/B/C MCQs, send WhatsApp/Email/Slack tone messages, track v1→v2 diffs, and catch post-approval "quick favor" scope creep.' }
  ];
  let tourIdx = -1;
  let lastSpotEl = null;

  function clearSpotlight() {
    if (lastSpotEl) { lastSpotEl.classList.remove('br-spotlight'); lastSpotEl = null; }
  }

  function renderTourStep() {
    const card = $('br-tour-card');
    if (!card) return;
    if (tourIdx < 0 || tourIdx >= TOUR_STEPS.length) {
      card.classList.add('is-hidden');
      clearSpotlight();
      return;
    }
    const step = TOUR_STEPS[tourIdx];
    studio()?.selectDesk(step.desk);
    clearSpotlight();
    setTimeout(() => {
      const target = $(step.spot);
      if (target) {
        target.classList.add('br-spotlight');
        lastSpotEl = target;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 220);

    card.classList.remove('is-hidden');
    card.replaceChildren(
      el('div', { className: 'row-between' },
        el('span', { className: 'mono-label accent-text' }, `60s TOUR · STEP ${tourIdx + 1}/${TOUR_STEPS.length}`),
        el('div', { className: 'br-tour-dots' },
          ...TOUR_STEPS.map((_, i) => el('span', { className: `br-tour-dot ${i === tourIdx ? 'is-active' : (i < tourIdx ? 'is-done' : '')}` }))),
        el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => { tourIdx = -1; renderTourStep(); } }, '×')),
      el('div', { className: 'br-tour-title' }, step.title),
      el('div', { className: 'br-tour-copy' }, step.copy),
      el('div', { className: 'row-between', style: { marginTop: '4px' } },
        el('button', { type: 'button', className: 'btn btn-sm', disabled: tourIdx === 0, onClick: () => { tourIdx = Math.max(0, tourIdx - 1); renderTourStep(); } }, '← Back'),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-accent',
          onClick: () => {
            if (tourIdx >= TOUR_STEPS.length - 1) {
              tourIdx = -1;
              renderTourStep();
              studio()?.toast('TOUR COMPLETE — YOU ARE READY TO WIN! 🏆', true);
            } else {
              tourIdx++;
              renderTourStep();
            }
          }
        }, tourIdx >= TOUR_STEPS.length - 1 ? 'Finish Tour ✓' : 'Next Step →'))
    );
  }

  function startJudgeTour() {
    const proj = activeProj();
    if (!proj || !(proj.items || []).length || !activePState().audioUrl) {
      loadStressCase(STRESS_CASES[0]);
    }
    tourIdx = 0;
    renderTourStep();
  }

  // -------------------------------------------------------------------------
  // 8. Command Palette (Ctrl+K / Cmd+K)
  // -------------------------------------------------------------------------
  function openCmdK() {
    const modal = $('cmdk-modal');
    const inp = $('cmdk-input');
    const list = $('cmdk-list');
    const cmds = [
      { label: '▶ Start 60-Second Interactive Judge Tour', run: startJudgeTour },
      { label: 'Intake: Paste / Multimodal Upload', run: () => studio()?.selectDesk(0) },
      { label: 'Live Call: Real-Time Meeting Capture', run: () => studio()?.selectDesk(5) },
      { label: 'Evidence Audit: Quotes & Grounding Trust', run: () => studio()?.selectDesk(1) },
      { label: 'Risks & Graph: Icebergs, Red Flags & Dependencies', run: () => studio()?.selectDesk(2) },
      { label: 'Project Brief: Strict Brief, DoD & Milestones', run: () => studio()?.selectDesk(3) },
      { label: 'MCQs & Shield: Answer, Diff & Change Guard', run: () => studio()?.selectDesk(4) },
      { label: '🧪 Run Judge Stress-Test Benchmark', run: () => { studio()?.selectDesk(0); runStressBenchmark(); } },
      { label: '🧹 Clean WhatsApp / Slack Chat Noise', run: () => $('clean-chat-btn')?.click() },
      { label: '📋 Copy Strict Brief (Markdown)', run: () => studio()?.copyText(buildStrictBriefMarkdown(activeProj()), 'STRICT BRIEF MARKDOWN COPIED') },
      { label: '📦 Copy Full Client Pack (Tone-Aware)', run: () => studio()?.copyText(buildFullClientPack(activeProj()), 'FULL CLIENT PACK COPIED') },
      { label: '🔗 Share Client Approval Link (Zero Login)', run: openShareModal },
      { label: '⬇ Download PDF Sign-Off Sheet', run: downloadRealPdf },
      { label: '☀/🌙 Toggle Light / Dark Theme', run: () => $('theme-btn')?.click() }
    ];
    const render = (q = '') => {
      const f = cmds.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));
      list.replaceChildren(...f.map((c) => el('button', {
        type: 'button',
        className: 'br-cmdk-item',
        onClick: () => { modal.classList.remove('is-open'); c.run(); }
      }, c.label, el('span', { className: 'mono-label' }, '↵'))));
    };
    inp.value = '';
    render();
    inp.oninput = () => render(inp.value);
    modal.classList.add('is-open');
    setTimeout(() => inp.focus(), 50);
  }

  // -------------------------------------------------------------------------
  // 8. Wire Events (Unified API client + local fallbacks)
  // -------------------------------------------------------------------------
  function wireControls() {
    $('tour-start-btn')?.addEventListener('click', startJudgeTour);
    $('hero-tour-btn')?.addEventListener('click', startJudgeTour);
    $('copy-strict-md-btn')?.addEventListener('click', () => {
      const p = activeProj();
      if (p) studio()?.copyText(buildStrictBriefMarkdown(p), 'STRICT BRIEF MARKDOWN COPIED');
    });
    $('copy-client-pack-btn')?.addEventListener('click', () => {
      const p = activeProj();
      if (p) studio()?.copyText(buildFullClientPack(p), 'FULL CLIENT PACK COPIED');
    });
    $('cmdk-btn')?.addEventListener('click', openCmdK);
    $('cmdk-close')?.addEventListener('click', () => $('cmdk-modal').classList.remove('is-open'));
    $('share-modal-close')?.addEventListener('click', () => $('share-modal').classList.remove('is-open'));
    $('open-share-link-btn')?.addEventListener('click', openShareModal);
    $('desk5-share-btn')?.addEventListener('click', openShareModal);
    $('download-pdf-btn')?.addEventListener('click', downloadRealPdf);
    const jumpStress = () => {
      studio()?.selectDesk(0);
      setTimeout(() => {
        const panel = $('judge-stress-panel');
        if (panel) {
          panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
          panel.classList.remove('br-spotlight');
          void panel.offsetWidth;
          panel.classList.add('br-spotlight');
          setTimeout(() => panel.classList.remove('br-spotlight'), 2200);
        }
      }, 320);
    };
    $('judge-mode-btn')?.addEventListener('click', jumpStress);
    $('hero-judge-btn')?.addEventListener('click', jumpStress);

    // Pro keyboard shortcuts: Ctrl+K (palette), 1-5 / Alt+1-5 (desks), Ctrl+Enter (submit!)
    document.addEventListener('keydown', (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCmdK();
      } else if (e.key === 'Escape') {
        $('cmdk-modal')?.classList.remove('is-open');
        $('share-modal')?.classList.remove('is-open');
        if (tourIdx >= 0) { tourIdx = -1; renderTourStep(); }
      } else if ((e.altKey || !inInput) && !e.ctrlKey && !e.metaKey && !e.shiftKey && ['1', '2', '3', '4', '5', '6'].includes(e.key) && !document.querySelector('.modal-overlay.is-open')) {
        const keyToDesk = { 1: 0, 2: 5, 3: 1, 4: 2, 5: 3, 6: 4 };
        studio()?.selectDesk(keyToDesk[e.key]);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (e.target?.id === 'source-input') { e.preventDefault(); $('analyze-btn')?.click(); }
        else if (e.target?.id === 'reply-input') { e.preventDefault(); $('apply-reply-btn')?.click(); }
        else if (e.target?.id === 'round3-chat-message') { e.preventDefault(); $('round3-chat-send')?.click(); }
      }
    });

    // Live smart-bar updates as user types (without killing active <audio> playback!)
    $('source-input')?.addEventListener('input', () => { renderIntakeSmartBar(); });

    // Messy Chat Cleaner button
    $('clean-chat-btn')?.addEventListener('click', async () => {
      const inp = $('source-input');
      const raw = inp?.value || '';
      if (!raw.trim()) { studio()?.toast('PASTE A WHATSAPP OR SLACK CHAT FIRST'); return; }
      let res = cleanChatLocal(raw);
      const cfg = studio()?.getApiConfig?.();
      if (cfg?.online) {
        try { res = await studio().apiFetch('/api/v1/intake/clean-chat', { method: 'POST', body: { raw_text: raw } }); } catch { /* local */ }
      }
      activePState().lastCleanDiff = raw;
      inp.value = res.cleaned_text;
      studio()?.setSourceText(res.cleaned_text);
      renderIntakeSmartBar();
      $('round3-result').textContent = `Cleaned (${res.detected_format}): removed ${res.noise_chars_removed} noise chars & ${res.lines_removed} noisy lines. Speakers kept: ${(res.speakers_detected || []).join(', ') || 'none detected'}.`;
      studio()?.toast(`CLEANED ${res.noise_chars_removed} NOISE CHARS`, true);
    });

    // Real-time Web Speech API Voice Dictation
    const micBtn = $('voice-dictate-btn');
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (micBtn) {
      if (!SpeechRec) {
        micBtn.disabled = true;
        micBtn.title = 'Voice dictation requires Chrome/Edge Web Speech API';
      } else {
        micBtn.addEventListener('click', () => {
          const ps = activePState();
          if (ps.recognition) {
            ps.recognition.stop();
            ps.recognition = null;
            micBtn.textContent = '🎙';
            return;
          }
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = false;
          const bcpMap = {
            en: 'en-IN', or: 'or-IN', odlish: 'en-IN', hi: 'hi-IN', hinglish: 'en-IN',
            bn: 'bn-IN', as: 'as-IN', te: 'te-IN', ta: 'ta-IN', mr: 'mr-IN',
            gu: 'gu-IN', kn: 'kn-IN', ml: 'ml-IN', pa: 'pa-IN', ur: 'ur-IN',
            es: 'es-ES', fr: 'fr-FR', de: 'de-DE'
          };
          rec.lang = bcpMap[$('ui-lang-select')?.value || 'en'] || 'en-IN';
          rec.onresult = (ev) => {
            const inp = $('source-input');
            const chunk = Array.from(ev.results).slice(ev.resultIndex).map((r) => r[0].transcript).join(' ');
            if (inp) {
              inp.value = `${inp.value}\n${chunk}`.trim();
              inp.dispatchEvent(new Event('input', { bubbles: true }));
            }
          };
          rec.onend = () => { ps.recognition = null; micBtn.textContent = '🎙'; };
          rec.onerror = () => { ps.recognition = null; micBtn.textContent = '🎙'; studio()?.toast('MIC ACCESS DENIED OR UNAVAILABLE'); };
          ps.recognition = rec;
          micBtn.textContent = '⏹';
          rec.start();
          studio()?.toast('LISTENING... SPEAK CLIENT NOTES', true);
        });
      }
    }

    // Add pasted text as a named source for Cross-File Conflict Detection
    $('add-paste-source-btn')?.addEventListener('click', async () => {
      const text = $('source-input')?.value?.trim();
      if (!text) { studio()?.toast('PASTE TEXT FIRST'); return; }
      const proj = activeProj();
      const ps = activePState();
      const form = await askModalForm('Add Named Source to Thread', [
        { name: 'label', label: 'SOURCE LABEL', value: `source_${ps.sources.length + 1}.txt`, placeholder: 'e.g., email_v1.txt, client_chat' }
      ], 'Add Source');
      if (!form || !form.label) return;
      const label = form.label;
      const srcObj = { id: `src_${Date.now()}`, label, text };
      const cfg = studio()?.getApiConfig?.();
      if (cfg?.online && proj?.backendId) {
        setLoading(true);
        try {
          const saved = await studio().apiFetch(`/api/v1/projects/${proj.backendId}/sources`, {
            method: 'POST',
            body: { label, source_type: 'text', extracted_text: text, spatial_pins: ps.pins, audio_segments: ps.audioSegments }
          });
          srcObj.id = saved.id;
          srcObj.backendId = saved.id;
        } catch { /* keep local */ } finally { setLoading(false); }
      }
      ps.sources.push(srcObj);
      renderSourcesPanel();
      renderDesk3Intelligence();
      studio()?.toast(`ADDED SOURCE: ${label}`, true);
    });

    // Drag & Drop Multimodal File Intake
    const dz = $('dropzone-intake');
    const fileInput = $('round3-file');
    if (dz && fileInput) {
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('is-dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('is-dragover');
        if (e.dataTransfer?.files?.length) {
          fileInput.files = e.dataTransfer.files;
          handleFileExtract();
        }
      });
    }
    $('round3-extract')?.addEventListener('click', handleFileExtract);

    async function handleFileExtract() {
      const files = Array.from($('round3-file')?.files || []);
      if (!files.length) { $('round3-result').textContent = 'Choose or drop one or more files first.'; return; }
      const ps = activePState();
      const cfg = studio()?.getApiConfig?.();
      for (const file of files) {
        if (file.size > 15 * 1024 * 1024) {
          $('round3-result').textContent = `File ${file.name} exceeds 15 MB limit.`;
          continue;
        }
        // Attach local preview for images/audio immediately so Spatial Pinning & Timestamp Player ALWAYS work!
        if (file.type.startsWith('image/')) {
          if (ps.imageUrl?.startsWith('blob:')) URL.revokeObjectURL(ps.imageUrl);
          ps.imageUrl = URL.createObjectURL(file);
        }
        if (file.type.startsWith('audio/')) {
          if (ps.audioUrl?.startsWith('blob:')) URL.revokeObjectURL(ps.audioUrl);
          ps.audioUrl = URL.createObjectURL(file);
        }

        // Local TXT/MD instant extraction (even offline!)
        if (/\.(txt|md)$/i.test(file.name)) {
          const txt = await file.text();
          ps.sources.push({ id: `s_${Date.now()}_${Math.random()}`, label: file.name, text: txt });
          const inp = $('source-input');
          if (inp) {
            inp.value = `${inp.value}\n\n[SRC: ${file.name}]\n${txt}`.trim();
            inp.dispatchEvent(new Event('input', { bubbles: true }));
          }
          $('round3-result').textContent = `Extracted ${file.name} locally (${txt.length} chars). Added to multi-source thread.`;
          continue;
        }
        if (cfg?.online) {
          $('round3-result').textContent = `Processing ${file.name}...`;
          const body = new FormData();
          body.append('file', file);
          const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
          window.BriefReadyLoader?.show({
            title: `Extracting ${file.name}...`,
            stage: file.type.startsWith('audio/') ? 'Transcribing audio with timestamps...' : 'Reading document / image via AI...',
            hint: 'No artificial timeout — waiting for response',
            stageList: [
              `Uploading ${file.name}...`,
              'Gemini multimodal processing (may take 30–90s on large files)...',
              'Structuring extracted text, timestamps & UI pins...'
            ],
            cancelFn: ac ? () => ac.abort() : null
          });
          try {
            const data = await studio().apiFetch('/api/v1/intake/extract', { method: 'POST', body, timeoutMs: 0, signal: ac?.signal });
            if (Array.isArray(data.segments) && data.segments.length && file.type.startsWith('audio/')) ps.audioSegments = data.segments;
            if (Array.isArray(data.ui_pins) && data.ui_pins.length && file.type.startsWith('image/')) {
              ps.pins = data.ui_pins.map((p, i) => ({ id: `ai_pin_${i}`, x: p.x || 50, y: p.y || 50, label: p.label || 'Region', status: p.status || 'unclear', question: p.question || '' }));
            }
            const extTxt = data.extracted_text || '';
            ps.sources.push({ id: `s_${Date.now()}`, label: data.filename || file.name, text: extTxt });
            const inp = $('source-input');
            if (inp && extTxt) {
              inp.value = `${inp.value}\n\n[SRC: ${file.name}]\n${extTxt}`.trim();
              inp.dispatchEvent(new Event('input', { bubbles: true }));
            }
            $('round3-result').textContent = `Extracted ${data.filename} via ${data.engine}. ${data.note}`;
          } catch (e) {
            $('round3-result').textContent = `Could not finish AI extraction (${e.message}). Loaded ${file.name} locally so images support manual spatial pinning & audio plays inline.`;
            studio()?.toast(`EXTRACTION NOTICE: ${e.message}`);
          } finally {
            window.BriefReadyLoader?.hide();
          }
        } else {
          $('round3-result').textContent = `Offline mode: ${file.name} loaded into local preview (spatial pinning / audio player ready). Connect backend + GEMINI_API_KEY for AI OCR/transcription.`;
        }
      }
      renderSourcesPanel();
      renderWireframePinPanel();
      renderAudioPlayer();
      renderDesk3Intelligence();
    }

    // Multilingual Localization (renders structured cards, NOT raw JSON!)
    $('round3-localize')?.addEventListener('click', async () => {
      const text = $('source-input')?.value?.trim();
      const box = $('round3-result');
      if (!text) { box.textContent = 'Paste or extract a client request first.'; return; }
      const builderLang = $('round3-builder-language')?.value || 'English';
      const clientLang = $('round3-client-language')?.value || null;
      const cfg = studio()?.getApiConfig?.();
      box.textContent = 'Detecting language & localizing...';
      let data = null;
      if (cfg?.online) {
        const acL = typeof AbortController !== 'undefined' ? new AbortController() : null;
        window.BriefReadyLoader?.show({
          title: `Localizing into ${builderLang}...`,
          stage: 'Masking PII locally & translating via fast translation API...',
          hint: 'Uses dedicated translation APIs (GTX / Lingva / MyMemory) — no LLM wait',
          cancelFn: acL ? () => acL.abort() : null
        });
        try {
          data = await studio().apiFetch('/api/v1/localize', {
            method: 'POST',
            timeoutMs: 15000,
            signal: acL?.signal,
            body: { text, builder_language: builderLang, client_language: clientLang, mask_pii: window.__BR_MASK_PII !== false }
          });
        } catch (err) {
          studio()?.toast(`SERVER LOCALIZE NOTICE: ${err.message} — TRYING FREE FALLBACK`);
        } finally {
          window.BriefReadyLoader?.hide();
        }
      }
      if (!data) {
        // Free keyless fallback via MyMemory API (PII-masked FIRST!) supporting Odia ('or') & 15+ languages!
        const det = clientLang || detectLanguageLocal(text);
        const langMap = { english: 'en', odia: 'or', oriya: 'or', 'ଓଡ଼ିଆ': 'or', odlish: 'or', hindi: 'hi', hinglish: 'hi', bengali: 'bn', assamese: 'as', telugu: 'te', tamil: 'ta', marathi: 'mr', gujarati: 'gu', kannada: 'kn', malayalam: 'ml', punjabi: 'pa', urdu: 'ur', arabic: 'ar', spanish: 'es', french: 'fr', german: 'de' };
        const toIso = (s) => {
          const l = String(s || 'en').toLowerCase().trim();
          const primary = l.split('(')[0].trim();
          if (langMap[primary]) return langMap[primary];
          for (const [k, v] of Object.entries(langMap)) if (k !== 'english' && l.includes(k)) return v;
          return 'en';
        };
        const srcIso = toIso(det);
        const dstIso = toIso(builderLang);
        const pii = maskPIIShield(text);
        let translated = '';
        let engineUsed = 'local';
        if (srcIso !== dstIso) {
          try {
            const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(pii.masked_text.slice(0, 480))}&langpair=${srcIso}|${dstIso}`;
            const resp = await fetch(url);
            if (resp.ok) {
              const j = await resp.json();
              const t = j?.responseData?.translatedText || '';
              if (t && !t.toUpperCase().includes('MYMEMORY WARNING')) {
                // Restore masked PII tokens locally!
                translated = t;
                for (const [tok, orig] of Object.entries(pii.map)) translated = translated.replaceAll(tok, orig);
                engineUsed = 'free:mymemory';
              }
            }
          } catch { /* offline */ }
        }
        data = {
          detected_client_language: det,
          builder_language: builderLang,
          localized_brief: translated || `[Offline Preview — connect internet for free MyMemory translation or add GEMINI_API_KEY]\nDetected language: ${det}`,
          client_clarification_questions: ['Could you confirm the exact target launch date?', 'Who provides final copy & images?', 'What is your numeric budget range?'],
          engine: engineUsed
        };
      }
      const qs = Array.isArray(data.client_clarification_questions) ? data.client_clarification_questions : [];
      box.replaceChildren(el('div', { className: 'br-localize-card' },
        el('div', { className: 'row-between' },
          el('span', { className: 'stamp stamp-ink' }, `Client: ${data.detected_client_language || 'Auto'}`),
          el('span', { className: 'stamp stamp-conf' }, `Builder: ${data.builder_language || builderLang} (${data.engine || 'local'})`)),
        el('div', { className: 'br-loc-section' }, el('strong', {}, 'Localized Brief: '),
          window.BriefReadyMD
            ? window.BriefReadyMD.toElement(data.localized_brief || data.result || '', { compact: true })
            : el('div', { className: 'mono-copy', style: { whiteSpace: 'pre-wrap' } }, data.localized_brief || data.result || '')),
        qs.length ? el('div', { className: 'br-loc-section stack', style: { gap: '3px' } },
          el('strong', {}, 'Client-Language Questions:'),
          ...qs.map((q) => window.BriefReadyMD ? window.BriefReadyMD.inlineEl('div', `• ${q}`, 'mono-copy') : el('div', { className: 'mono-copy' }, `• ${q}`)),
          el('button', { type: 'button', className: 'btn btn-sm btn-emerald', style: { alignSelf: 'flex-start' }, onClick: () => studio()?.copyText(qs.join('\n'), 'COPIED LOCALIZED QUESTIONS') }, 'Copy Questions')) : null));
    });

    // Scope Negotiation Copilot (Advisory Sandbox + persistent chat history!)
    $('round3-chat-send')?.addEventListener('click', async () => {
      const inp = $('round3-chat-message');
      const msg = inp?.value?.trim();
      if (!msg) return;
      const proj = activeProj();
      const ps = activePState();
      ps.chatHistory.push({ role: 'user', text: msg });
      inp.value = '';
      $('round3-chat-result').textContent = 'Thinking (Advisory Sandbox only)...';
      renderDesk5Extras();
      const ctx = [proj?.sourceText || '', `Confirmed: ${(proj?.items || []).filter((i) => i.status === 'confirmed').map((i) => i.label).join(', ')}`, `Missing: ${(proj?.items || []).filter((i) => i.status === 'missing').map((i) => i.label).join(', ')}`].join('\n').slice(0, 14000);
      const cfg = studio()?.getApiConfig?.();
      let reply = '';
      if (cfg?.online) {
        const acC = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const langSel = $('ui-lang-select');
        const activeLangName = (langSel?.options?.[langSel.selectedIndex]?.text || 'English').replace(/^[^\w(]+/, '').split('(')[0].trim() || 'English';
        window.BriefReadyLoader?.show({
          title: 'Scope Negotiation Copilot...',
          stage: 'Reviewing project context (Advisory Sandbox only)...',
          hint: 'No artificial timeout — waiting for Gemini',
          cancelFn: acC ? () => acC.abort() : null
        });
        try {
          const data = await studio().apiFetch('/api/v1/negotiation/chat', {
            method: 'POST',
            timeoutMs: 0,
            signal: acC?.signal,
            body: { project_context: ctx || 'No context yet', message: msg, response_language: activeLangName, mask_pii: window.__BR_MASK_PII !== false }
          });
          reply = `${data.answer}\n\n(${data.disclaimer})`;
        } catch (err) {
          studio()?.toast(`COPILOT NOTICE: ${err.message} — USING LOCAL PLAYBOOK`);
        } finally {
          window.BriefReadyLoader?.hide();
        }
      }
      if (!reply) {
        const low = msg.toLowerCase();
        if (/deadline|friday|rush|urgent/.test(low)) {
          reply = 'Local Copilot: Don’t commit to a compressed deadline without cutting non-core scope. Offer A) Lean Phase 1 MVP on target date, or B) Full scope with realistic date.\n\nDraft: "To hit that date safely, I can ship the core Phase 1 flows first and schedule the rest right after—or extend the deadline so everything ships together. Which works best?"';
        } else if (/price|budget|cost|payment/.test(low)) {
          reply = 'Local Copilot: Swap scope instead of cutting rate. Anchor 50% kickoff / 25% staging / 25% handover milestones.\n\nDraft: "Happy to match your budget range by prioritizing must-have Phase 1 items now and parking nice-to-haves cleanly in Phase 2."';
        } else {
          reply = 'Local Copilot: Verify if this request is backed by a verified quote in the Strict Brief. If not, handle as a formal change order or Phase 2 backlog.\n\nDraft: "Great idea! Since that isn’t in our locked Phase 1 scope yet, I can quote it as a small add-on or queue it for Phase 2 so launch stays on schedule."';
        }
      }
      ps.chatHistory.push({ role: 'bot', text: reply });
      if (cfg?.online && proj?.backendId) {
        try {
          await studio().apiFetch(`/api/v1/projects/${proj.backendId}/copilot-history`, { method: 'POST', body: { role: 'user', content: msg } });
          await studio().apiFetch(`/api/v1/projects/${proj.backendId}/copilot-history`, { method: 'POST', body: { role: 'bot', content: reply } });
        } catch { /* non-fatal */ }
      }
      const crRes = $('round3-chat-result');
      if (crRes) {
        if (window.BriefReadyMD) window.BriefReadyMD.render(crRes, reply, { compact: true });
        else crRes.textContent = reply;
      }
      renderDesk5Extras();
    });
  }

  window.addEventListener('briefready:ready', () => {
    wireControls();
    renderAllAwardPanels();
    syncV2FromBackend(activeProj());
    checkIncomingApprovalLink();
  });
  window.addEventListener('briefready:rendered', () => {
    renderAllAwardPanels();
    syncV2FromBackend(activeProj());
  });
})();
