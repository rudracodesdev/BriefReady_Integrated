(() => {
  'use strict';

  const PRODUCT_NAME = 'BriefReady';
  const MAX_INPUT_LENGTH = 15000;
  const SCHEMA_VERSION = 3;
  const SAVE_KEY = 'briefready_studio_v3';
  const LEGACY_KEYS = ['briefready_hq_3d_v2', 'briefready_hq_3d_v1'];
  const THEME_KEY = 'briefready_theme_v1';

  const CATEGORY = Object.freeze({
    DELIVERABLE: 'DELIVERABLE',
    PAGES_SCOPE: 'PAGES_SCOPE',
    FEATURES: 'FEATURES',
    CONDITIONAL_SCOPE: 'CONDITIONAL_SCOPE',
    DEADLINE: 'DEADLINE',
    CONTENT_OWNER: 'CONTENT_OWNER',
    DEFINITION_OF_DONE: 'DEFINITION_OF_DONE',
    BUDGET: 'BUDGET',
    VAGUE_WORD: 'VAGUE_WORD'
  });

  const CATEGORY_LABELS = Object.freeze({
    [CATEGORY.DELIVERABLE]: 'Deliverable',
    [CATEGORY.PAGES_SCOPE]: 'Pages & Scope',
    [CATEGORY.FEATURES]: 'Features',
    [CATEGORY.CONDITIONAL_SCOPE]: 'Conditional Scope',
    [CATEGORY.DEADLINE]: 'Deadline',
    [CATEGORY.CONTENT_OWNER]: 'Content Owner',
    [CATEGORY.DEFINITION_OF_DONE]: 'Definition of Done',
    [CATEGORY.BUDGET]: 'Budget',
    [CATEGORY.VAGUE_WORD]: 'Vague Language'
  });

  const STATUS = Object.freeze({
    CONFIRMED: 'confirmed',
    UNCLEAR: 'unclear',
    MISSING: 'missing'
  });

  const BRIEF_FIELDS = Object.freeze([
    { key: 'summary', label: 'Summary / Deliverable', cat: CATEGORY.DELIVERABLE },
    { key: 'pages', label: 'Pages / Scope', cat: CATEGORY.PAGES_SCOPE },
    { key: 'features', label: 'Features', cat: CATEGORY.FEATURES },
    { key: 'budget', label: 'Budget', cat: CATEGORY.BUDGET },
    { key: 'contentOwner', label: 'Content Ownership', cat: CATEGORY.CONTENT_OWNER },
    { key: 'deadline', label: 'Timeline / Deadline', cat: CATEGORY.DEADLINE },
    { key: 'definitionOfDone', label: 'Definition of Done', cat: CATEGORY.DEFINITION_OF_DONE }
  ]);

  const VAGUE_DICT = Object.freeze([
    { w: 'modern', concept: 'visual_style', r: 'Subjective visual style without reference links.', c: 'Bold animated editorial site with custom graphics.', d: 'Clean standard layout using current spacing.' },
    { w: 'clean', concept: 'visual_style', r: 'Style preference without brand benchmarks.', c: 'Magazine-grade typography and custom photos.', d: 'Uncluttered layout with neutral palette.' },
    { w: 'professional', concept: 'visual_style', r: 'No tone or industry benchmark defined.', c: 'Enterprise design system and copywriting.', d: 'Consistent grid, contrast, and typography.' },
    { w: 'quickly', concept: 'timeline_urgency', r: 'Urgent wording with no calendar deadline.', c: 'Live within 3-5 business days.', d: 'Delivered in 2-4 weeks once content arrives.' },
    { w: 'asap', concept: 'timeline_urgency', r: 'No target launch date or milestone order.', c: 'Immediate start and delivery this week.', d: 'Scheduled in the next available sprint.' },
    { w: 'soon', concept: 'timeline_urgency', r: 'Open-ended schedule invites slippage.', c: 'Before the end of this month.', d: 'Within 4-6 weeks.' },
    { w: 'simple', concept: 'scope_complexity', r: 'Undefined scope—could be 1 page or 5 stripped pages.', c: 'Easy to use with full features intact.', d: 'Minimal static brochure with zero integrations.' },
    { w: 'user-friendly', concept: 'usability', r: 'Missing user roles and core task flows.', c: 'Zero-training workflows with onboarding.', d: 'Clear navigation and readable forms.' },
    { w: 'intuitive', concept: 'usability', r: 'Subjective usability claim without user flows.', c: 'Guided onboarding with zero learning curve.', d: 'Clean standard navigation.' },
    { w: 'mobile friendly', concept: 'responsiveness', r: 'No device matrix or breakpoint priority.', c: 'Native-like custom mobile app feel.', d: 'Standard responsive layout.' },
    { w: 'scalable', concept: 'architecture', r: 'No expected user load or traffic target.', c: 'Multi-region cloud architecture.', d: 'Standard single-server deployment.' },
    { w: 'seamless', concept: 'integration_ux', r: 'No integration or UX benchmark specified.', c: 'Custom animated transitions & SSO.', d: 'Standard API & page flow.' }
  ]);

  const SAMPLES = Object.freeze({
    proposal: 'Build a modern five-page website with login functionality. Finish quickly. We may add payments later.',
    medium: '[FAKE SAMPLE DATA] Hi, we need a website for our bakery with Home, Menu, and Contact pages plus an inquiry form. Budget is $2,500. Needs to look professional and user-friendly. Launch soon! Reach me at owner@sweetcrumb.invalid or +1 (555) 019-2834.',
    detailed: 'Project: B2B Consulting Site Redesign.\nPages (5): Home, About, Case Studies, Services, Contact.\nFeatures: Contact form with email notification, blog CMS, and newsletter signup.\nBudget: ₹1,80,000.\nDeadline: Launch by 15/06/2027.\nContent Owner: Our marketing team will provide all copy, brand guidelines, and photography.\nDefinition of Done: Deployed on Vercel, tested on mobile and desktop, analytics active.'
  });

  const MONTHS = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
    aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9,
    nov: 10, november: 10, dec: 11, december: 11
  };

  /* --------------------------------------------------------------------------
     PARSER, PII MASKING, DATES, BUDGETS & REPLY LOOP
     -------------------------------------------------------------------------- */
  function clampInput(text) {
    const s = typeof text === 'string' ? text : '';
    if (s.length <= MAX_INPUT_LENGTH) return { text: s, truncated: false };
    return { text: s.slice(0, MAX_INPUT_LENGTH), truncated: true };
  }

  function maskPII(text) {
    const src = typeof text === 'string' ? text : '';
    let maskedCount = 0;

    let next = src.replace(/\b(?:AIza[0-9A-Za-z_\-]{20,}|sk-[0-9A-Za-z_\-]{20,}|ghp_[0-9A-Za-z]{20,})\b/g, () => {
      maskedCount++;
      return '[SECRET REDACTED]';
    });

    next = next.replace(/(?<!\d)(?:\d{4}[\s\-]?){3}\d{4}(?!\d)/g, () => {
      maskedCount++;
      return '[CARD REDACTED]';
    });

    next = next.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, () => {
      maskedCount++;
      return '[EMAIL REDACTED]';
    });

    next = next.replace(/(?<![$₹€£A-Za-z0-9-])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?|\d{2,5}[\s.-])\d{3,5}[\s.-]?\d{3,5}(?!\d)/g, m => {
      const digits = m.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) return m;
      maskedCount++;
      return '[PHONE REDACTED]';
    });

    next = next.replace(/\b([A-Z][A-Za-z0-9&.'\-]{1,24}(?:\s+[A-Z][A-Za-z0-9&.'\-]{1,24}){0,2}\s+(?:Pvt\.?\s*Ltd\.?|Private\s+Limited|LLP|LLC|Inc\.?|Corp\.?|Ltd\.?|Technologies|Solutions|Advisory|Consulting|Ventures|Labs|Group|Studios?))\b/g, () => {
      maskedCount++;
      return '[COMPANY REDACTED]';
    });

    next = next.replace(/\b(I am|I'm|my name is)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})?)\b/g, (full, intro) => {
      maskedCount++;
      return `${intro} [NAME REDACTED]`;
    });

    return { text: next, maskedCount };
  }

  function classifyDate(dt, now) {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((dt.getTime() - startOfToday.getTime()) / 86400000);
    let urgency = 'ok';
    if (diffDays < 0) urgency = 'past';
    else if (diffDays <= 7) urgency = 'near';
    return {
      date: dt,
      iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
      diffDays,
      urgency
    };
  }

  function parseDateToken(str, now = new Date()) {
    if (!str) return null;
    const dmy = str.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
    if (dmy) {
      const day = Number(dmy[1]);
      const month = Number(dmy[2]) - 1;
      let year = Number(dmy[3]);
      if (year < 100) year += 2000;
      if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
        const dt = new Date(year, month, day);
        if (dt.getFullYear() === year && dt.getMonth() === month && dt.getDate() === day) {
          return classifyDate(dt, now);
        }
      }
    }

    const dMonY = str.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:,?\s*(\d{4}))?\b/i);
    if (dMonY) {
      const day = Number(dMonY[1]);
      const month = MONTHS[dMonY[2].toLowerCase()];
      const year = dMonY[3] ? Number(dMonY[3]) : now.getFullYear();
      if (month !== undefined && day >= 1 && day <= 31) {
        const dt = new Date(year, month, day);
        if (dt.getFullYear() === year && dt.getMonth() === month && dt.getDate() === day) {
          return classifyDate(dt, now);
        }
      }
    }

    const monDY = str.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i);
    if (monDY) {
      const month = MONTHS[monDY[1].toLowerCase()];
      const day = Number(monDY[2]);
      const year = monDY[3] ? Number(monDY[3]) : now.getFullYear();
      if (month !== undefined && day >= 1 && day <= 31) {
        const dt = new Date(year, month, day);
        if (dt.getFullYear() === year && dt.getMonth() === month && dt.getDate() === day) {
          return classifyDate(dt, now);
        }
      }
    }

    return null;
  }

  function parseBudget(text) {
    if (!text) return null;
    const m = text.match(/(?:([$₹€£])\s?(\d[\d,]*(?:\.\d{1,2})?)|\b(USD|INR|EUR|GBP|Rs\.?)\s?(\d[\d,]*(?:\.\d{1,2})?))/i);
    if (!m) return null;
    const symbol = m[1] || m[3];
    const rawNum = m[2] || m[4];
    const amount = Number(rawNum.replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const codeMap = { '$': 'USD', '₹': 'INR', '€': 'EUR', '£': 'GBP', 'RS': 'INR', 'RS.': 'INR' };
    const currency = codeMap[symbol.toUpperCase()] || symbol.toUpperCase();
    return { raw: m[0].trim(), amount, currency };
  }

  function formatCurrency(amount, currency) {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
    } catch {
      return `${currency} ${amount}`;
    }
  }

  function findSpan(text, quote) {
    if (!quote) return { index: -1, length: 0, exact: false };
    const idx = text.toLowerCase().indexOf(quote.toLowerCase());
    return { index: idx, length: idx >= 0 ? quote.length : 0, exact: idx >= 0 };
  }

  function parseBrief(rawText, now = new Date()) {
    const { text } = clampInput(rawText);
    const items = [];
    let idc = 1;

    const push = (cat, label, status, quote, note, cPic = '', dPic = '', extra = {}) => {
      const span = status !== STATUS.MISSING ? findSpan(text, quote) : { index: -1, length: 0, exact: false };
      items.push({
        id: `it_${idc++}`,
        cat,
        label,
        status,
        quote: quote || '',
        spanIndex: span.index,
        spanLength: span.length,
        sourceType: status === STATUS.MISSING ? 'gap' : (span.exact ? 'exact_quote' : 'inferred'),
        note,
        cPic,
        dPic,
        ...extra
      });
    };

    const deliv = text.match(/(?:build|create|need|want|project:|redesign)\s+[^.\n]{2,65}\b(?:website|site|app|store|e-?commerce|dashboard|portal|landing page|platform|redesign)\b/i);
    if (deliv) push(CATEGORY.DELIVERABLE, 'Primary deliverable stated', STATUS.CONFIRMED, deliv[0].trim(), 'Explicitly named in source text.');
    else push(CATEGORY.DELIVERABLE, 'Core deliverable type', STATUS.MISSING, '', 'No clear deliverable (website, app, store, landing page) specified.');

    const pages = text.match(/pages?(?:\s*\(\d{1,3}\))?:\s*[^.\n]{1,120}|(?:home|about|menu|services|pricing|contact)(?:,\s*(?:home|about|menu|services|pricing|case studies|contact|\band\b\s*[a-z]{1,20})){1,8}|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|\d{1,3})[\s-]+page(?:s|\s+website|\s+site)?\b/i);
    if (pages) push(CATEGORY.PAGES_SCOPE, 'Page count or structure stated', STATUS.CONFIRMED, pages[0].trim(), 'Explicit page count or list found.');
    else push(CATEGORY.PAGES_SCOPE, 'Page count & sitemap', STATUS.MISSING, '', 'Number of pages and sitemap omitted.', '5-8 pages with blog & pricing.', '1-3 page static site.');

    const feats = text.match(/(?:features?:|plus\s+an?\s+|with\s+)[^.\n]{0,120}\b(?:forms?|cms|blog|newsletter|booking|login(?:\s+functionality)?|cart|stripe|auth|search|analytics|dashboard|notifications?)\b[^.\n]{0,80}/i);
    if (feats) push(CATEGORY.FEATURES, 'Functional features stated', STATUS.CONFIRMED, feats[0].trim(), 'Interactive feature explicitly requested.');
    else push(CATEGORY.FEATURES, 'Interactive features', STATUS.MISSING, '', 'Forms, login, CMS, or booking features unmentioned.', 'Forms, CMS, and third-party tools.', 'Static pages only.');

    const maybeScope = text.match(/(?:we\s+)?may\s+(?:add|include|need)\s+[^.\n]{1,100}/i);
    if (maybeScope) {
      push(CATEGORY.CONDITIONAL_SCOPE, 'Tentative future feature', STATUS.UNCLEAR, maybeScope[0].trim(), 'Confirm whether this belongs in Phase 1 or Phase 2.', 'Included in initial launch budget.', 'Quoted separately as Phase 2.');
    }

    const budget = parseBudget(text);
    if (budget) push(CATEGORY.BUDGET, `Budget stated (${formatCurrency(budget.amount, budget.currency)})`, STATUS.CONFIRMED, budget.raw, 'Budget amount extracted from source.', '', '', { budget });
    else push(CATEGORY.BUDGET, 'Target budget', STATUS.MISSING, '', 'No budget or price range specified.');

    const dateMatch = text.match(/(?:by|before|on|deadline:?|launch(?:\s+by)?)\s+(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:,?\s*\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?)|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/i);
    const parsedDate = dateMatch ? parseDateToken(dateMatch[0], now) : null;
    if (dateMatch && parsedDate) {
      const urgencyNote = parsedDate.urgency === 'past'
        ? `Warning: ${parsedDate.iso} is in the past (${Math.abs(parsedDate.diffDays)} days ago).`
        : parsedDate.urgency === 'near'
          ? `Near deadline: ${parsedDate.iso} is only ${parsedDate.diffDays} day(s) away.`
          : `Target date parsed (${parsedDate.iso}).`;
      push(CATEGORY.DEADLINE, 'Concrete deadline stated', STATUS.CONFIRMED, dateMatch[0].trim(), urgencyNote, '', '', { deadlineInfo: parsedDate });
    } else {
      push(CATEGORY.DEADLINE, 'Target launch date', STATUS.MISSING, '', 'No exact calendar deadline provided.', 'Live next week.', 'Scheduled over 3-4 weeks.');
    }

    const owner = text.match(/(?:we|i|client|our\s+[a-z]{1,20}(?:\s+[a-z]{1,20})?)\s+will\s+provide\s+[^.\n]{1,120}/i);
    if (owner) push(CATEGORY.CONTENT_OWNER, 'Content ownership stated', STATUS.CONFIRMED, owner[0].trim(), 'Copy & media ownership assigned.');
    else push(CATEGORY.CONTENT_OWNER, 'Copy & media ownership', STATUS.MISSING, '', 'Unclear who supplies text and images.', 'Builder writes copy and sources media.', 'Client supplies final copy.');

    const dod = text.match(/definition of done:\s*[^.\n]{1,140}|deployed on\s+[^.\n]{1,100}|live on our domain[^.\n]{0,80}/i);
    if (dod) push(CATEGORY.DEFINITION_OF_DONE, 'Acceptance criteria stated', STATUS.CONFIRMED, dod[0].trim(), 'Sign-off condition provided.');
    else push(CATEGORY.DEFINITION_OF_DONE, 'Definition of done', STATUS.MISSING, '', 'Testing and handoff criteria missing.', 'Includes domain, SEO, and revisions.', 'Delivery of working build files.');

    const seenConcepts = new Set();
    for (const entry of VAGUE_DICT) {
      if (seenConcepts.has(entry.concept)) continue;
      const m = text.match(new RegExp(`\\b${entry.w}\\b`, 'i'));
      if (m) {
        seenConcepts.add(entry.concept);
        push(CATEGORY.VAGUE_WORD, `Ambiguous term: "${m[0]}"`, STATUS.UNCLEAR, m[0], entry.r, entry.c, entry.d, { concept: entry.concept });
      }
    }

    const brief = {};
    for (const f of BRIEF_FIELDS) {
      const found = items.find(i => i.cat === f.cat && i.status === STATUS.CONFIRMED);
      brief[f.key] = {
        value: found ? found.quote : '',
        confirmed: Boolean(found),
        source: found ? 'extracted' : 'none'
      };
    }

    const checklist = [];
    let ci = 1;
    items.filter(i => i.status === STATUS.CONFIRMED).forEach(i => {
      checklist.push({ id: `ck_${ci++}`, text: `${i.label}: ${i.quote}`, done: false, conf: true });
    });
    items.filter(i => i.status === STATUS.MISSING).forEach(i => {
      checklist.push({ id: `ck_${ci++}`, text: `Confirm ${i.label.toLowerCase()}`, done: false, conf: false });
    });

    return { items, brief, checklist };
  }

  function applyClientReplyToProject(project, rawReply, now = new Date()) {
    const { text: reply } = clampInput(rawReply.trim());
    if (!reply) return { ok: false, reason: 'empty' };

    const snapshot = {
      sourceText: project.sourceText || '',
      rawUnmaskedText: project.rawUnmaskedText || '',
      brief: structuredClone(project.brief),
      items: structuredClone(project.items),
      diffLog: [...(project.diffLog || [])],
      scopeAlerts: [...(project.scopeAlerts || [])],
      conflicts: [...(project.conflicts || [])]
    };
    project.undoStack = [...(project.undoStack || []).slice(-4), snapshot];

    const baseSource = (project.sourceText || '').trim();
    if (!project.originalSourceText) project.originalSourceText = baseSource;
    const replyBlock = `\n\n--- Client Reply ---\n${reply}`;
    const nextSource = clampInput(baseSource ? `${baseSource}${replyBlock}` : reply).text;
    project.sourceText = nextSource;
    project.rawUnmaskedText = project.rawUnmaskedText
      ? clampInput(`${project.rawUnmaskedText.trim()}${replyBlock}`).text
      : nextSource;

    const diffs = [];
    const conflicts = [];

    const rules = [
      { key: 'pages', cat: CATEGORY.PAGES_SCOPE, rx: /(\b\d{1,3}\s+pages?[^.\n]{0,100})/i },
      { key: 'features', cat: CATEGORY.FEATURES, rx: /(features?:?[^.\n]{1,120}|booking form[^.\n]{0,80})/i },
      { key: 'contentOwner', cat: CATEGORY.CONTENT_OWNER, rx: /((?:i|we|our\s+[a-z]{1,20})\s+will\s+provide[^.\n]{1,120})/i },
      { key: 'definitionOfDone', cat: CATEGORY.DEFINITION_OF_DONE, rx: /((?:done means|live on)[^.\n]{1,120})/i }
    ];

    for (const r of rules) {
      const m = reply.match(r.rx);
      if (!m) continue;
      const val = m[1].trim();
      const cur = project.brief[r.key] || { value: '', confirmed: false, source: 'none' };
      if (cur.confirmed && cur.value && cur.value.toLowerCase() !== val.toLowerCase()) {
        conflicts.push(`${r.key}: Existing "${cur.value}" vs. Reply "${val}"`);
      } else {
        const prevLabel = cur.value || 'TO BE CONFIRMED';
        project.brief[r.key] = { value: val, confirmed: true, source: 'reply' };
        const ex = project.items.find(i => i.cat === r.cat);
        if (ex) {
          ex.status = STATUS.CONFIRMED;
          ex.quote = val;
          ex.sourceType = 'reply_quote';
          ex.note = 'Confirmed via Client Reply.';
        }
        diffs.push(`${r.cat}: "${prevLabel}" → "${val}"`);
      }
    }

    const dMatch = reply.match(/(?:by|before|on|deadline:?|launch(?:\s+by)?)\s+(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:,?\s*\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?)|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/i);
    if (dMatch) {
      const parsed = parseDateToken(dMatch[0], now);
      if (parsed) {
        const cur = project.brief.deadline;
        const val = dMatch[0].trim();
        if (cur?.confirmed && cur.value && cur.value.toLowerCase() !== val.toLowerCase()) {
          conflicts.push(`deadline: Existing "${cur.value}" vs. Reply "${val}"`);
        } else {
          project.brief.deadline = { value: val, confirmed: true, source: 'reply' };
          const ex = project.items.find(i => i.cat === CATEGORY.DEADLINE);
          if (ex) {
            ex.status = STATUS.CONFIRMED;
            ex.quote = val;
            ex.sourceType = 'reply_quote';
            ex.deadlineInfo = parsed;
            ex.note = parsed.urgency === 'past' ? `Warning: ${parsed.iso} is in the past.` : `Confirmed via Client Reply (${parsed.iso}).`;
          }
          diffs.push(`DEADLINE: "${cur?.value || 'TO BE CONFIRMED'}" → "${val}"`);
        }
      }
    }

    const replyBudget = parseBudget(reply);
    if (replyBudget) {
      const cur = project.brief.budget;
      const origBudget = cur?.confirmed ? parseBudget(cur.value) : null;
      if (origBudget && (origBudget.amount !== replyBudget.amount || origBudget.currency !== replyBudget.currency)) {
        conflicts.push(`budget: Existing "${cur.value}" vs. Reply "${replyBudget.raw}"`);
      } else if (!cur?.confirmed) {
        project.brief.budget = { value: replyBudget.raw, confirmed: true, source: 'reply' };
        const ex = project.items.find(i => i.cat === CATEGORY.BUDGET);
        if (ex) {
          ex.status = STATUS.CONFIRMED;
          ex.quote = replyBudget.raw;
          ex.sourceType = 'reply_quote';
          ex.budget = replyBudget;
        }
        diffs.push(`BUDGET: "TO BE CONFIRMED" → "${replyBudget.raw}"`);
      }
    }

    const orig = project.originalSourceText || project.sourceText || '';
    const scopePatterns = [
      { rx: /\b(?:payments?|stripe|checkout|billing)\b/i, msg: 'New payment / checkout functionality requested.' },
      { rx: /\b(?:admin\s+dashboard|admin\s+panel|cms\s+dashboard)\b/i, msg: 'New admin dashboard deliverable requested.' },
      { rx: /\b(?:mobile\s+app|ios|android)\b/i, msg: 'New mobile app scope mentioned.' },
      { rx: /\b(?:e-?commerce|shopping\s+cart)\b/i, msg: 'New e-commerce scope mentioned.' }
    ];
    const scopeAlerts = [];
    for (const sp of scopePatterns) {
      if (sp.rx.test(reply) && !sp.rx.test(orig)) scopeAlerts.push(sp.msg);
    }

    project.conflicts = conflicts;
    project.scopeAlerts = scopeAlerts;
    project.diffLog = diffs.length ? diffs : ['No non-conflicting fields updated.'];

    return { ok: true, diffs, conflicts, scopeAlerts };
  }

  function undoLastReply(project) {
    if (!project.undoStack || !project.undoStack.length) return false;
    const prev = project.undoStack.pop();
    project.sourceText = prev.sourceText ?? project.sourceText;
    project.rawUnmaskedText = prev.rawUnmaskedText ?? project.rawUnmaskedText;
    project.brief = prev.brief;
    project.items = prev.items;
    project.diffLog = prev.diffLog;
    project.scopeAlerts = prev.scopeAlerts;
    project.conflicts = prev.conflicts;
    return true;
  }

  /* --------------------------------------------------------------------------
     CLARITY SUMMARY & EXPORTS
     -------------------------------------------------------------------------- */
  function computeClaritySummary(project) {
    const items = Array.isArray(project?.items) ? project.items : [];
    const brief = project?.brief || {};
    const confirmedCount = items.filter(i => i.status === STATUS.CONFIRMED).length;
    const unclearCount = items.filter(i => i.status === STATUS.UNCLEAR).length;
    const missingCount = items.filter(i => i.status === STATUS.MISSING).length;
    const coreTotal = BRIEF_FIELDS.length;
    const coreConfirmed = BRIEF_FIELDS.filter(f => {
      const entry = brief[f.key];
      return entry && entry.confirmed && entry.value && entry.value.trim().length > 0;
    }).length;
    const ratio = coreTotal > 0 ? Math.round((coreConfirmed / coreTotal) * 100) : 0;

    let band = 'Needs Clarification';
    let tone = 'miss';
    if (project?.backendMeta && typeof project.backendMeta.risk_level === 'string') {
      const rl = project.backendMeta.risk_level.toLowerCase();
      const sc = project.backendMeta.readiness_score;
      const scoreSuffix = typeof sc === 'number' ? ` · ${sc}/100` : '';
      if (rl === 'low') {
        band = `LOW RISK${scoreSuffix}`;
        tone = 'conf';
      } else if (rl === 'medium') {
        band = `MEDIUM RISK${scoreSuffix}`;
        tone = 'unc';
      } else {
        band = `HIGH RISK${scoreSuffix}`;
        tone = 'miss';
      }
      return {
        confirmedCount,
        unclearCount,
        missingCount,
        coreConfirmed,
        coreTotal,
        ratio: typeof sc === 'number' ? Math.max(0, Math.min(100, sc)) : ratio,
        band,
        tone
      };
    }

    if (coreConfirmed >= 5 && unclearCount <= 1 && missingCount <= 1) {
      band = 'Well Scoped';
      tone = 'conf';
    } else if (coreConfirmed >= 3) {
      band = 'Partially Scoped';
      tone = 'unc';
    }

    return { confirmedCount, unclearCount, missingCount, coreConfirmed, coreTotal, ratio, band, tone };
  }

  const DISCLAIMER = `${PRODUCT_NAME} is a decision-support tool, not an autonomous authority on project scope. Unconfirmed fields require explicit client sign-off.`;

  function sanitizeFilename(name) {
    return (name || 'briefready-project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'briefready-project';
  }

  function escapeQuestionQuote(q) {
    return String(q || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function buildQuestionsText(project) {
    const backendQs = Array.isArray(project?.backendMeta?.questions) ? project.backendMeta.questions : [];
    const openBackendQs = backendQs.filter(q => (q.status || 'open') === 'open');
    let b = [];
    let s = [];

    if (openBackendQs.length) {
      b = openBackendQs.filter(q => (q.priority || '').toUpperCase() === 'P1').map(q => q.question_text);
      s = openBackendQs.filter(q => (q.priority || '').toUpperCase() !== 'P1').map(q => q.question_text);
    } else if (backendQs.length) {
      b = [];
      s = [];
    } else {
      const items = project.items || [];
      const blockers = items.filter(i => i.status === STATUS.MISSING).map(i => `Please confirm: ${i.label}.`);
      const secondary = items.filter(i => i.status === STATUS.UNCLEAR).map(i => `When you say "${escapeQuestionQuote(i.quote || i.label)}", what specific outcome or example do you mean?`);
      b = blockers;
      s = secondary;
    }

    if (!b.length && !s.length) {
      if (openBackendQs.length === 0 && backendQs.length > 0) {
        return `All clarification questions for ${project.name} have been answered or dismissed. You're ready to lock scope!`;
      }
      b = ['Are there any extra pages or requirements not listed yet?'];
      s = ['Please share 1-2 reference websites that match your style.'];
    }

    const fmtList = (list, numbered = true) => list.map((q, i) => numbered ? `${i + 1}. ${q}` : `- ${q}`).join('\n');
    const isClient = typeof document !== 'undefined' && document.body?.dataset?.brRole === 'client';
    const sections = [];
    if (isClient) {
      const conf = (project.items || []).filter(i => i.status === STATUS.CONFIRMED);
      const confList = conf.length ? conf.map(i => `- ${i.label}${i.quote ? `: ${i.quote}` : ''}`).join('\n') : '- (See message attached)';
      const pendList = [...b, ...s];
      return `Hi team,\n\nHere is my project brief for ${project.name}:\n\nWHAT I ALREADY SHARED:\n${confList}\n\nSTILL TO CONFIRM WITH YOU:\n${fmtList(pendList, true)}\n\nLet me know once you're ready to share a quote and timeline!`;
    }
    if (b.length) sections.push(`MUST-ASK BLOCKERS (P1):\n${fmtList(b, true)}`);
    if (s.length) sections.push(`FOLLOW-UP CLARIFICATIONS:\n${fmtList(s, true)}`);
    return `Hi,\n\nBefore I lock scope and timeline for ${project.name}, could you confirm the items below?\n\n${sections.join('\n\n')}\n\nThanks!`;
  }

  function parseBriefBudgetInput(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const upper = s.toUpperCase();
    let currency = 'USD';
    if (upper.includes('INR') || s.includes('₹') || /\bRS\.?\b/i.test(s)) currency = 'INR';
    else if (upper.includes('EUR') || s.includes('€')) currency = 'EUR';
    else if (upper.includes('GBP') || s.includes('£')) currency = 'GBP';
    else if (upper.includes('USD') || s.includes('$')) currency = 'USD';
    const numMatch = s.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(k|lakh|lakhs|cr|crore)?\b/i);
    if (!numMatch) return null;
    let amount = Number(numMatch[1]);
    const mult = (numMatch[2] || '').toLowerCase();
    if (mult === 'k') amount *= 1000;
    else if (mult === 'lakh' || mult === 'lakhs') amount *= 100000;
    else if (mult === 'cr' || mult === 'crore') amount *= 10000000;
    return { amount, currency };
  }

  function buildMarkdownExport(project) {
    const lines = [`# ${PRODUCT_NAME} Project Brief: ${project.name}`, '', `> Note: ${DISCLAIMER}`, ''];
    for (const f of BRIEF_FIELDS) {
      const entry = project.brief?.[f.key];
      const val = entry?.value?.trim() ? entry.value.trim() : 'TO BE CONFIRMED';
      const tag = entry?.confirmed ? '[Confirmed]' : '[Unconfirmed]';
      lines.push(`- ${f.label} ${tag}: ${val}`);
    }
    lines.push('', '## Deliverables Checklist');
    for (const c of project.checklist || []) lines.push(`- [${c.done ? 'x' : ' '}] ${c.text}`);
    if (project.conflicts?.length) {
      lines.push('', '## Unresolved Conflicts');
      project.conflicts.forEach(c => lines.push(`- ${c}`));
    }
    if (project.scopeAlerts?.length) {
      lines.push('', '## Scope Expansion Alerts');
      project.scopeAlerts.forEach(a => lines.push(`- ${a}`));
    }
    return lines.join('\n');
  }

  function buildJsonExport(project) {
    return JSON.stringify({
      exportedAt: new Date().toISOString(),
      product: PRODUCT_NAME,
      disclaimer: DISCLAIMER,
      project: {
        id: project.id,
        name: project.name,
        clearedSteps: project.cleared,
        sourceText: project.sourceText,
        originalSourceText: project.originalSourceText,
        brief: project.brief,
        items: project.items,
        checklist: project.checklist,
        conflicts: project.conflicts,
        scopeAlerts: project.scopeAlerts,
        diffLog: project.diffLog
      }
    }, null, 2);
  }

  const PROJECT_CATEGORIES = Object.freeze({
    website: { label: 'Website', color: '#0284C7' },
    webapp: { label: 'Web App', color: '#7C3AED' },
    ecommerce: { label: 'E-Commerce', color: '#059669' },
    mobile: { label: 'Mobile App', color: '#D97706' },
    ui_ux: { label: 'UI/UX Design', color: '#EC4899' },
    video_editing: { label: 'Video Editing', color: '#F97316' },
    content: { label: 'Content / Copy', color: '#14B8A6' },
    ai_automation: { label: 'AI / Automation', color: '#6366F1' },
    redesign: { label: 'Redesign', color: '#E11D48' },
    general: { label: 'General', color: '#475569' }
  });

  /* --------------------------------------------------------------------------
     PERSISTENCE (OPT-IN, SCHEMA VALIDATION & MIGRATION)
     -------------------------------------------------------------------------- */
  function makeProject(id, name, sourceText = '', category = 'website') {
    const parsed = sourceText ? parseBrief(sourceText) : {
      items: [],
      brief: Object.fromEntries(BRIEF_FIELDS.map(f => [f.key, { value: '', confirmed: false, source: 'none' }])),
      checklist: []
    };
    const validCat = Object.prototype.hasOwnProperty.call(PROJECT_CATEGORIES, category) ? category : 'general';
    return {
      id,
      name,
      category: validCat,
      cleared: [false, false, false, false, false],
      sourceText,
      originalSourceText: sourceText,
      rawUnmaskedText: sourceText,
      filter: 'all',
      fmt: 'email',
      items: parsed.items,
      brief: parsed.brief,
      checklist: parsed.checklist,
      diffLog: [],
      scopeAlerts: [],
      conflicts: [],
      undoStack: []
    };
  }

  function createDefaultAppData() {
    // Clean, optional-demo first experience: no forced sample overwritten automatically.
    return {
      schemaVersion: SCHEMA_VERSION,
      persistEnabled: false,
      hasSeenWelcome: false,
      activeDesk: 0,
      currentProjectId: 'proj_new',
      openTabIds: ['proj_new'],
      projects: [
        makeProject('proj_new', 'Untitled Client Brief', '', 'website')
      ]
    };
  }

  function validateAndMigrate(rawObj) {
    if (!rawObj || typeof rawObj !== 'object') throw new Error('Saved workspace is not a valid JSON object.');

    if (typeof rawObj.sourceText === 'string' && !Array.isArray(rawObj.projects)) {
      const p = makeProject('proj_migrated', 'Migrated Project', rawObj.sourceText);
      if (Array.isArray(rawObj.cleared) && rawObj.cleared.length === 5) p.cleared = rawObj.cleared.map(Boolean);
      return {
        schemaVersion: SCHEMA_VERSION,
        persistEnabled: true,
        hasSeenWelcome: true,
        activeDesk: 0,
        currentProjectId: p.id,
        projects: [p]
      };
    }

    if (!Array.isArray(rawObj.projects) || rawObj.projects.length === 0) throw new Error('Saved workspace contains no valid projects.');

    const projects = rawObj.projects
      .filter(p => p && typeof p === 'object' && typeof p.id === 'string' && p.id.trim().length > 0)
      .map(p => {
        const base = makeProject(p.id, typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Untitled Project', typeof p.sourceText === 'string' ? p.sourceText : '', p.category);
        if (Array.isArray(p.cleared) && p.cleared.length >= 5) base.cleared = p.cleared.slice(0, 5).map(Boolean);
        if (typeof p.originalSourceText === 'string') base.originalSourceText = p.originalSourceText;
        if (typeof p.rawUnmaskedText === 'string') base.rawUnmaskedText = p.rawUnmaskedText;
        if (['all', 'confirmed', 'unclear', 'missing'].includes(p.filter)) base.filter = p.filter;
        if (['email', 'whatsapp', 'slack'].includes(p.fmt)) base.fmt = p.fmt;

        if (p.brief && typeof p.brief === 'object') {
          for (const f of BRIEF_FIELDS) {
            const val = p.brief[f.key];
            if (typeof val === 'string') {
              const isTbc = !val.trim() || val.toUpperCase().includes('TO BE CONFIRMED');
              base.brief[f.key] = { value: isTbc ? '' : val, confirmed: !isTbc, source: isTbc ? 'none' : 'migrated' };
            } else if (val && typeof val === 'object') {
              base.brief[f.key] = {
                value: typeof val.value === 'string' ? val.value : '',
                confirmed: Boolean(val.confirmed),
                source: typeof val.source === 'string' ? val.source : 'none'
              };
            }
          }
        }
        if (Array.isArray(p.checklist)) {
          base.checklist = p.checklist
            .filter(c => c && typeof c === 'object' && typeof c.text === 'string')
            .map((c, idx) => ({ id: typeof c.id === 'string' ? c.id : `ck_${idx + 1}`, text: c.text, done: Boolean(c.done), conf: Boolean(c.conf) }));
        }
        if (Array.isArray(p.diffLog)) base.diffLog = p.diffLog.filter(x => typeof x === 'string');
        if (Array.isArray(p.scopeAlerts)) base.scopeAlerts = p.scopeAlerts.filter(x => typeof x === 'string');
        if (Array.isArray(p.conflicts)) base.conflicts = p.conflicts.filter(x => typeof x === 'string');
        return base;
      });

    if (!projects.length) throw new Error('No valid project records found after validation.');
    const validId = projects.some(p => p.id === rawObj.currentProjectId) ? rawObj.currentProjectId : projects[0].id;
    const activeDesk = Number.isInteger(rawObj.activeDesk) && rawObj.activeDesk >= 0 && rawObj.activeDesk < 6 ? rawObj.activeDesk : 0;
    const rawTabs = Array.isArray(rawObj.openTabIds) ? rawObj.openTabIds.filter(id => projects.some(p => p.id === id)) : projects.map(p => p.id);
    const openTabIds = rawTabs.length ? rawTabs : [validId];
    if (!openTabIds.includes(validId)) openTabIds.unshift(validId);

    return {
      schemaVersion: SCHEMA_VERSION,
      persistEnabled: Boolean(rawObj.persistEnabled ?? true),
      hasSeenWelcome: Boolean(rawObj.hasSeenWelcome),
      activeDesk,
      currentProjectId: validId,
      openTabIds,
      projects
    };
  }

  function loadAppData() {
    // Normal / Guest opens always start fresh; previous sessions load strictly per signed-in profile.
    return { data: createDefaultAppData(), error: null };
  }

  function saveAppDataNow(appData) {
    if (!appData.persistEnabled) return { ok: true };
    try {
      const payload = {
        schemaVersion: SCHEMA_VERSION,
        persistEnabled: true,
        hasSeenWelcome: appData.hasSeenWelcome,
        activeDesk: appData.activeDesk,
        currentProjectId: appData.currentProjectId,
        openTabIds: appData.openTabIds,
        projects: appData.projects.map(p => ({ ...p, undoStack: [] }))
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      return { ok: true };
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
        return { ok: false, error: 'Browser storage quota exceeded. Export JSON or close old project tabs.' };
      }
      return { ok: false, error: err?.message || 'Failed to save workspace.' };
    }
  }

  function clearSavedStorage() {
    localStorage.removeItem(SAVE_KEY);
    LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
  }

  /* --------------------------------------------------------------------------
     SAFE DOM HELPERS & DIALOGS
     -------------------------------------------------------------------------- */
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'className') node.className = v;
      else if (k === 'style' && typeof v === 'object') {
        for (const [sk, sv] of Object.entries(v)) {
          if (sk.startsWith('--')) node.style.setProperty(sk, sv);
          else node.style[sk] = sv;
        }
      }
      else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'checked' || k === 'disabled' || k === 'value') node[k] = v;
      else node.setAttribute(k, String(v));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false || child === true) continue;
      node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return node;
  }

  function createDialogController(modalEl, onClose) {
    let previousFocus = null;
    function getFocusable() {
      return Array.from(modalEl.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(n => n.offsetParent !== null);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === 'Tab') {
        const items = getFocusable();
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    function open(initialFocusEl) {
      previousFocus = document.activeElement;
      modalEl.classList.add('is-open');
      modalEl.addEventListener('keydown', onKeyDown);
      const target = initialFocusEl || getFocusable()[0];
      if (target) setTimeout(() => target.focus(), 20);
    }
    function close() {
      modalEl.classList.remove('is-open');
      modalEl.removeEventListener('keydown', onKeyDown);
      onClose?.();
      if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
      previousFocus = null;
    }
    modalEl.addEventListener('click', e => { if (e.target === modalEl) close(); });
    return { open, close };
  }

  function showBanner(msg) {
    const b = document.getElementById('error-banner');
    const t = document.getElementById('error-banner-text');
    if (b && t) { t.textContent = msg; b.classList.add('is-visible'); }
  }
  function hideBanner() {
    document.getElementById('error-banner')?.classList.remove('is-visible');
  }

  function toast(msg, accent = false) {
    const st = document.getElementById('toast-stack');
    if (!st) return;
    const item = el('div', { className: `btn ${accent ? 'btn-accent' : ''}`, style: { cursor: 'default' } }, msg);
    st.appendChild(item);
    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transition = 'opacity 0.25s ease';
      setTimeout(() => item.remove(), 260);
    }, 2400);
  }

  window.addEventListener('error', ev => showBanner(`Unexpected error: ${ev.message || 'Check console for details.'}`));
  window.addEventListener('unhandledrejection', ev => showBanner(`Unexpected error: ${ev.reason?.message || 'Operation failed.'}`));

  /* --------------------------------------------------------------------------
     BACKEND API CLIENT & DATA HYDRATION
     -------------------------------------------------------------------------- */
  const API_BASE_KEY = 'briefready_api_base';
  const API_KEY_STORAGE = 'briefready_api_key';
  // Set this to your deployed Render backend URL (no trailing slash), e.g. 'https://briefready-api.onrender.com'
  const DEPLOYED_API_BASE = 'https://briefready-integrated.onrender.com';
  const isLocalHost = typeof window !== 'undefined' && window.location && ['localhost', '127.0.0.1', ''].includes(window.location.hostname);
  const DEFAULT_API_BASE = isLocalHost
    ? (window.location.port === '8000' ? window.location.origin : 'http://127.0.0.1:8000')
    : DEPLOYED_API_BASE;

  const ENGINE_MODE_KEY = 'briefready_engine_mode';
  const apiConfig = {
    baseUrl: (typeof localStorage !== 'undefined' && localStorage.getItem(API_BASE_KEY)) || DEFAULT_API_BASE,
    apiKey: (typeof localStorage !== 'undefined' && localStorage.getItem(API_KEY_STORAGE)) || '',
    engineMode: (typeof localStorage !== 'undefined' && localStorage.getItem(ENGINE_MODE_KEY)) || 'gemini',
    online: false,
    lastError: ''
  };

  function toBackendType(cat) {
    const map = {
      webapp: 'web_app', website: 'website', ecommerce: 'ecommerce', mobile: 'mobile_app',
      ui_ux: 'ui_ux', video_editing: 'video_editing', content: 'content', ai_automation: 'ai_automation',
      branding: 'general', redesign: 'website', general: 'general'
    };
    return map[cat] || 'website';
  }

  function fromBackendType(ptype) {
    const map = {
      web_app: 'webapp', website: 'website', ecommerce: 'ecommerce', mobile_app: 'mobile',
      saas_mvp: 'webapp', ui_ux: 'ui_ux', video_editing: 'video_editing', content: 'content',
      ai_automation: 'ai_automation', general: 'general'
    };
    return map[ptype] || 'website';
  }

  function mapBackendCategory(cat) {
    const map = {
      deliverable: CATEGORY.DELIVERABLE,
      sitemap: CATEGORY.PAGES_SCOPE,
      feature: CATEGORY.FEATURES,
      content_ownership: CATEGORY.CONTENT_OWNER,
      deadline: CATEGORY.DEADLINE,
      budget: CATEGORY.BUDGET,
      acceptance_criteria: CATEGORY.DEFINITION_OF_DONE,
      design: CATEGORY.VAGUE_WORD,
      integration: CATEGORY.FEATURES,
      hosting: CATEGORY.FEATURES,
      constraint: CATEGORY.VAGUE_WORD
    };
    return map[cat] || CATEGORY.VAGUE_WORD;
  }

  // Live elapsed-time activity loader (prevents user feeling stuck during long Gemini calls)
  const loaderCtrl = (() => {
    let timer = null;
    let startAt = 0;
    let onCancel = null;
    let stages = [];
    const get = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
    function hide() {
      if (timer) { clearInterval(timer); timer = null; }
      onCancel = null;
      get('br-live-loader')?.classList.add('is-hidden');
      get('br-top-progress')?.classList.remove('is-active');
    }
    function show({ title = 'Working...', stage = 'Contacting AI...', hint = 'No artificial timeout — waiting for response', stageList = [], cancelFn = null } = {}) {
      hide();
      startAt = Date.now();
      stages = stageList;
      onCancel = cancelFn;
      const root = get('br-live-loader');
      if (!root) return;
      get('br-loader-title').textContent = title;
      get('br-loader-stage').textContent = stage;
      get('br-loader-timer').textContent = '0s elapsed';
      get('br-loader-hint').textContent = hint;
      const cBtn = get('br-loader-cancel');
      if (cBtn) {
        cBtn.classList.toggle('is-hidden', typeof cancelFn !== 'function');
        cBtn.onclick = () => {
          const fn = onCancel;
          hide();
          if (typeof fn === 'function') fn();
        };
      }
      root.classList.remove('is-hidden');
      get('br-top-progress')?.classList.add('is-active');
      timer = setInterval(() => {
        const secs = Math.floor((Date.now() - startAt) / 1000);
        const tEl = get('br-loader-timer');
        if (tEl) tEl.textContent = `${secs}s elapsed`;
        const sEl = get('br-loader-stage');
        if (sEl && stages.length) {
          const idx = Math.min(stages.length - 1, Math.floor(secs / 10));
          sEl.textContent = stages[idx];
        }
        const hEl = get('br-loader-hint');
        if (hEl && secs >= 25 && secs < 60) {
          hEl.textContent = 'Still active — Gemini free tier can take 30–90s';
        } else if (hEl && secs >= 60) {
          hEl.textContent = 'Still working — click Cancel anytime for instant Local Rules';
        }
      }, 1000);
    }
    return { show, hide };
  })();
  if (typeof window !== 'undefined') window.BriefReadyLoader = loaderCtrl;

  async function apiFetch(path, opts = {}) {
    if (typeof fetch !== 'function') throw new Error('Fetch API unavailable');
    const base = (apiConfig.baseUrl || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
    const timeoutMs = opts.timeoutMs === undefined ? 0 : opts.timeoutMs;
    const ctrl = opts.signal ? null : ((timeoutMs && timeoutMs > 0 && typeof AbortController !== 'undefined') ? new AbortController() : null);
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !(opts.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    if (apiConfig.apiKey) headers['X-API-Key'] = apiConfig.apiKey.trim();
    try {
      const authToken = typeof localStorage !== 'undefined' ? (localStorage.getItem('briefready_auth_token') || '') : '';
      if (authToken && !authToken.startsWith('local_') && !headers['Authorization']) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }
    } catch { /* ignore */ }
    try {
      const bodyPayload = !opts.body
        ? undefined
        : (opts.body instanceof FormData || typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body));
      const res = await fetch(`${base}${path}`, {
        method: opts.method || 'GET',
        headers,
        body: bodyPayload,
        signal: opts.signal || (ctrl ? ctrl.signal : undefined)
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          msg = errJson?.error?.message || errJson?.detail || msg;
        } catch { /* ignore */ }
        const err = new Error(msg);
        err.status = res.status;
        throw err;
      }
      return opts.rawText ? await res.text() : await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function hydrateProjectFromBackend(detail, existingProj = null) {
    const base = existingProj || makeProject(`srv_${detail.id}`, detail.name, '', fromBackendType(detail.project_type));
    base.backendId = detail.id;
    base.name = detail.name || base.name;
    base.category = fromBackendType(detail.project_type);

    const msgs = Array.isArray(detail.messages) ? detail.messages : [];
    if (msgs.length) {
      const combined = msgs.map((m, idx) => idx === 0 ? m.raw_text : `\n\n--- Client Reply ---\n${m.raw_text}`).join('');
      base.sourceText = combined;
      base.originalSourceText = msgs[0].raw_text || combined;
      if (!base.rawUnmaskedText) base.rawUnmaskedText = combined;
    }

    const srcForHighlight = base.sourceText || '';
    const findings = Array.isArray(detail.findings) ? detail.findings : [];
    const buildRiskSides = (f, quoteText) => {
      const hasRisk = f.status !== 'confirmed' || (Array.isArray(f.vague_terms) && f.vague_terms.length > 0) || Boolean(f.needs_human_review);
      if (!hasRisk) return { cPic: '', dPic: '' };
      const vt = Array.isArray(f.vague_terms) && f.vague_terms.length ? `Vague terms: ${f.vague_terms.join(', ')}. ` : '';
      const cat = String(f.category || 'requirement').replace(/_/g, ' ');
      let cPic = '';
      let dPic = '';
      if (f.status === 'missing') {
        cPic = quoteText
          ? `Mentioned "${quoteText}" without locking the exact ${cat} decision.`
          : `Assumes this ${cat} decision is obvious or will be sorted out later.`;
        dPic = f.recommended_action || f.description || `Missing ${cat} creates rework, scope disputes, and schedule risk.`;
      } else if (f.status === 'unclear') {
        cPic = quoteText
          ? `Pictures their preferred interpretation of "${quoteText}".`
          : (f.description || `Expects this ${cat} item to match their mental model.`);
        dPic = `${vt}${f.recommended_action || f.verification_reason || 'Ambiguous wording can lead to misaligned effort and cost.'}`;
      } else {
        cPic = quoteText ? `Stated "${quoteText}".` : (f.description || 'Requirement stated broadly.');
        dPic = `${vt}${f.verification_reason || f.recommended_action || 'Verify exact acceptance criteria before building.'}`;
      }
      return { cPic: cPic.trim(), dPic: dPic.trim() };
    };

    base.items = findings.map(f => {
      const q = (f.evidence_quote || '').trim();
      let spanIndex = -1;
      let spanLength = 0;
      if (typeof f.evidence_char_start === 'number' && typeof f.evidence_char_end === 'number' && f.evidence_char_end > f.evidence_char_start) {
        const sliced = srcForHighlight.slice(f.evidence_char_start, f.evidence_char_end);
        if (!q || sliced.toLowerCase() === q.toLowerCase()) {
          spanIndex = f.evidence_char_start;
          spanLength = f.evidence_char_end - f.evidence_char_start;
        }
      }
      if (spanIndex < 0 && q && srcForHighlight) {
        const exactIdx = srcForHighlight.indexOf(q);
        const foundIdx = exactIdx >= 0 ? exactIdx : srcForHighlight.toLowerCase().indexOf(q.toLowerCase());
        if (foundIdx >= 0) {
          spanIndex = foundIdx;
          spanLength = q.length;
        }
      }
      const riskSides = buildRiskSides(f, q);
      const sourceType = f.evidence_verified
        ? 'exact_quote'
        : (f.is_gap_detected || f.origin === 'template_gap' ? 'gap' : 'inferred');
      return {
        id: f.id,
        backendId: f.id,
        cat: mapBackendCategory(f.category),
        label: f.title,
        status: f.status,
        quote: q,
        spanIndex,
        spanLength,
        sourceType,
        note: f.verification_reason || f.description || f.recommended_action || '',
        vague: Array.isArray(f.vague_terms) && f.vague_terms.length > 0,
        priority: f.priority,
        origin: f.origin || '',
        needsHumanReview: Boolean(f.needs_human_review),
        humanReviewed: Boolean(f.human_reviewed),
        cPic: riskSides.cPic,
        dPic: riskSides.dPic
      };
    });

    const brief = base.brief || {};
    const findConfirmed = (cat) => findings.find(f => mapBackendCategory(f.category) === cat && f.status === 'confirmed');
    const setBriefField = (key, val, conf, src) => {
      brief[key] = { value: val || '', confirmed: Boolean(conf && val), source: src || 'backend' };
    };
    const delivF = findConfirmed(CATEGORY.DELIVERABLE);
    const pagesF = findConfirmed(CATEGORY.PAGES_SCOPE);
    const featF = findConfirmed(CATEGORY.FEATURES);
    const doneF = findConfirmed(CATEGORY.DEFINITION_OF_DONE);
    setBriefField('summary', delivF?.evidence_quote || detail.brief_summary || brief.summary?.value || '', Boolean(delivF || detail.brief_summary), 'backend');
    setBriefField('pages', pagesF?.evidence_quote || brief.pages?.value || '', Boolean(pagesF), 'backend');
    setBriefField('features', featF?.evidence_quote || brief.features?.value || '', Boolean(featF), 'backend');
    setBriefField('contentOwner', detail.content_owner || brief.contentOwner?.value || '', Boolean(detail.content_owner), 'backend');
    setBriefField('deadline', detail.target_deadline || brief.deadline?.value || '', Boolean(detail.target_deadline), 'backend');
    setBriefField('budget', detail.budget_amount != null ? `${detail.budget_currency || 'USD'} ${detail.budget_amount}` : (brief.budget?.value || ''), detail.budget_amount != null, 'backend');
    setBriefField('definitionOfDone', doneF?.evidence_quote || brief.definitionOfDone?.value || '', Boolean(doneF), 'backend');
    base.brief = brief;

    if (Array.isArray(detail.deliverables)) {
      base.checklist = detail.deliverables.map(d => ({
        id: d.id,
        backendId: d.id,
        text: d.title,
        done: d.status === 'done',
        conf: Boolean(d.is_confirmed)
      }));
    }

    if (Array.isArray(detail.alerts)) {
      base.scopeAlerts = detail.alerts
        .filter(a => !a.is_resolved && (a.alert_type === 'scope_expansion' || a.alert_type === 'deferred_scope'))
        .map(a => `${a.title}: ${a.description}`);
      base.conflicts = detail.alerts
        .filter(a => !a.is_resolved && (a.alert_type === 'deadline_conflict' || a.alert_type === 'budget_conflict'))
        .map(a => `${a.title}: ${a.description}`);
    }

    base.backendMeta = {
      current_version: detail.current_version || 1,
      readiness_score: detail.readiness_score ?? 0,
      risk_level: detail.risk_level || 'medium',
      extraction_engine: detail.extraction_engine || 'rule_engine',
      fallback_used: Boolean(detail.fallback_used),
      questions: detail.questions || [],
      alerts: detail.alerts || [],
      review_profile: detail.review_profile || null,
      approvals: detail.approvals || [],
      stats: detail.stats || null
    };
    return base;
  }

  /* --------------------------------------------------------------------------
     APPLICATION BOOT & UI CONTROLLERS
     -------------------------------------------------------------------------- */
  window.addEventListener('DOMContentLoaded', () => {
    const { data: loadedData, error: loadErr } = loadAppData();
    let appData = loadedData;
    if (loadErr) showBanner(`Saved workspace could not be loaded (${loadErr}). Started a clean session.`);

    let closedTabUndo = null;
    let saveTimer = null;
    let officeCanvas = null;

    function scheduleSave() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const res = saveAppDataNow(appData);
        if (!res.ok) showBanner(res.error);
      }, 350);
    }

    function getActiveProject() {
      const found = appData.projects.find(p => p.id === appData.currentProjectId);
      if (found) return found;
      appData.currentProjectId = appData.projects[0].id;
      return appData.projects[0];
    }

    const state = new Proxy({}, {
      get(_, prop) {
        const proj = getActiveProject();
        if (Object.prototype.hasOwnProperty.call(proj, prop)) return proj[prop];
        return appData[prop];
      },
      set(_, prop, val) {
        const proj = getActiveProject();
        if (Object.prototype.hasOwnProperty.call(proj, prop)) { proj[prop] = val; return true; }
        appData[prop] = val;
        return true;
      }
    });

    function getNextStepIdx() {
      for (let i = 0; i < 5; i++) if (!state.cleared[i]) return i;
      return 5;
    }

    function applyThemeUI(isDark) {
      document.documentElement.classList.toggle('dark', isDark);
      const tBtn = document.getElementById('theme-btn');
      tBtn.textContent = isDark ? '☀️' : '🌙';
      tBtn.setAttribute('aria-label', isDark ? 'Switch to Light mode' : 'Switch to Dark mode');
      document.getElementById('shift-label').textContent = isDark ? 'DARK MODE · REQUIREMENT WORKSPACE' : 'LIGHT MODE · REQUIREMENT WORKSPACE';
      officeCanvas?.applyTheme?.(isDark);
    }

    const savedTheme = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyThemeUI(savedTheme ? savedTheme === 'dark' : prefersDark);

    const welcomeDialog = createDialogController(document.getElementById('welcome-overlay'), () => {
      appData.hasSeenWelcome = true;
      scheduleSave();
    });
    const allProjectsDialog = createDialogController(document.getElementById('all-projects-modal'));
    function renderAllProjectsList() {
      const list = document.getElementById('all-projects-list');
      const canDelete = appData.projects.length > 1;
      list.replaceChildren(...appData.projects.map(p => {
        const active = p.id === appData.currentProjectId;
        const isOpenTab = (appData.openTabIds || []).includes(p.id);
        const sum = computeClaritySummary(p);
        const actions = [
          el('button', {
            type: 'button',
            className: `btn btn-sm ${active ? 'btn-emerald' : 'btn-sky'}`,
            onClick: () => { switchProject(p.id); allProjectsDialog.close(); }
          }, active ? '✓ Active' : isOpenTab ? 'Switch' : 'Open Tab'),
          el('button', {
            type: 'button',
            className: 'btn btn-sm',
            onClick: () => { allProjectsDialog.close(); openProjModal('rename', p.id, p.name); }
          }, 'Rename')
        ];
        if (canDelete) {
          actions.push(el('button', {
            type: 'button',
            className: 'btn btn-sm btn-danger',
            onClick: () => {
              allProjectsDialog.close();
              openConfirm({
                title: 'Delete Project Permanently?',
                message: `Delete "${p.name}" from All Projects?`,
                confirmLabel: 'Delete',
                onConfirm: () => deleteProjectPermanent(p.id)
              });
            }
          }, 'Delete'));
        }
        const catMeta = PROJECT_CATEGORIES[p.category] || PROJECT_CATEGORIES.general;
        return el('div', { className: 'card-sub row-between', style: { borderColor: active ? catMeta.color : 'var(--border)', borderLeft: `4px solid ${catMeta.color}` } },
          el('div', {},
            el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
              el('span', { className: 'cat-pill', style: { '--tab-color': catMeta.color } }, catMeta.label),
              el('span', { style: { fontSize: '14px', fontWeight: '700' } }, p.name)),
            el('div', { className: 'mono-copy' }, `${sum.band} · ${sum.coreConfirmed}/${sum.coreTotal} confirmed · ${p.cleared.filter(Boolean).length}/5 desks`)),
          el('div', { className: 'btn-group' }, ...actions));
      }));
    }

    let projModalState = { mode: 'create', targetId: null };
    const projDialog = createDialogController(document.getElementById('proj-modal'));
    const apiDialog = createDialogController(document.getElementById('api-modal'));
    const versionsDialog = createDialogController(document.getElementById('versions-modal'));
    const rulesDialog = createDialogController(document.getElementById('rules-modal'));
    let confirmAction = null;
    const confirmDialog = createDialogController(document.getElementById('confirm-modal'));

    function openConfirm({ title, message, confirmLabel, onConfirm }) {
      document.getElementById('confirm-modal-title').textContent = title;
      document.getElementById('confirm-modal-msg').textContent = message;
      document.getElementById('confirm-modal-ok').textContent = confirmLabel || 'Confirm';
      confirmAction = onConfirm;
      confirmDialog.open();
    }

    function openProjModal(mode, targetId = null, initialVal = '') {
      projModalState = { mode, targetId };
      document.getElementById('proj-modal-kicker').textContent = mode === 'rename' ? 'EDIT PROJECT' : 'NEW PROJECT TAB';
      document.getElementById('proj-modal-title').textContent = mode === 'rename' ? 'Edit Project' : 'Create New Project';
      const inp = document.getElementById('proj-modal-input');
      inp.value = initialVal;
      const catSel = document.getElementById('proj-modal-cat');
      catSel.replaceChildren(...Object.entries(PROJECT_CATEGORIES).map(([k, v]) => el('option', { value: k }, v.label)));
      const existing = mode === 'rename' ? appData.projects.find(x => x.id === targetId) : null;
      catSel.value = existing?.category || 'website';
      projDialog.open(inp);
    }

    function updatePersistBtn() {
      const btn = document.getElementById('persist-btn');
      btn.textContent = appData.persistEnabled ? 'Auto-Save: ON' : 'Auto-Save: OFF';
      btn.setAttribute('aria-pressed', String(appData.persistEnabled));
    }

    function renderProjectTabs() {
      const bar = document.getElementById('project-tabs');
      const openProjects = (appData.openTabIds || [])
        .map(id => appData.projects.find(p => p.id === id))
        .filter(Boolean);
      const canClose = openProjects.length > 1;
      const nodes = openProjects.map(p => {
        const active = p.id === appData.currentProjectId;
        const summary = computeClaritySummary(p);
        const catMeta = PROJECT_CATEGORIES[p.category] || PROJECT_CATEGORIES.general;
        const iconChar = summary.tone === 'conf' ? '✓' : summary.tone === 'unc' ? '!' : '○';
        const iconColor = summary.tone === 'conf' ? 'var(--conf)' : summary.tone === 'unc' ? 'var(--unc)' : 'var(--miss)';

        const tabBtn = el('button', {
          type: 'button',
          className: 'proj-tab-btn',
          role: 'tab',
          'aria-selected': String(active),
          onClick: () => switchProject(p.id)
        },
        el('span', { className: 'cat-pill', style: { '--tab-color': catMeta.color } }, catMeta.label),
        el('span', { className: 'tab-status-icon', style: { color: iconColor }, 'aria-hidden': 'true' }, iconChar),
        el('span', { className: 'proj-tab-name' }, p.name),
        el('span', { className: 'sr-only' }, ` (${catMeta.label}, ${summary.band})`));

        const renameBtn = el('button', {
          type: 'button',
          className: 'tab-action-btn',
          'aria-label': `Edit ${p.name}`,
          title: 'Edit name or category',
          onClick: () => openProjModal('rename', p.id, p.name)
        }, '✎');

        const groupChildren = [tabBtn, renameBtn];
        if (canClose) {
          groupChildren.push(el('button', {
            type: 'button',
            className: 'tab-action-btn tab-close-btn',
            'aria-label': `Close ${p.name} tab`,
            title: 'Close tab (stays in All Projects)',
            onClick: () => closeProjectTab(p.id)
          }, '×'));
        }
        return el('div', {
          className: `proj-tab-group ${active ? 'is-active' : ''}`,
          style: { '--tab-color': catMeta.color }
        }, ...groupChildren);
      });

      nodes.push(el('button', {
        type: 'button',
        className: 'proj-tab-add',
        onClick: () => openProjModal('create', null, `Client Project #${appData.projects.length + 1}`)
      }, '+ New Project'));

      bar.replaceChildren(...nodes);
    }

    const WORKFLOW_ORDER = [0, 5, 1, 2, 3, 4];

    const DESK_META = [
      { title: 'Intake & Sources', kicker: 'PASTE, UPLOAD OR CLEAN', accent: '#FF5533', hint: 'Paste any email/chat (or pick an optional example), choose Role & Type, clean WhatsApp noise, then click Analyze Now (Ctrl+Enter).' },
      { title: 'Evidence & Audit', kicker: 'GROUNDING & 4-READER CHECK', accent: '#F59E0B', hint: 'Search or filter by category, switch to Chat Bubbles, run the 4-Reader Simulator on vague words, and verify 100% Grounded quotes.' },
      { title: 'Risks & Dependency Graph', kicker: 'READY VS. BLOCKED WORK', accent: '#A855F7', hint: 'Explore the 3-column Dependency Graph (Ready vs. Blocked), deconstruct "Like X" references, Icebergs, Red Flags & Cross-File Conflicts.' },
      { title: 'Project Brief & Sitemap', kicker: 'STRICT BRIEF & CLIENT VIEW', accent: '#38BDF8', hint: 'Toggle Internal Edit vs. Client View, check the Draft Sitemap, verify DoD pass/fail items, share a zero-login link, or export PDF.' },
      { title: 'MCQs, Reply & Shield', kicker: 'ANSWER, PROTECT & FOLLOW UP', accent: '#22C55E', hint: 'Answer tailored A/B/C MCQs inline, check your draft reply before sending, track version diffs, or catch "quick favor" scope creep.' },
      { title: 'Live Call Companion', kicker: 'REAL-TIME MEETING CAPTURE', accent: '#06B6D4', hint: 'Capture meeting audio/notes live with real-time red-flag & festival-date detection, then send directly into Analysis.' }
    ];

    let lastFocusedBeforeDrawer = null;

    const topHudEl = document.getElementById('top-hud');
    if (topHudEl && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        document.documentElement.style.setProperty('--hud-h', `${topHudEl.offsetHeight}px`);
      }).observe(topHudEl);
    }

    function hasAnalysisData(proj = getActiveProject()) {
      return Array.isArray(proj?.items) && proj.items.length > 0;
    }

    function renderHUD() {
      const proj = getActiveProject();
      const analyzed = hasAnalysisData(proj);
      document.body.classList.toggle('br-no-analysis', !analyzed);
      const summary = computeClaritySummary(proj);
      document.getElementById('hud-clarity').textContent = summary.band;
      document.getElementById('hud-verified').textContent = String(summary.confirmedCount);
      document.getElementById('hud-hazards').textContent = String(summary.unclearCount + summary.missingCount);
      document.getElementById('hud-desks').textContent = `${state.cleared.filter(Boolean).length} reviewed`;

      const nextIdx = getNextStepIdx();
      const isDrawerOpen = document.body.classList.contains('drawer-open');
      for (let i = 0; i < 6; i++) {
        const badge = document.getElementById(`dock-st-${i}`);
        const btn = document.querySelector(`.dock-btn[data-st="${i}"]`);
        if (!btn) continue;
        const lockedByNoAnalysis = !analyzed && i >= 1 && i <= 4;
        btn.classList.toggle('is-hidden', lockedByNoAnalysis);
        const isSelected = isDrawerOpen && appData.activeDesk === i;
        btn.classList.toggle('is-selected', isSelected);
        btn.classList.toggle('is-cleared', Boolean(state.cleared[i]));
        btn.classList.toggle('is-next', !isDrawerOpen && i === nextIdx);
        if (isSelected) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
        if (badge) {
          if (i === 5) {
            badge.className = isSelected ? 'stamp stamp-accent' : 'stamp stamp-ink';
            badge.textContent = isSelected ? 'LIVE' : 'READY';
          } else if (state.cleared[i]) { badge.className = 'stamp stamp-conf'; badge.textContent = 'DONE ✓'; }
          else if (isSelected) { badge.className = 'stamp stamp-accent'; badge.textContent = 'ACTIVE'; }
          else if (!isDrawerOpen && i === nextIdx) { badge.className = 'stamp stamp-accent'; badge.textContent = i === 0 ? 'START HERE' : 'NEXT'; }
          else { badge.className = 'stamp stamp-ink'; badge.textContent = 'WAITING'; }
        }
      }
      const nextBtn = document.getElementById('drawer-next-btn');
      if (nextBtn) {
        const visibleOrder = analyzed ? WORKFLOW_ORDER : [0, 5];
        const pos = visibleOrder.indexOf(appData.activeDesk);
        nextBtn.classList.toggle('is-hidden', false);
        nextBtn.textContent = pos >= visibleOrder.length - 1 ? 'Share Link →' : 'Next →';
      }
      renderProjectTabs();
      officeCanvas?.updateVisuals?.();
    }

    function renderAuditSection() {
      const activeProj = getActiveProject();
      const summary = computeClaritySummary(activeProj);
      const scoreLabel = document.getElementById('audit-score-label');
      const hasBackendScore = activeProj?.backendMeta && typeof activeProj.backendMeta.readiness_score === 'number';
      if (scoreLabel) {
        scoreLabel.textContent = hasBackendScore ? 'READINESS SCORE' : 'CORE FIELDS CONFIRMED';
      }
      document.getElementById('audit-score').textContent = hasBackendScore
        ? `${activeProj.backendMeta.readiness_score}/100 · ${summary.coreConfirmed}/${summary.coreTotal} Core`
        : `${summary.coreConfirmed}/${summary.coreTotal} Confirmed`;
      const ring = document.getElementById('audit-ring-fill');
      if (ring) {
        ring.style.strokeDashoffset = String(132 - (132 * summary.ratio) / 100);
        ring.style.stroke = summary.tone === 'conf' ? 'var(--conf)' : summary.tone === 'unc' ? 'var(--unc)' : 'var(--miss)';
      }
      const rb = document.getElementById('audit-risk-badge');
      rb.className = `stamp stamp-${summary.tone}`;
      rb.textContent = summary.band;

      const hlBox = document.getElementById('audit-source-hl');
      const src = state.sourceText || '';
      if (!src) {
        hlBox.replaceChildren(el('span', { style: { color: 'var(--ink-muted)' } }, 'No client message loaded.'));
      } else {
        const spans = (state.items || []).filter(i => i.spanIndex >= 0 && i.spanLength > 0).sort((a, b) => a.spanIndex - b.spanIndex);
        const frag = [];
        let cursor = 0;
        for (const item of spans) {
          if (item.spanIndex < cursor) continue;
          if (item.spanIndex > cursor) frag.push(src.slice(cursor, item.spanIndex));
        const markEl = el('mark', {
          id: `hl-${item.id}`,
          className: item.status === STATUS.CONFIRMED ? 'hl-conf' : 'hl-unc',
          title: `Click to inspect: ${item.label}`,
          tabindex: '0',
          role: 'button',
          onClick: () => {
            if (item.quote) {
              window.__BR_ACTIVE_READER_PHRASE = item.quote;
              try { window.dispatchEvent(new CustomEvent('briefready:rendered', { detail: { project: activeProj } })); } catch { /* ignore */ }
            }
            const cardEl = document.getElementById(`finding-card-${item.id}`);
            if (cardEl) {
              cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              cardEl.classList.remove('is-pulse');
              void cardEl.offsetWidth;
              cardEl.classList.add('is-pulse');
              setTimeout(() => cardEl.classList.remove('is-pulse'), 1800);
            }
          },
          onKeydown: e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              document.getElementById(`finding-card-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        }, src.slice(item.spanIndex, item.spanIndex + item.spanLength));
        frag.push(markEl);
          cursor = item.spanIndex + item.spanLength;
        }
        if (cursor < src.length) frag.push(src.slice(cursor));
        hlBox.replaceChildren(...frag);
      }

      const counts = { all: state.items.length, confirmed: summary.confirmedCount, unclear: summary.unclearCount, missing: summary.missingCount };
      document.querySelectorAll('#audit-filters button').forEach(btn => {
        const f = btn.dataset.filter;
        btn.setAttribute('aria-pressed', String(state.filter === f));
        btn.textContent = `${f.toUpperCase()} (${counts[f]})`;
      });

      const rows = state.filter === 'all' ? state.items : state.items.filter(i => i.status === state.filter);
      const listEl = document.getElementById('audit-list');
      if (!rows.length) {
        listEl.replaceChildren(el('div', { className: 'card-sub mono-copy', style: { textAlign: 'center' } }, 'No items in this filter.'));
        return;
      }

      listEl.replaceChildren(...rows.map(item => {
        const sc = item.status === STATUS.CONFIRMED ? 'stamp-conf' : item.status === STATUS.UNCLEAR ? 'stamp-unc' : 'stamp-miss';
        const icon = item.status === STATUS.CONFIRMED ? '✓ ' : item.status === STATUS.UNCLEAR ? '! ' : '✕ ';
        const sourceLabel = item.sourceType === 'exact_quote' ? 'EXACT QUOTE' : item.sourceType === 'reply_quote' ? 'CLIENT REPLY' : item.sourceType === 'gap' ? 'NOT IN SOURCE' : 'INFERRED';
        const originLabel = item.origin === 'gemini' ? 'GEMINI' : item.origin === 'rule_engine' ? 'RULE' : item.origin === 'template_gap' ? 'GAP' : item.origin === 'human' ? 'MANUAL' : '';
        const originTone = item.origin === 'gemini' ? 'stamp-accent' : item.origin === 'template_gap' ? 'stamp-miss' : 'stamp-ink';
        const topBadges = [
          el('span', { className: `stamp ${sc}` }, icon + item.status),
          el('span', { className: 'mono-label' }, CATEGORY_LABELS[item.cat] || item.cat)
        ];
        if (item.priority) topBadges.push(el('span', { className: 'stamp stamp-ink' }, item.priority));
        if (originLabel) topBadges.push(el('span', { className: `stamp ${originTone}` }, originLabel));
        const children = [
          el('div', { className: 'row-between', style: { marginBottom: '4px' } },
            el('div', { className: 'btn-group' }, ...topBadges),
            el('span', { className: 'mono-label' }, `[${sourceLabel}]`)),
          el('div', { style: { fontSize: '13px', fontWeight: '700' } }, item.label)
        ];
        if (item.quote) {
          children.push(el('blockquote', { className: 'mono-copy', style: { marginTop: '5px', paddingLeft: '8px', borderLeft: '2px solid var(--accent)' } }, `"${item.quote}"`));
        }
        children.push(el('div', { className: 'muted-copy', style: { fontSize: '12px', marginTop: '4px' } }, item.note));
        const proj = getActiveProject();
        if (apiConfig.online && proj.backendId && item.backendId) {
          const revBtn = el('button', {
            type: 'button',
            className: `btn btn-sm ${item.humanReviewed ? 'btn-emerald' : 'btn-subtle'}`,
            onClick: async e => {
              e.stopPropagation();
              try {
                const updated = await apiFetch(`/api/v1/projects/${proj.backendId}/findings/${item.backendId}`, {
                  method: 'PATCH',
                  body: { human_reviewed: !item.humanReviewed }
                });
                item.humanReviewed = Boolean(updated.human_reviewed);
                renderAuditSection();
                renderBackendSignoffBar();
                toast(item.humanReviewed ? 'FINDING MARKED REVIEWED' : 'REVIEW CLEARED');
              } catch (err) { toast(`REVIEW ERROR: ${err.message}`); }
            }
          }, item.humanReviewed ? '✓ Reviewed' : 'Mark Reviewed');
          const confBtn = item.status !== STATUS.CONFIRMED ? el('button', {
            type: 'button',
            className: 'btn btn-sm btn-sky',
            onClick: async e => {
              e.stopPropagation();
              try {
                const body = { status: 'confirmed', human_reviewed: true };
                if (!item.quote) body.human_notes = 'Manually confirmed via BriefReady Studio';
                const updated = await apiFetch(`/api/v1/projects/${proj.backendId}/findings/${item.backendId}`, {
                  method: 'PATCH',
                  body
                });
                item.status = updated.status;
                item.humanReviewed = Boolean(updated.human_reviewed);
                renderAuditSection();
                renderMirrorSection();
                renderDispatchSection();
                renderHUD();
                renderBackendSignoffBar();
                toast('FINDING CONFIRMED ON BACKEND');
              } catch (err) { toast(`CONFIRM ERROR: ${err.message}`); }
            }
          }, '✓ Confirm') : null;
          const actRow = el('div', { className: 'btn-group', style: { marginTop: '8px' } }, revBtn);
          if (confBtn) actRow.appendChild(confBtn);
          children.push(actRow);
        }
        return el('div', {
          id: `finding-card-${item.id}`,
          className: 'card finding-card-item',
          style: { textAlign: 'left', width: '100%', cursor: 'pointer', color: 'inherit', fontFamily: 'inherit' },
          onClick: () => {
            if (item.quote) {
              window.__BR_ACTIVE_READER_PHRASE = item.quote;
              try { window.dispatchEvent(new CustomEvent('briefready:rendered', { detail: { project: getActiveProject() } })); } catch { /* ignore */ }
            }
            flashQuote(item.id);
          }
        }, ...children);
      }));
    }

    function renderMirrorSection() {
      const proj = getActiveProject();
      const bAlerts = apiConfig.online && proj.backendId ? (proj.backendMeta?.alerts || []) : [];
      const openAlerts = bAlerts.filter(a => !a.is_resolved);
      const gaps = (state.items || []).filter(i => i.cPic && i.dPic);
      const riskPill = document.getElementById('desk3-risk-pill');
      const totalRisks = gaps.length + openAlerts.length;
      if (riskPill) {
        riskPill.className = `stamp ${totalRisks > 0 ? 'stamp-miss' : 'stamp-conf'}`;
        riskPill.textContent = totalRisks > 0 ? `${totalRisks} RISK${totalRisks === 1 ? '' : 'S'}` : '0 RISKS';
      }

      const alertsBox = document.getElementById('desk3-alerts-box');
      if (alertsBox) {
        if (bAlerts.length) {
          alertsBox.classList.remove('is-hidden');
          alertsBox.replaceChildren(
            el('div', { className: 'row-between' },
              el('span', { className: 'mono-label', style: { color: openAlerts.length ? 'var(--miss)' : 'var(--conf)' } },
                `SCOPE INTELLIGENCE ALERTS (${openAlerts.length} OPEN / ${bAlerts.length} TOTAL)`)),
            ...bAlerts.map(a => {
              const sevTone = (a.severity === 'critical' || a.severity === 'high') ? 'stamp-miss' : 'stamp-unc';
              return el('div', { className: 'card-sub row-between', style: { opacity: a.is_resolved ? '0.65' : '1', gap: '10px' } },
                el('div', { style: { flex: '1', minWidth: '0' } },
                  el('div', { className: 'btn-group', style: { marginBottom: '3px' } },
                    el('span', { className: `stamp ${a.is_resolved ? 'stamp-conf' : sevTone}` }, a.is_resolved ? 'RESOLVED' : (a.severity || 'MEDIUM').toUpperCase()),
                    el('span', { className: 'mono-label' }, String(a.alert_type || 'alert').replace(/_/g, ' '))),
                  el('div', { style: { fontSize: '12.5px', fontWeight: '700' } }, a.title),
                  el('div', { className: 'muted-copy', style: { fontSize: '12px' } }, a.description)),
                el('button', {
                  type: 'button',
                  className: `btn btn-sm ${a.is_resolved ? 'btn-subtle' : 'btn-emerald'}`,
                  onClick: async () => {
                    try {
                      const updated = await apiFetch(`/api/v1/projects/${proj.backendId}/alerts/${a.id}`, {
                        method: 'PATCH',
                        body: { is_resolved: !a.is_resolved, resolution_note: !a.is_resolved ? 'Resolved in BriefReady Studio' : '' }
                      });
                      Object.assign(a, updated);
                      renderMirrorSection();
                      renderDispatchSection();
                      renderBackendSignoffBar();
                      toast(updated.is_resolved ? 'ALERT RESOLVED' : 'ALERT REOPENED');
                    } catch (err) { toast(`ALERT ERROR: ${err.message}`); }
                  }
                }, a.is_resolved ? 'Reopen' : 'Resolve'));
            }));
        } else {
          alertsBox.classList.add('is-hidden');
          alertsBox.replaceChildren();
        }
      }

      const listEl = document.getElementById('mirror-list');
      if (!gaps.length) {
        listEl.replaceChildren(el('div', { className: 'card-sub mono-copy', style: { textAlign: 'center' } }, 'No ambiguity gaps detected.'));
        return;
      }
      listEl.replaceChildren(...gaps.map(item => {
        const badgeTone = item.status === STATUS.MISSING ? 'stamp-miss' : 'stamp-unc';
        const badgeText = item.status === STATUS.MISSING
          ? `MISSING ${item.priority || 'DECISION'}`
          : item.vague
            ? 'VAGUE / AMBIGUOUS RISK'
            : `${(item.status || 'UNCLEAR').toUpperCase()} RISK`;
        const frontStatus = item.status === STATUS.MISSING ? 'STATUS: MISSING DECISION' : 'STATUS: TO BE CONFIRMED';
        const wrap = el('div', {
          className: 'flip-wrap',
          role: 'button',
          tabindex: '0',
          'aria-pressed': 'false',
          'aria-label': `Compare interpretations for ${item.quote || item.label}`,
          onClick: () => toggleFlip(wrap),
          onKeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFlip(wrap); } }
        },
        el('div', { className: 'flip-inner' },
          el('div', { className: 'flip-face flip-front' },
            el('div', {},
              el('div', { className: 'row-between', style: { marginBottom: '6px' } },
                el('span', { className: `stamp ${badgeTone}` }, badgeText),
                el('span', { className: 'mono-label' }, 'FLIP ↻')),
              el('div', { className: 'mono-label' }, item.quote ? 'CLIENT WROTE' : 'MISSING TOPIC'),
              el('div', { style: { fontSize: '16px', fontWeight: '800', marginTop: '2px' } }, item.quote ? `"${item.quote}"` : item.label),
              el('p', { className: 'muted-copy', style: { marginTop: '6px' } }, item.note)),
            el('div', { className: 'row-between mono-label', style: { borderTop: '1px solid var(--border)', paddingTop: '6px' } },
              el('span', {}, frontStatus),
              el('span', {}, 'PRESS ENTER OR CLICK →'))),
          el('div', { className: 'flip-face flip-back' },
            el('div', { className: 'grid-2' },
              el('div', { className: 'card-sub' },
                el('div', { className: 'mono-label', style: { marginBottom: '4px' } }, 'CLIENT MAY PICTURE'),
                el('p', { className: 'muted-copy' }, item.cPic)),
              el('div', { className: 'card-sub' },
                el('div', { className: 'mono-label', style: { marginBottom: '4px' } }, 'BUILDER RISK / VIEW'),
                el('p', { className: 'muted-copy' }, item.dPic))),
            el('div', { className: 'row-between mono-label', style: { borderTop: '1px solid var(--border)', paddingTop: '6px' } },
              el('span', { className: 'stamp stamp-miss' }, 'NEEDS CLARIFICATION'),
              el('span', {}, 'RETURN ↻')))));
        return wrap;
      }));
    }

    function renderSignoffBanner() {
      const openBlockers = BRIEF_FIELDS.filter(f => !state.brief?.[f.key]?.confirmed);
      const sbEl = document.getElementById('signoff-banner');
      if (openBlockers.length) {
        sbEl.style.borderColor = 'var(--miss)';
        sbEl.style.background = 'color-mix(in srgb, var(--miss-bg) 48%, color-mix(in srgb, var(--panel) 88%, transparent))';
        sbEl.replaceChildren(
          el('div', {},
            el('div', { className: 'mono-label', style: { color: 'var(--miss)' } }, 'SCOPE COMPLETENESS CHECK'),
            el('div', { style: { fontSize: '13.5px', fontWeight: '800', color: 'var(--ink)' } }, `${openBlockers.length} unconfirmed field(s)`),
            el('div', { style: { fontSize: '12.5px', color: 'var(--ink-muted)', marginTop: '2px' } }, `Unconfirmed: ${openBlockers.map(b => b.label).join(', ')}`)),
          el('span', { className: 'stamp stamp-miss' }, '✕ INCOMPLETE'));
      } else {
        sbEl.style.borderColor = 'var(--conf)';
        sbEl.style.background = 'color-mix(in srgb, var(--conf-bg) 46%, color-mix(in srgb, var(--panel) 88%, transparent))';
        sbEl.replaceChildren(
          el('div', {},
            el('div', { className: 'mono-label', style: { color: 'var(--conf)' } }, 'SCOPE COMPLETENESS CHECK'),
            el('div', { style: { fontSize: '13.5px', fontWeight: '800', color: 'var(--ink)' } }, 'All core fields are marked confirmed'),
            el('div', { style: { fontSize: '12.5px', color: 'var(--ink-muted)', marginTop: '2px' } }, 'Obtain explicit written client approval before starting work.')),
          el('span', { className: 'stamp stamp-conf' }, '✓ COMPLETE'));
      }
      renderBackendSignoffBar();
    }

    async function renderBackendSignoffBar() {
      const bar = document.getElementById('backend-signoff-bar');
      if (!bar) return;
      const proj = getActiveProject();
      if (!apiConfig.online || !proj.backendId) {
        bar.classList.add('is-hidden');
        bar.replaceChildren();
        return;
      }
      try {
        const check = await apiFetch(`/api/v1/projects/${proj.backendId}/approvals/check`);
        bar.classList.remove('is-hidden');
        const profileSelect = el('select', {
          'aria-label': 'Review profile',
          style: { width: 'auto', padding: '4px 8px', fontSize: '12px' },
          onChange: async e => {
            try {
              await apiFetch(`/api/v1/projects/${proj.backendId}/review-profile`, {
                method: 'PUT',
                body: { profile_name: e.target.value }
              });
              toast(`PROFILE: ${e.target.value.toUpperCase()}`);
              renderBackendSignoffBar();
            } catch (err) { toast(`PROFILE ERROR: ${err.message}`); }
          }
        },
        el('option', { value: 'freelancer_standard' }, 'Freelancer Standard'),
        el('option', { value: 'agency_strict' }, 'Agency Strict'),
        el('option', { value: 'mvp_fast_track' }, 'MVP Fast Track'));
        profileSelect.value = check.profile_name || 'freelancer_standard';

        const approveBtn = el('button', {
          type: 'button',
          className: `btn btn-sm ${check.can_approve ? 'btn-emerald' : 'btn-amber'}`,
          onClick: async () => {
            let actorName = 'Workspace Reviewer';
            let actorRole = 'freelancer';
            try {
              const u = JSON.parse(localStorage.getItem('briefready_auth_user') || 'null');
              if (u?.name) actorName = u.name;
              if (u?.role) actorRole = u.role === 'client' ? 'client' : 'freelancer';
            } catch { /* ignore */ }
            try {
              await apiFetch(`/api/v1/projects/${proj.backendId}/approvals`, {
                method: 'POST',
                body: {
                  decision: check.can_approve ? 'approved' : 'changes_requested',
                  approver_name: actorName,
                  approver_role: actorRole,
                  notes: check.can_approve ? 'Approved via BriefReady Studio' : `${check.blocker_count} blocker(s) open`
                }
              });
              toast(check.can_approve ? 'PROJECT APPROVED ON BACKEND' : 'LOGGED CHANGES REQUESTED');
              renderBackendSignoffBar();
              if (!check.can_approve) openRulesModal(proj);
            } catch (err) { toast(`APPROVAL BLOCKED: ${err.message}`); }
          }
        }, check.can_approve ? '✓ Approve Sign-Off' : `Request Changes (${check.blocker_count})`);

        const versionsBtn = el('button', {
          type: 'button',
          className: 'btn btn-sm btn-sky',
          onClick: () => openVersionsModal(proj)
        }, `History (v${check.version_number})`);

        const rulesBtn = el('button', {
          type: 'button',
          className: 'btn btn-sm btn-violet',
          onClick: () => openRulesModal(proj)
        }, 'Rules & Audit');

        const humanizeBlocker = (code) => String(code || 'blocker')
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase());
        const blockerNodes = Array.isArray(check.blockers) && check.blockers.length
          ? [el('div', { style: { width: '100%', display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px', paddingTop: '6px', borderTop: '1px solid var(--border)' } },
              ...check.blockers.slice(0, 6).map(b => el('span', { className: 'stamp stamp-miss', title: b.reason || b.message || '' }, `✕ ${b.title || b.label || b.message || humanizeBlocker(b.code)}`)))]
          : [];

        bar.replaceChildren(
          el('div', { className: 'btn-group', style: { flexWrap: 'wrap' } },
            el('span', { className: 'stamp stamp-ink' }, `v${check.version_number}`),
            el('span', { className: 'mono-label' }, `Engine: ${proj.backendMeta?.extraction_engine || 'rule_engine'}`),
            el('span', { className: `stamp ${check.can_approve ? 'stamp-conf' : 'stamp-miss'}` },
              check.can_approve ? 'READY TO APPROVE' : `${check.blocker_count} BLOCKER(S)`)),
          el('div', { className: 'btn-group', style: { flexWrap: 'wrap' } }, profileSelect, versionsBtn, rulesBtn, approveBtn),
          ...blockerNodes);
      } catch {
        bar.classList.add('is-hidden');
      }
    }

    function renderBriefSection() {
      renderSignoffBanner();
      const fieldsEl = document.getElementById('brief-fields');
      fieldsEl.replaceChildren(...BRIEF_FIELDS.map(f => {
        const entry = state.brief[f.key] || { value: '', confirmed: false, source: 'none' };
        const inputId = `brief-inp-${f.key}`;
        const statusBadge = el('span', { className: `stamp ${entry.confirmed ? 'stamp-conf' : 'stamp-miss'}` }, entry.confirmed ? '✓ CONFIRMED' : '✕ TO BE CONFIRMED');
        const confirmBtn = el('button', {
          type: 'button',
          className: `btn btn-sm ${entry.confirmed ? '' : 'btn-emerald'}`,
          onClick: () => {
            const cur = state.brief[f.key] || { value: '', confirmed: false, source: 'none' };
            if (!cur.value.trim()) { toast('TYPE A VALUE FIRST'); return; }
            cur.confirmed = !cur.confirmed;
            cur.source = cur.confirmed ? 'manual_confirmed' : 'manual_draft';
            state.brief[f.key] = cur;
            markDeskCleared(3);
            renderSignoffBanner();
            renderHUD();
            scheduleSave();
            if (apiConfig.online && state.backendId) {
              const patch = {};
              if (f.key === 'summary' && cur.confirmed) patch.brief_summary = cur.value;
              if (f.key === 'contentOwner' && cur.confirmed) patch.content_owner = cur.value;
              if (f.key === 'deadline' && cur.confirmed && /^\d{4}-\d{2}-\d{2}$/.test(cur.value.trim())) {
                patch.target_deadline = cur.value.trim();
              }
              if (f.key === 'budget' && cur.confirmed) {
                const bp = parseBriefBudgetInput(cur.value);
                if (bp) {
                  patch.budget_amount = bp.amount;
                  patch.budget_currency = bp.currency;
                }
              }
              // Also persist full markdown brief snapshot for pages/features/DoD edits.
              patch.brief_markdown = buildMarkdownExport(getActiveProject());
              if (Object.keys(patch).length) {
                apiFetch(`/api/v1/projects/${state.backendId}`, { method: 'PATCH', body: patch })
                  .then(() => { toast('BRIEF SAVED TO DB'); renderBackendSignoffBar(); })
                  .catch(() => {});
              }
            }
          }
        }, entry.confirmed ? 'Unconfirm' : '✓ Confirm');

        const inp = el('input', {
          id: inputId,
          type: 'text',
          value: entry.value || '',
          placeholder: 'TO BE CONFIRMED — type here, then click Confirm Fact',
          onInput: e => {
            state.brief[f.key] = { value: e.target.value, confirmed: false, source: e.target.value.trim() ? 'manual_draft' : 'none' };
            statusBadge.className = 'stamp stamp-miss';
            statusBadge.textContent = '✕ DRAFT (UNCONFIRMED)';
            confirmBtn.textContent = 'Confirm Fact';
            markDeskCleared(3);
            renderSignoffBanner();
            scheduleSave();
          }
        });

        return el('div', { className: 'card-sub' },
          el('div', { className: 'row-between', style: { marginBottom: '6px' } },
            el('label', { for: inputId, className: 'mono-label' }, f.label),
            el('div', { className: 'btn-group' }, statusBadge, confirmBtn)),
          inp);
      }));
      renderChecklist();
    }

    function renderChecklist() {
      const box = document.getElementById('checklist-box');
      const items = state.checklist || [];
      const prog = document.getElementById('checklist-progress');
      if (prog) {
        const doneCount = items.filter(i => i.done).length;
        const confCount = items.filter(i => i.conf).length;
        prog.textContent = `${doneCount}/${items.length} done · ${confCount} confirmed`;
      }
      box.replaceChildren(...items.map(item => {
        const saveTitle = () => {
          if (apiConfig.online && state.backendId && item.backendId && item.text.trim()) {
            apiFetch(`/api/v1/projects/${state.backendId}/deliverables/${item.backendId}`, {
              method: 'PATCH',
              body: { title: item.text.trim() }
            }).catch(() => {});
          }
        };
        const textInp = el('input', {
          type: 'text',
          'aria-label': 'Deliverable description',
          value: item.text,
          style: { flex: '1', padding: '5px 8px', textDecoration: item.done ? 'line-through' : 'none', opacity: item.done ? '0.6' : '1' },
          onInput: e => { item.text = e.target.value; scheduleSave(); },
          onBlur: saveTitle,
          onKeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }
        });
        const badgeOrBtn = item.conf
          ? el('span', { className: 'stamp stamp-conf' }, '✓ CONF')
          : el('button', {
            type: 'button',
            className: 'btn btn-sm',
            onClick: () => {
              item.conf = true;
              markDeskCleared(3);
              renderChecklist();
              scheduleSave();
              if (apiConfig.online && state.backendId && item.backendId) {
                apiFetch(`/api/v1/projects/${state.backendId}/deliverables/${item.backendId}`, { method: 'PATCH', body: { is_confirmed: true } }).catch(() => {});
              }
            }
          }, 'Confirm');

        return el('div', { className: 'card-sub', style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px' } },
          el('input', {
            type: 'checkbox',
            checked: item.done,
            'aria-label': `Mark "${item.text}" complete`,
            style: { width: '16px', height: '16px', cursor: 'pointer', accentColor: 'var(--accent)' },
            onChange: e => {
              item.done = e.target.checked;
              textInp.style.textDecoration = item.done ? 'line-through' : 'none';
              textInp.style.opacity = item.done ? '0.6' : '1';
              markDeskCleared(3);
              scheduleSave();
              if (apiConfig.online && state.backendId && item.backendId) {
                apiFetch(`/api/v1/projects/${state.backendId}/deliverables/${item.backendId}`, { method: 'PATCH', body: { status: item.done ? 'done' : 'pending' } }).catch(() => {});
              }
            }
          }),
          textInp,
          badgeOrBtn,
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-danger',
            'aria-label': `Delete "${item.text}"`,
            onClick: () => {
              state.checklist = state.checklist.filter(x => x.id !== item.id);
              renderChecklist();
              scheduleSave();
              if (apiConfig.online && state.backendId && item.backendId) {
                apiFetch(`/api/v1/projects/${state.backendId}/deliverables/${item.backendId}`, { method: 'DELETE' }).catch(() => {});
              }
            }
          }, '×'));
      }));
    }

    function renderDispatchSection() {
      const qPre = document.getElementById('questions-pre');
      const rawQuestions = buildQuestionsText(getActiveProject());
      if (qPre) {
        qPre.dataset.brRawCopy = rawQuestions;
        qPre.dataset.brPlainBackup = rawQuestions;
        qPre.dataset.brMcqActive = '0';
        const waBold = state.fmt === 'whatsapp' || state.fmt === 'slack';
        if (window.BriefReadyMD) window.BriefReadyMD.render(qPre, rawQuestions, { compact: true, whatsappBold: waBold });
        else qPre.textContent = rawQuestions;
      }
      document.querySelectorAll('.fmt-btn').forEach(b => {
        const on = b.dataset.fmt === state.fmt;
        b.setAttribute('aria-pressed', String(on));
        b.style.background = on ? 'var(--ink)' : 'var(--panel)';
        b.style.color = on ? 'var(--panel)' : 'var(--ink)';
      });

      const proj = getActiveProject();
      const bAlerts = apiConfig.online && proj.backendId ? (proj.backendMeta?.alerts || []) : [];
      const hasBackendAlerts = bAlerts.length > 0;

      const conflictsBox = document.getElementById('conflicts-box');
      if (!hasBackendAlerts && state.conflicts?.length) {
        conflictsBox.classList.remove('is-hidden');
        conflictsBox.replaceChildren(
          el('div', { className: 'card-sub', style: { borderColor: 'var(--miss)', background: 'color-mix(in srgb, var(--miss-bg) 52%, var(--panel))' } },
            el('div', { className: 'mono-label', style: { color: 'var(--miss)', marginBottom: '4px' } }, '✕ CONFLICT WITH CONFIRMED FACT'),
            ...state.conflicts.map(c => el('div', { style: { fontSize: '12px', marginBottom: '2px' } }, `• ${c}`)),
            el('div', { className: 'muted-copy', style: { fontSize: '11px', marginTop: '4px' } }, 'Existing confirmed values were preserved. Update Project Brief manually if the client changed their mind.')));
      } else {
        conflictsBox.classList.add('is-hidden');
        conflictsBox.replaceChildren();
      }

      const saBox = document.getElementById('scope-alert-box');
      if (!hasBackendAlerts && state.scopeAlerts?.length) {
        saBox.classList.remove('is-hidden');
        saBox.replaceChildren(
          el('div', { className: 'card-sub', style: { borderColor: 'var(--unc)', background: 'color-mix(in srgb, var(--unc-bg) 52%, var(--panel))' } },
            el('div', { className: 'mono-label', style: { color: 'var(--unc)', marginBottom: '4px' } }, '! SCOPE EXPANSION ALERT'),
            ...state.scopeAlerts.map(a => el('div', { style: { fontSize: '12px', marginBottom: '2px' } }, `• ${a}`)),
            el('div', { className: 'muted-copy', style: { fontSize: '11px', marginTop: '4px' } }, 'New deliverables detected relative to the original request — reassess timeline & budget.')));
      } else {
        saBox.classList.add('is-hidden');
        saBox.replaceChildren();
      }

      const rdBox = document.getElementById('reply-diff');
      if (state.diffLog?.length) {
        rdBox.replaceChildren(...state.diffLog.map(l => el('div', { style: { padding: '5px 7px', marginBottom: '4px', background: 'var(--conf-bg)', color: 'var(--conf)', borderLeft: '2px solid var(--conf)' } }, l)));
      } else {
        rdBox.textContent = 'No reply applied yet.';
      }
      document.getElementById('undo-reply-btn').disabled = !(state.undoStack && state.undoStack.length > 0);

      const qBox = document.getElementById('backend-questions-list');
      const bQuestions = apiConfig.online && proj.backendId ? (proj.backendMeta?.questions || []) : [];
      if (qBox) {
        if (bQuestions.length) {
          qBox.classList.remove('is-hidden');
          qBox.replaceChildren(
            el('div', { className: 'mono-label' }, `CLARIFICATION QUESTIONS (${bQuestions.length})`),
            ...bQuestions.map(q => {
              const ansInp = el('input', {
                type: 'text',
                value: q.answer_text || '',
                placeholder: 'Type answer or note...',
                style: { flex: '1', padding: '5px 8px', fontSize: '12px' }
              });
              const ansBtn = el('button', {
                type: 'button',
                className: 'btn btn-sm btn-emerald',
                onClick: async () => {
                  try {
                    const updated = await apiFetch(`/api/v1/projects/${proj.backendId}/questions/${q.id}`, {
                      method: 'PATCH',
                      body: { status: 'answered', answer_text: ansInp.value.trim() || 'Answered' }
                    });
                    Object.assign(q, updated);
                    renderDispatchSection();
                    toast('QUESTION ANSWERED');
                  } catch (err) { toast(`ERROR: ${err.message}`); }
                }
              }, 'Answer');
              const togBtn = el('button', {
                type: 'button',
                className: 'btn btn-sm btn-subtle',
                onClick: async () => {
                  const nextSt = q.status === 'dismissed' ? 'open' : 'dismissed';
                  try {
                    const updated = await apiFetch(`/api/v1/projects/${proj.backendId}/questions/${q.id}`, {
                      method: 'PATCH',
                      body: { status: nextSt }
                    });
                    Object.assign(q, updated);
                    renderDispatchSection();
                    toast(`QUESTION ${nextSt.toUpperCase()}`);
                  } catch (err) { toast(`ERROR: ${err.message}`); }
                }
              }, q.status === 'dismissed' ? 'Reopen' : 'Dismiss');
              const stTone = q.status === 'answered' ? 'stamp-conf' : q.status === 'dismissed' ? 'stamp-ink' : 'stamp-unc';
              return el('div', { className: 'card-sub stack', style: { gap: '6px' } },
                el('div', { className: 'row-between' },
                  el('span', { className: 'stamp stamp-ink' }, q.priority || 'P2'),
                  el('span', { className: `stamp ${stTone}` }, (q.status || 'open').toUpperCase())),
                el('div', { style: { fontSize: '13px', fontWeight: '600' } }, q.question_text),
                el('div', { className: 'add-row' }, ansInp, ansBtn, togBtn));
            }));
        } else {
          qBox.classList.add('is-hidden');
          qBox.replaceChildren();
        }
      }

      const aBox = document.getElementById('backend-alerts-box');
      if (aBox) {
        if (bAlerts.length) {
          aBox.classList.remove('is-hidden');
          aBox.replaceChildren(
            el('div', { className: 'mono-label' }, `SCOPE INTELLIGENCE ALERTS (${bAlerts.filter(a => !a.is_resolved).length} OPEN)`),
            ...bAlerts.map(a => {
              const sevTone = (a.severity === 'critical' || a.severity === 'high') ? 'stamp-miss' : 'stamp-unc';
              return el('div', { className: 'card-sub row-between', style: { opacity: a.is_resolved ? '0.65' : '1' } },
                el('div', { style: { flex: '1', minWidth: '0' } },
                  el('div', { className: 'btn-group', style: { marginBottom: '3px' } },
                    el('span', { className: `stamp ${a.is_resolved ? 'stamp-conf' : sevTone}` }, a.is_resolved ? 'RESOLVED' : (a.severity || 'MEDIUM').toUpperCase()),
                    el('span', { className: 'mono-label' }, a.alert_type || 'alert')),
                  el('div', { style: { fontSize: '12.5px', fontWeight: '700' } }, a.title),
                  el('div', { className: 'muted-copy', style: { fontSize: '12px' } }, a.description)),
                el('button', {
                  type: 'button',
                  className: `btn btn-sm ${a.is_resolved ? 'btn-subtle' : 'btn-emerald'}`,
                  onClick: async () => {
                    try {
                      const updated = await apiFetch(`/api/v1/projects/${proj.backendId}/alerts/${a.id}`, {
                        method: 'PATCH',
                        body: { is_resolved: !a.is_resolved, resolution_note: !a.is_resolved ? 'Resolved in BriefReady Studio' : '' }
                      });
                      Object.assign(a, updated);
                      renderMirrorSection();
                      renderDispatchSection();
                      renderBackendSignoffBar();
                      toast(updated.is_resolved ? 'ALERT RESOLVED' : 'ALERT REOPENED');
                    } catch (err) { toast(`ALERT ERROR: ${err.message}`); }
                  }
                }, a.is_resolved ? 'Reopen' : 'Resolve'));
            }));
        } else {
          aBox.classList.add('is-hidden');
          aBox.replaceChildren();
        }
      }
    }

    function renderAllSections() {
      renderAuditSection();
      renderMirrorSection();
      renderBriefSection();
      renderDispatchSection();
      renderHUD();
      scheduleSave();
      try {
        window.dispatchEvent(new CustomEvent('briefready:rendered', { detail: { project: getActiveProject() } }));
      } catch { /* ignore */ }
    }

    function markDeskCleared(idx) {
      if (state.cleared[idx]) return;
      state.cleared[idx] = true;
      renderHUD();
      scheduleSave();
    }

    function selectDesk(idx) {
      if (!hasAnalysisData() && idx >= 1 && idx <= 4) {
        toast('ANALYZE A MESSAGE IN INTAKE FIRST');
        idx = 0;
      }
      const drawer = document.getElementById('desk-drawer');
      const wasClosed = !drawer.classList.contains('is-open');
      if (wasClosed) lastFocusedBeforeDrawer = document.activeElement;

      appData.activeDesk = idx;
      if (idx === 0) {
        const srcTa = document.getElementById('source-input');
        if (srcTa && srcTa.value !== (state.sourceText || '')) srcTa.value = state.sourceText || '';
      }
      const meta = DESK_META[idx] || DESK_META[0];
      document.documentElement.style.setProperty('--desk-accent', meta.accent);
      document.getElementById('drawer-kicker').textContent = meta.kicker;
      document.getElementById('drawer-title').textContent = meta.title;
      const hintBar = document.getElementById('drawer-hint-bar');
      if (hintBar && meta.hint) hintBar.textContent = meta.hint;
      const prevBtn = document.getElementById('drawer-prev-btn');
      const nextBtn = document.getElementById('drawer-next-btn');
      if (prevBtn) prevBtn.disabled = (hasAnalysisData() ? WORKFLOW_ORDER : [0, 5]).indexOf(idx) <= 0;
      if (nextBtn) {
        const ord = hasAnalysisData() ? WORKFLOW_ORDER : [0, 5];
        nextBtn.textContent = ord.indexOf(idx) >= ord.length - 1 ? 'Share Link →' : 'Next →';
        nextBtn.classList.remove('is-hidden');
      }
      document.querySelectorAll('.drawer-section').forEach((p, i) => p.classList.toggle('is-active', i === idx));
      drawer.className = `hud-surface is-open desk-mode-${idx}`;
      document.body.classList.add('drawer-open');
      if (window.innerWidth <= 768) {
        renderHUD();
        document.getElementById(`sec-${idx}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const dBody = drawer.querySelector('.drawer-body');
      if (dBody) dBody.scrollTo({ top: 0, behavior: 'smooth' });
      renderHUD();
      officeCanvas?.focusDesk?.(idx);
      if (wasClosed) setTimeout(() => document.getElementById('drawer-prev-btn')?.focus(), 60);
    }

    function closeDrawer() {
      document.getElementById('desk-drawer').classList.remove('is-open');
      document.body.classList.remove('drawer-open');
      renderHUD();
      if (lastFocusedBeforeDrawer && typeof lastFocusedBeforeDrawer.focus === 'function') {
        lastFocusedBeforeDrawer.focus();
        lastFocusedBeforeDrawer = null;
      }
    }

    function flashQuote(id) {
      const mark = document.getElementById(`hl-${id}`);
      if (mark) {
        mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
        mark.classList.remove('hl-flash');
        void mark.offsetWidth;
        mark.classList.add('hl-flash');
      } else {
        toast('MISSING ITEM — NOT IN SOURCE TEXT');
      }
    }

    function toggleFlip(wrap) {
      const next = !wrap.classList.contains('is-flipped');
      wrap.classList.toggle('is-flipped', next);
      wrap.setAttribute('aria-pressed', String(next));
      markDeskCleared(2);
    }

    function switchProject(id) {
      if (!appData.openTabIds.includes(id)) appData.openTabIds.push(id);
      appData.currentProjectId = id;
      if (!hasAnalysisData() && appData.activeDesk >= 1 && appData.activeDesk <= 4) {
        appData.activeDesk = 0;
        if (document.body.classList.contains('drawer-open')) selectDesk(0);
      }
      document.getElementById('source-input').value = state.sourceText || '';
      document.getElementById('reply-input').value = '';
      updateRestorePiiBtn();
      renderAllSections();
    }

    function closeProjectTab(id) {
      if ((appData.openTabIds || []).length <= 1) return;
      const idx = appData.openTabIds.indexOf(id);
      if (idx === -1) return;
      appData.openTabIds.splice(idx, 1);
      if (appData.currentProjectId === id) {
        appData.currentProjectId = appData.openTabIds[Math.max(0, idx - 1)];
      }
      document.getElementById('source-input').value = state.sourceText || '';
      document.getElementById('reply-input').value = '';
      updateRestorePiiBtn();
      renderAllSections();
      toast('TAB CLOSED (STILL IN ALL PROJECTS)');
    }

    function deleteProjectPermanent(id) {
      if (appData.projects.length <= 1) return;
      const idx = appData.projects.findIndex(x => x.id === id);
      if (idx === -1) return;
      const removed = appData.projects.splice(idx, 1)[0];
      appData.openTabIds = (appData.openTabIds || []).filter(tid => tid !== id);
      if (!appData.openTabIds.length) appData.openTabIds.push(appData.projects[0].id);
      closedTabUndo = { project: removed, idx };
      if (appData.currentProjectId === id) appData.currentProjectId = appData.openTabIds[0];
      if (apiConfig.online && removed.backendId) {
        apiFetch(`/api/v1/projects/${removed.backendId}`, { method: 'DELETE' }).catch(() => {});
      }
      document.getElementById('source-input').value = state.sourceText || '';
      document.getElementById('reply-input').value = '';
      updateRestorePiiBtn();
      renderAllSections();
      document.getElementById('error-banner-text').textContent = `Deleted "${removed.name}".`;
      document.getElementById('banner-undo-btn').classList.remove('is-hidden');
      document.getElementById('error-banner').classList.add('is-visible');
    }

    function updateRestorePiiBtn() {
      const btn = document.getElementById('restore-pii-btn');
      const hasMasked = state.rawUnmaskedText && state.rawUnmaskedText !== state.sourceText;
      btn.classList.toggle('is-hidden', !hasMasked);
    }

    async function ensureBackendProject(proj) {
      if (!apiConfig.online) return null;
      if (proj.backendId) return proj.backendId;
      const maskFlag = window.__BR_MASK_PII !== false;
      const created = await apiFetch('/api/v1/projects', {
        method: 'POST',
        body: {
          name: proj.name,
          project_type: toBackendType(proj.category),
          mask_pii: maskFlag,
          use_ai: apiConfig.engineMode !== 'local'
        }
      });
      proj.backendId = created.id;
      return created.id;
    }

    function updateApiStatusUI() {
      const btn = document.getElementById('api-status-btn');
      if (btn) {
        btn.textContent = apiConfig.online ? 'API: ONLINE' : 'API: LOCAL';
        btn.className = `btn btn-sm ${apiConfig.online ? 'btn-emerald' : 'btn-subtle'}`;
      }
      const st = document.getElementById('api-modal-status');
      if (st) {
        st.textContent = apiConfig.online
          ? `Verified connected to ${apiConfig.baseUrl}`
          : (apiConfig.lastError
            ? `Local offline mode (${apiConfig.lastError})`
            : `Not tested yet — click "Test & Sync" to probe ${apiConfig.baseUrl}`);
      }
    }

    async function checkBackendHealthAndSync(silent = true) {
      try {
        await apiFetch('/health', { timeoutMs: 25000 });
        apiConfig.online = true;
        apiConfig.lastError = '';
        // Only load previous projects when an individual profile is signed in with a backend Bearer token.
        let authToken = '';
        try { authToken = localStorage.getItem('briefready_auth_token') || ''; } catch { authToken = ''; }
        const hasRealSession = Boolean(authToken && !authToken.startsWith('local_'));
        if (hasRealSession) {
          const list = await apiFetch('/api/v1/projects?limit=50');
          if (Array.isArray(list) && list.length) {
            const details = await Promise.all(list.slice(0, 12).map(p => apiFetch(`/api/v1/projects/${p.id}`).catch(() => null)));
            details.filter(Boolean).forEach(detail => {
              const match = appData.projects.find(p => p.backendId === detail.id);
              if (match) {
                hydrateProjectFromBackend(detail, match);
              } else {
                const hp = hydrateProjectFromBackend(detail);
                appData.projects.push(hp);
                if (appData.openTabIds.length < 4 && !appData.openTabIds.includes(hp.id)) appData.openTabIds.push(hp.id);
              }
            });
            // Remove untouched blank starter tab when real saved projects exist for this profile
            if (appData.projects.length > 1) {
              const blankIdx = appData.projects.findIndex(p => p.id === 'proj_new' && !p.backendId && !(p.sourceText || '').trim() && !(p.items || []).length);
              if (blankIdx >= 0) {
                const removedId = appData.projects[blankIdx].id;
                appData.projects.splice(blankIdx, 1);
                appData.openTabIds = appData.openTabIds.filter(id => id !== removedId);
                if (appData.currentProjectId === removedId) appData.currentProjectId = appData.openTabIds[0] || appData.projects[0].id;
              }
            }
            document.getElementById('source-input').value = state.sourceText || '';
            renderAllSections();
          }
        }
        updateApiStatusUI();
        apiFetch('/api/v1/meta/transparency').then(meta => {
          const box = document.getElementById('welcome-transparency');
          if (!box || !meta) return;
          box.classList.remove('is-hidden');
          box.textContent = `AI & Privacy: ${meta.limitations_statement || 'Gemini-powered extraction with quote verification.'}`;
        }).catch(() => {});
        if (!silent) toast(hasRealSession ? 'PROFILE CONNECTED & SYNCED' : 'BACKEND CONNECTED (FRESH GUEST MODE)');
        return true;
      } catch (err) {
        apiConfig.online = false;
        apiConfig.lastError = err?.message || 'unreachable';
        updateApiStatusUI();
        if (!silent) toast(`BACKEND OFFLINE — USING LOCAL MODE`);
        return false;
      }
    }

    async function runAnalysis() {
      const ta = document.getElementById('source-input');
      const { text: val, truncated } = clampInput(ta.value.trim());
      if (!val) { toast('PASTE A CLIENT MESSAGE FIRST'); return; }
      if (truncated) { ta.value = val; toast(`INPUT TRUNCATED TO ${MAX_INPUT_LENGTH} CHARS`); }
      const proj = getActiveProject();
      const analyzeBtn = document.getElementById('analyze-btn');
      const prevBtnText = analyzeBtn ? analyzeBtn.textContent : '';

      const useAi = apiConfig.engineMode !== 'local';
      // Local Rules mode runs instantaneously in-browser (<25ms) — never blocks 10s on Render/TiDB!
      if (apiConfig.online && useAi) {
        if (analyzeBtn) {
          analyzeBtn.disabled = true;
          analyzeBtn.textContent = useAi ? 'Analyzing with Gemini...' : 'Analyzing locally...';
        }
        officeCanvas?.spawnPackets('#F59E0B', 4);
        toast(useAi ? 'ANALYZING WITH GEMINI — PLEASE WAIT...' : 'ANALYZING WITH LOCAL RULES...', true);
        const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let cancelledByUser = false;
        loaderCtrl.show({
          title: useAi ? 'Analyzing with Gemini AI...' : 'Analyzing with Local Rules...',
          stage: useAi ? 'Masking PII locally before sending...' : 'Extracting requirements deterministically...',
          hint: useAi ? 'No artificial timeout — waiting for Gemini' : 'Usually finishes in under 2 seconds',
          stageList: useAi ? [
            'Masking sensitive PII locally before sending...',
            'Sending request to Gemini AI model chain...',
            'Extracting confirmed, unclear & missing findings...',
            'Still processing — Gemini can take 30–90s on free tier...',
            'Almost there — verifying exact quotes against source...'
          ] : [],
          cancelFn: ac ? () => { cancelledByUser = true; ac.abort(); } : null
        });
        try {
          const bid = await ensureBackendProject(proj);
          if (!bid) throw new Error('Could not create backend project.');
          const maskFlag = window.__BR_MASK_PII !== false;
          const detail = await apiFetch(`/api/v1/projects/${bid}/analyze`, {
            method: 'POST',
            timeoutMs: 0,
            signal: ac ? ac.signal : undefined,
            body: { request_text: val, mask_pii: maskFlag, use_ai: useAi }
          });
          proj.sourceText = val;
          proj.originalSourceText = val;
          proj.rawUnmaskedText = val;
          hydrateProjectFromBackend(detail, proj);
          markDeskCleared(0);
          markDeskCleared(1);
          updateRestorePiiBtn();
          renderAllSections();
          selectDesk(1);
          const eng = proj.backendMeta?.extraction_engine || 'rule_engine';
          const geminiCount = (detail.findings || []).filter(f => f.origin === 'gemini').length;
          if (proj.backendMeta?.fallback_used && useAi) {
            showBanner(`Gemini AI was unavailable (${detail.messages?.[detail.messages.length - 1]?.fallback_reason || 'quota/key/network'}). Showing verified Local Rules results instead.`);
          } else {
            hideBanner();
          }
          toast(`ANALYSIS COMPLETE (${eng}${geminiCount ? `, ${geminiCount} Gemini findings` : ''})`, true);
          return;
        } catch (err) {
          if (err && err.status === 409 && proj.backendId) {
            try {
              const existingDetail = await apiFetch(`/api/v1/projects/${proj.backendId}`, { timeoutMs: 0 });
              hydrateProjectFromBackend(existingDetail, proj);
              markDeskCleared(0);
              markDeskCleared(1);
              updateRestorePiiBtn();
              renderAllSections();
              selectDesk(1);
              toast(`ALREADY ANALYZED — LOADED FROM DB (${proj.backendMeta?.extraction_engine || 'backend'})`, true);
              return;
            } catch { /* fall through to fallback toast */ }
          }
          if (cancelledByUser) {
            showBanner('Gemini request cancelled — switched to instant Local Rules analysis.');
            toast('CANCELLED — USING INSTANT LOCAL RULES');
          } else {
            showBanner(`Backend / Gemini error: ${err?.message || 'unreachable'}. Check API Status or Render logs — ran instant Local Rules fallback so you are never stuck.`);
            toast(`PROBLEM DETECTED — USED LOCAL FALLBACK`);
          }
        } finally {
          loaderCtrl.hide();
          if (analyzeBtn) {
            analyzeBtn.disabled = false;
            analyzeBtn.textContent = prevBtnText || 'Analyze Request';
          }
        }
      }

      const t0Local = performance.now();
      proj.sourceText = val;
      proj.originalSourceText = val;
      proj.rawUnmaskedText = val;
      proj.backendMeta = null;
      const parsed = parseBrief(val);
      proj.items = parsed.items;
      proj.brief = parsed.brief;
      proj.checklist = parsed.checklist;
      proj.conflicts = [];
      proj.scopeAlerts = [];
      proj.diffLog = [];
      proj.undoStack = [];
      markDeskCleared(0);
      markDeskCleared(1);
      updateRestorePiiBtn();
      renderAllSections();
      selectDesk(1);
      officeCanvas?.spawnPackets('#F59E0B', 4);
      const localMs = Math.max(1, Math.round(performance.now() - t0Local));
      if (!useAi) {
        hideBanner();
        toast(`LOCAL ANALYSIS COMPLETE (${localMs}ms)`, true);
        let authTok = '';
        try { authTok = localStorage.getItem('briefready_auth_token') || ''; } catch { authTok = ''; }
        if (apiConfig.online && authTok && !authTok.startsWith('local_')) {
          (async () => {
            try {
              const bid = await ensureBackendProject(proj);
              if (bid) await apiFetch(`/api/v1/projects/${bid}/analyze`, { method: 'POST', timeoutMs: 25000, body: { request_text: val, mask_pii: window.__BR_MASK_PII !== false, use_ai: false } });
            } catch { /* non-fatal background sync */ }
          })();
        }
      } else {
        toast(`LOCAL OFFLINE ANALYSIS COMPLETE (${localMs}ms)`, true);
      }
    }

    async function copyText(text, msg) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        else {
          const ta = document.createElement('textarea');
          ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
        }
        toast(msg);
      } catch { toast('COPY FAILED — USE MANUAL SELECT'); }
    }

    // Event Wiring
    document.getElementById('theme-btn').addEventListener('click', () => {
      const nextDark = !document.documentElement.classList.contains('dark');
      localStorage.setItem(THEME_KEY, nextDark ? 'dark' : 'light');
      applyThemeUI(nextDark);
    });
    document.getElementById('guide-btn').addEventListener('click', () => welcomeDialog.open());
    document.getElementById('persist-btn').addEventListener('click', () => {
      appData.persistEnabled = !appData.persistEnabled;
      if (appData.persistEnabled) {
        const res = saveAppDataNow(appData);
        if (!res.ok) showBanner(res.error);
        else toast('LOCAL BROWSER SAVE ENABLED', true);
      } else {
        clearSavedStorage();
        toast('LOCAL SAVE OFF · STORAGE CLEARED');
      }
      updatePersistBtn();
    });
    document.getElementById('reset-btn').addEventListener('click', () => {
      openConfirm({
        title: 'Reset All Workspaces?',
        message: 'This resets all projects, edits, and checklists back to the starter examples.',
        confirmLabel: 'Reset Everything',
        onConfirm: () => {
          clearSavedStorage();
          appData = createDefaultAppData();
          document.getElementById('source-input').value = state.sourceText;
          document.getElementById('reply-input').value = '';
          updatePersistBtn();
          updateRestorePiiBtn();
          selectDesk(0);
          renderAllSections();
          toast('WORKSPACE RESET');
        }
      });
    });

    document.querySelectorAll('.dock-btn[data-st]').forEach(btn => btn.addEventListener('click', () => selectDesk(Number(btn.dataset.st))));
    document.getElementById('drawer-overview-btn')?.addEventListener('click', () => {
      officeCanvas?.resetOverview?.();
      closeDrawer();
    });
    document.getElementById('drawer-prev-btn').addEventListener('click', () => {
      const ord = hasAnalysisData() ? WORKFLOW_ORDER : [0, 5];
      const pos = ord.indexOf(appData.activeDesk);
      selectDesk(ord[Math.max(0, pos - 1)]);
    });
    document.getElementById('drawer-next-btn').addEventListener('click', () => {
      const ord = hasAnalysisData() ? WORKFLOW_ORDER : [0, 5];
      const pos = ord.indexOf(appData.activeDesk);
      if (pos >= ord.length - 1) {
        if (hasAnalysisData()) document.getElementById('desk5-share-btn')?.click();
        else selectDesk(0);
        return;
      }
      selectDesk(ord[pos + 1]);
    });
    if (window.location.protocol === 'file:') {
      document.getElementById('brand-home-btn')?.setAttribute('href', '../index.html');
      document.getElementById('dock-home-btn')?.setAttribute('href', '../index.html');
      document.querySelectorAll('.br-logo-light, .br-hero-logo.br-logo-light').forEach(img => { img.setAttribute('src', '../assets/briefready-logo-light.png'); });
      document.querySelectorAll('.br-logo-dark, .br-hero-logo.br-logo-dark').forEach(img => { img.setAttribute('src', '../assets/briefready-logo-dark.png'); });
    }
    // On phones (<= 768px), hoist ONLY #bottom-dock directly after #top-hud so ONLY the desk rail sticks on scroll!
    const dockEl = document.getElementById('bottom-dock');
    const topHudRef = document.getElementById('top-hud');
    const hudRowRef = document.querySelector('#top-hud .hud-top-row');
    const hudActsRef = document.querySelector('#top-hud .hud-actions');
    const mobileDockMq = window.matchMedia ? window.matchMedia('(max-width: 768px)') : null;
    const syncMobileDock = () => {
      if (!dockEl || !topHudRef || !hudRowRef || !hudActsRef) return;
      if (mobileDockMq && mobileDockMq.matches) {
        if (dockEl.parentElement !== topHudRef.parentElement) {
          topHudRef.insertAdjacentElement('afterend', dockEl);
        }
      } else if (dockEl.parentElement !== hudRowRef) {
        hudRowRef.insertBefore(dockEl, hudActsRef);
      }
    };
    syncMobileDock();
    if (mobileDockMq) {
      if (mobileDockMq.addEventListener) mobileDockMq.addEventListener('change', syncMobileDock);
      else if (mobileDockMq.addListener) mobileDockMq.addListener(syncMobileDock);
    }
    document.getElementById('brand-home-btn')?.addEventListener('click', (e) => {
      if (e.currentTarget.tagName === 'A') return;
      window.location.href = window.location.protocol === 'file:' ? '../index.html' : '/';
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.body.classList.contains('drawer-open') && !document.querySelector('.modal-overlay.is-open')) {
        officeCanvas?.resetOverview?.();
        closeDrawer();
      }
    });
    document.getElementById('all-projects-btn').addEventListener('click', () => {
      renderAllProjectsList();
      allProjectsDialog.open();
    });
    document.getElementById('all-proj-close-btn').addEventListener('click', () => allProjectsDialog.close());
    document.getElementById('all-proj-new-btn').addEventListener('click', () => {
      allProjectsDialog.close();
      openProjModal('create', null, `Client Project #${appData.projects.length + 1}`);
    });
    document.getElementById('fallback-open-btn').addEventListener('click', () => selectDesk(0));

    document.querySelectorAll('.sample-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = SAMPLES[btn.dataset.sample] || SAMPLES.proposal;
        const ta = document.getElementById('source-input');
        ta.value = val;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        runAnalysis();
      });
    });

    document.getElementById('redact-pii-btn').addEventListener('click', () => {
      const ta = document.getElementById('source-input');
      if (!state.rawUnmaskedText) state.rawUnmaskedText = ta.value;
      const { text: masked, maskedCount } = maskPII(ta.value);
      if (!maskedCount) { toast('NO PII (EMAIL/PHONE/NAME/COMPANY) DETECTED'); return; }
      ta.value = masked; state.sourceText = masked;
      const parsed = parseBrief(masked);
      state.items = parsed.items; state.brief = parsed.brief; state.checklist = parsed.checklist;
      updateRestorePiiBtn(); renderAllSections(); toast(`MASKED ${maskedCount} ITEM(S)`);
    });

    document.getElementById('restore-pii-btn').addEventListener('click', () => {
      if (!state.rawUnmaskedText) return;
      document.getElementById('source-input').value = state.rawUnmaskedText;
      state.sourceText = state.rawUnmaskedText;
      const parsed = parseBrief(state.rawUnmaskedText);
      state.items = parsed.items; state.brief = parsed.brief; state.checklist = parsed.checklist;
      updateRestorePiiBtn(); renderAllSections(); toast('ORIGINAL TEXT RESTORED');
    });

    document.getElementById('clear-draft-btn').addEventListener('click', () => {
      state.sourceText = ''; state.originalSourceText = ''; state.rawUnmaskedText = '';
      state.items = []; state.checklist = [];
      document.getElementById('source-input').value = '';
      updateRestorePiiBtn(); renderAllSections(); toast('DRAFT CLEARED');
    });

    function updateEngineModeUI() {
      const isGemini = apiConfig.engineMode !== 'local';
      document.querySelectorAll('.engine-btn').forEach(btn => {
        const active = (btn.dataset.engine === 'gemini') === isGemini;
        btn.setAttribute('aria-pressed', String(active));
        btn.classList.toggle('btn-accent', active && isGemini);
        btn.classList.toggle('btn-sky', active && !isGemini);
        btn.classList.toggle('btn-subtle', !active);
      });
      const hint = document.getElementById('engine-mode-hint');
      if (hint) {
        hint.textContent = isGemini ? 'Gemini-only · No timeout' : 'Instant local rules · No AI';
      }
    }
    document.querySelectorAll('.engine-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        apiConfig.engineMode = btn.dataset.engine === 'local' ? 'local' : 'gemini';
        try { localStorage.setItem(ENGINE_MODE_KEY, apiConfig.engineMode); } catch { /* ignore */ }
        updateEngineModeUI();
        toast(apiConfig.engineMode === 'gemini' ? 'MODE: GEMINI AI' : 'MODE: LOCAL RULE ENGINE');
      });
    });
    updateEngineModeUI();

    document.getElementById('analyze-btn').addEventListener('click', runAnalysis);
    document.querySelectorAll('#audit-filters button').forEach(btn => btn.addEventListener('click', () => { state.filter = btn.dataset.filter; renderAuditSection(); }));
    document.getElementById('to-desk-3-btn').addEventListener('click', () => selectDesk(2));
    document.getElementById('flip-all-btn').addEventListener('click', () => {
      const cards = Array.from(document.querySelectorAll('.flip-wrap'));
      const shouldOpen = cards.some(c => !c.classList.contains('is-flipped'));
      cards.forEach(c => { c.classList.toggle('is-flipped', shouldOpen); c.setAttribute('aria-pressed', String(shouldOpen)); });
      document.getElementById('flip-all-btn').textContent = shouldOpen ? 'Reset Flips' : 'Flip All Cards';
      if (shouldOpen && cards.length) markDeskCleared(2);
    });
    document.getElementById('to-desk-4-btn').addEventListener('click', () => selectDesk(3));

    document.getElementById('new-ck-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('add-ck-btn').click();
      }
    });
    document.getElementById('add-ck-btn').addEventListener('click', async () => {
      const inp = document.getElementById('new-ck-input');
      const v = inp.value.trim();
      if (!v) return;
      const proj = getActiveProject();
      const item = { id: `ck_${Date.now()}`, text: v, done: false, conf: true };
      proj.checklist.push(item);
      inp.value = ''; markDeskCleared(3); renderChecklist(); scheduleSave();
      if (apiConfig.online && proj.backendId) {
        try {
          const created = await apiFetch(`/api/v1/projects/${proj.backendId}/deliverables`, {
            method: 'POST',
            body: { title: v, is_confirmed: true }
          });
          item.backendId = created.id;
        } catch { /* keep local item */ }
      }
    });
    document.getElementById('to-desk-5-btn').addEventListener('click', () => selectDesk(4));

    const getPlainQuestionsText = () => {
      const qPre = document.getElementById('questions-pre');
      const raw = qPre?.dataset?.brRawCopy || buildQuestionsText(getActiveProject());
      return window.BriefReadyMD ? window.BriefReadyMD.strip(raw) : raw;
    };
    const shareAsPlainText = async () => {
      const txt = getPlainQuestionsText();
      if (!txt.trim()) { toast('NO MESSAGE TO SHARE YET'); return; }
      if (navigator.share) {
        try {
          await navigator.share({ title: `${PRODUCT_NAME} — ${getActiveProject().name}`, text: txt });
          markDeskCleared(4);
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      copyText(txt, 'PLAIN TEXT COPIED — READY TO PASTE ANYWHERE');
      markDeskCleared(4);
    };
    document.querySelectorAll('.fmt-btn').forEach(btn => btn.addEventListener('click', () => { state.fmt = btn.dataset.fmt; renderDispatchSection(); scheduleSave(); }));
    document.getElementById('desk5-copy-text-top-btn')?.addEventListener('click', () => {
      copyText(getPlainQuestionsText(), 'COPIED PLAIN-TEXT MESSAGE');
      markDeskCleared(4);
    });
    document.getElementById('desk5-share-text-btn')?.addEventListener('click', shareAsPlainText);
    document.getElementById('copy-questions-btn')?.addEventListener('click', () => {
      copyText(getPlainQuestionsText(), 'COPIED PLAIN-TEXT MESSAGE');
      markDeskCleared(4);
    });
    document.getElementById('copy-md-btn').addEventListener('click', async () => {
      const proj = getActiveProject();
      let md = buildMarkdownExport(proj);
      if (apiConfig.online && proj.backendId) {
        try { md = await apiFetch(`/api/v1/projects/${proj.backendId}/brief/markdown`, { rawText: true }); } catch { /* fallback */ }
      }
      copyText(md, 'BRIEF MARKDOWN COPIED');
    });
    document.getElementById('download-md-btn').addEventListener('click', async () => {
      const proj = getActiveProject();
      let md = buildMarkdownExport(proj);
      if (apiConfig.online && proj.backendId) {
        try { md = await apiFetch(`/api/v1/projects/${proj.backendId}/brief/markdown`, { rawText: true }); } catch { /* fallback */ }
      }
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `${sanitizeFilename(state.name)}-brief.md`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('MARKDOWN BRIEF DOWNLOADED');
    });
    document.getElementById('desk5-history-btn').addEventListener('click', () => {
      const proj = getActiveProject();
      if (!apiConfig.online || !proj.backendId) {
        toast('CONNECT BACKEND FOR VERSION HISTORY');
        return;
      }
      openVersionsModal(proj);
    });
    document.getElementById('download-json-btn').addEventListener('click', () => {
      const blob = new Blob([buildJsonExport(getActiveProject())], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `${sanitizeFilename(state.name)}-brief.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('JSON DOWNLOADED');
    });
    document.getElementById('print-btn').addEventListener('click', () => {
      const prevTitle = document.title; document.title = `${PRODUCT_NAME} — ${state.name}`; window.print(); document.title = prevTitle;
    });

    document.getElementById('sim-reply-btn').addEventListener('click', () => {
      document.getElementById('reply-input').value = 'Launch by 15/06/2027. Our team will provide all copy and photos. Done means live on our domain and tested on mobile. Also, please add payments and an admin dashboard.';
    });
    document.getElementById('apply-reply-btn').addEventListener('click', async () => {
      const proj = getActiveProject();
      const rawReply = document.getElementById('reply-input').value;
      const trimmed = rawReply.trim();
      if (!trimmed) { toast('PASTE A CLIENT REPLY FIRST'); return; }

      const replyBtn = document.getElementById('apply-reply-btn');
      const prevBtnText = replyBtn ? replyBtn.textContent : '';

      const useAi = apiConfig.engineMode !== 'local';
      if (apiConfig.online && proj.backendId) {
        if (replyBtn) {
          replyBtn.disabled = true;
          replyBtn.textContent = useAi ? 'Analyzing Reply with Gemini...' : 'Analyzing Reply locally...';
        }
        officeCanvas?.spawnPackets('#F59E0B', 4);
        toast(useAi ? 'ANALYZING REPLY WITH GEMINI — PLEASE WAIT...' : 'ANALYZING REPLY WITH LOCAL RULES...', true);
        const acR = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let cancelledR = false;
        loaderCtrl.show({
          title: useAi ? 'Processing Client Reply with Gemini...' : 'Processing Client Reply Locally...',
          stage: useAi ? 'Masking PII & checking against baseline brief...' : 'Updating scope & version diff...',
          hint: useAi ? 'No artificial timeout — waiting for Gemini' : 'Instant update',
          stageList: useAi ? [
            'Masking PII locally before sending reply...',
            'Comparing reply against baseline scope via Gemini...',
            'Still working — detecting scope expansion & conflicts...',
            'Verifying new quotes against client reply...'
          ] : [],
          cancelFn: acR ? () => { cancelledR = true; acR.abort(); } : null
        });
        try {
          const maskFlag = window.__BR_MASK_PII !== false;
          const rData = await apiFetch(`/api/v1/projects/${proj.backendId}/replies`, {
            method: 'POST',
            timeoutMs: 0,
            signal: acR ? acR.signal : undefined,
            body: { reply_text: trimmed, mask_pii: maskFlag, use_ai: useAi }
          });
          if (!rData?.project) throw new Error('Invalid reply response from backend.');
          hydrateProjectFromBackend(rData.project, proj);
          const diffInfo = rData.diff_from_previous;
          const diffLines = [];
          if (rData.duplicate_detected) {
            diffLines.push(`Duplicate reply ignored (${rData.idempotency_reason || 'already processed'}).`);
          } else {
            diffLines.push(`v${Math.max(1, (rData.version_number || 2) - 1)} → v${rData.version_number}: ${diffInfo?.summary || 'Reply processed and brief updated.'}`);
            if (Array.isArray(diffInfo?.added_findings) && diffInfo.added_findings.length) {
              diffLines.push(`Added: ${diffInfo.added_findings.map(x => x.title || x.canonical_key || x).join(', ')}`);
            }
            if (Array.isArray(diffInfo?.status_changes) && diffInfo.status_changes.length) {
              diffLines.push(`Updated: ${diffInfo.status_changes.map(x => `${x.title || x.canonical_key} (${x.from_status || x.from || '?'} → ${x.to_status || x.to || '?'})`).join(', ')}`);
            }
          }
          proj.diffLog = diffLines;
          document.getElementById('source-input').value = proj.sourceText || '';
          document.getElementById('reply-input').value = '';
          updateRestorePiiBtn();
          markDeskCleared(4);
          markDeskCleared(1);
          renderAllSections();
          selectDesk(4);
          const eng = proj.backendMeta?.extraction_engine || 'rule_engine';
          const hasAlerts = (proj.conflicts.length || proj.scopeAlerts.length) > 0;
          officeCanvas?.spawnPackets(hasAlerts ? '#F59E0B' : '#22C55E', 5);
          toast(`UPDATED (v${rData.version_number} · ${eng})`, true);
          return;
        } catch (err) {
          showBanner(cancelledR ? 'Reply analysis cancelled — applied instant Local Rules update.' : `Reply error: ${err.message} — applied Local Rules fallback.`);
          toast(`BACKEND REPLY ERROR: ${err.message} — USING LOCAL FALLBACK`);
        } finally {
          loaderCtrl.hide();
          if (replyBtn) {
            replyBtn.disabled = false;
            replyBtn.textContent = prevBtnText || 'Apply Reply & Re-Audit';
          }
        }
      }

      const res = applyClientReplyToProject(proj, rawReply);
      if (!res.ok) { toast('PASTE A CLIENT REPLY FIRST'); return; }
      document.getElementById('source-input').value = proj.sourceText || '';
      document.getElementById('reply-input').value = '';
      updateRestorePiiBtn();
      markDeskCleared(4);
      markDeskCleared(1);
      renderAllSections();
      selectDesk(1);
      officeCanvas?.spawnPackets(res.conflicts.length || res.scopeAlerts.length ? '#F59E0B' : '#22C55E', 5);
      toast(res.conflicts.length ? 'CONFLICT DETECTED — REVIEW EVIDENCE AUDIT & MCQS' : 'REPLY ADDED — EVIDENCE AUDIT UPDATED', true);
    });
    document.getElementById('undo-reply-btn').addEventListener('click', () => {
      const proj = getActiveProject();
      if (undoLastReply(proj)) {
        document.getElementById('source-input').value = proj.sourceText || '';
        updateRestorePiiBtn();
        renderAllSections();
        toast('REPLIED CHANGES UNDONE');
      }
    });

    document.getElementById('welcome-skip-btn').addEventListener('click', () => welcomeDialog.close());
    document.getElementById('welcome-own-btn').addEventListener('click', () => { welcomeDialog.close(); selectDesk(0); setTimeout(() => document.getElementById('source-input').focus(), 100); });
    document.getElementById('welcome-demo-btn').addEventListener('click', () => {
      welcomeDialog.close();
      appData.currentProjectId = appData.projects[0].id;
      document.getElementById('source-input').value = state.sourceText;
      runAnalysis();
    });

    document.getElementById('proj-modal-cancel').addEventListener('click', () => projDialog.close());
    document.getElementById('proj-modal-save').addEventListener('click', submitProjModal);
    document.getElementById('proj-modal-input').addEventListener('keydown', e => { if (e.key === 'Enter') submitProjModal(); });

    async function submitProjModal() {
      const val = document.getElementById('proj-modal-input').value.trim();
      const cat = document.getElementById('proj-modal-cat').value || 'general';
      if (!val) return;
      if (projModalState.mode === 'rename') {
        const p = appData.projects.find(x => x.id === projModalState.targetId);
        if (p) {
          p.name = val;
          p.category = cat;
          if (apiConfig.online && p.backendId) {
            apiFetch(`/api/v1/projects/${p.backendId}`, { method: 'PATCH', body: { name: val, project_type: toBackendType(cat) } }).catch(() => {});
          }
        }
      } else {
        const p = makeProject(`proj_${Date.now()}`, val, '', cat);
        appData.projects.push(p);
        appData.openTabIds.push(p.id);
        appData.currentProjectId = p.id;
        document.getElementById('source-input').value = '';
        document.getElementById('reply-input').value = '';
        if (apiConfig.online) {
          ensureBackendProject(p).catch(() => {});
        }
      }
      projDialog.close(); updateRestorePiiBtn(); renderAllSections();
      if (projModalState.mode === 'create') selectDesk(0);
    }

    async function openVersionsModal(proj) {
      const listEl = document.getElementById('versions-list');
      const diffBox = document.getElementById('versions-diff-box');
      const fromSel = document.getElementById('diff-from-sel');
      const toSel = document.getElementById('diff-to-sel');
      listEl.replaceChildren(el('div', { className: 'mono-copy' }, 'Loading versions...'));
      diffBox.textContent = 'Select two versions to compare changes.';
      versionsDialog.open();
      try {
        const versions = await apiFetch(`/api/v1/projects/${proj.backendId}/versions`);
        const opts = (versions || []).map(v => el('option', { value: String(v.version_number) }, `v${v.version_number} (${v.trigger_type})`));
        fromSel.replaceChildren(...opts.map(o => o.cloneNode(true)));
        toSel.replaceChildren(...opts.map(o => o.cloneNode(true)));
        if (versions.length >= 2) {
          fromSel.value = String(versions[0].version_number);
          toSel.value = String(versions[versions.length - 1].version_number);
        }
        listEl.replaceChildren(...(versions || []).map(v =>
          el('div', { className: 'card-sub stack', style: { gap: '4px' } },
            el('div', { className: 'row-between' },
              el('span', { className: 'stamp stamp-ink' }, `v${v.version_number} · ${v.trigger_type}`),
              el('span', { className: 'mono-label' }, `Score ${v.readiness_score}% · ${v.confirmed_count}✓ / ${v.unclear_count}! / ${v.missing_count}✕`)),
            el('div', { className: 'muted-copy', style: { fontSize: '12px' } }, v.change_summary || 'Snapshot'))));
      } catch (err) {
        listEl.replaceChildren(el('div', { className: 'mono-copy' }, `Failed to load versions: ${err.message}`));
      }
    }

    document.getElementById('versions-modal-close').addEventListener('click', () => versionsDialog.close());
    document.getElementById('diff-compare-btn').addEventListener('click', async () => {
      const proj = getActiveProject();
      const fromV = document.getElementById('diff-from-sel').value;
      const toV = document.getElementById('diff-to-sel').value;
      const diffBox = document.getElementById('versions-diff-box');
      if (!proj.backendId || !fromV || !toV) return;
      try {
        const diff = await apiFetch(`/api/v1/projects/${proj.backendId}/versions/diff?from_version=${fromV}&to_version=${toV}`);
        const dLines = [];
        const scoreFrom = diff.from_readiness_score ?? diff.from_score;
        const scoreTo = diff.to_readiness_score ?? diff.to_score;
        if (scoreFrom !== undefined && scoreTo !== undefined) {
          const delta = Number(scoreTo) - Number(scoreFrom);
          dLines.push(`### Readiness Change: ${scoreFrom}% → ${scoreTo}% (${delta >= 0 ? `+${delta}` : delta}%)`);
        }
        if (diff.summary) dLines.push(`> ${diff.summary}`);
        const added = diff.added_findings || diff.added || [];
        const resolved = diff.resolved_findings || diff.confirmed_now || diff.resolved || [];
        const changed = diff.changed_findings || diff.updated_findings || diff.changed || [];
        if (Array.isArray(added) && added.length) dLines.push('**Added:**', ...added.map(x => `- ${typeof x === 'string' ? x : (x.title || x.label || x.finding_key || JSON.stringify(x))}`));
        if (Array.isArray(resolved) && resolved.length) dLines.push('**Resolved / Confirmed:**', ...resolved.map(x => `- [x] ${typeof x === 'string' ? x : (x.title || x.label || x.finding_key || JSON.stringify(x))}`));
        if (Array.isArray(changed) && changed.length) dLines.push('**Updated:**', ...changed.map(x => `- ${typeof x === 'string' ? x : (x.title || x.label || `${x.field || x.finding_key}: ${x.from ?? ''} → ${x.to ?? ''}`)}`));
        const renderedMd = dLines.length ? dLines.join('\n') : Object.entries(diff).map(([k, v]) => `- **${k.replace(/_/g, ' ')}:** ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n');
        if (window.BriefReadyMD) window.BriefReadyMD.render(diffBox, renderedMd, { compact: true });
        else diffBox.textContent = renderedMd;
      } catch (err) {
        diffBox.textContent = `Diff error: ${err.message}`;
      }
    });

    const RULE_LABELS = [
      ['require_zero_p1_blockers', 'Require zero open P1 blockers'],
      ['require_deadline_confirmed', 'Require confirmed deadline'],
      ['require_owner_confirmed', 'Require confirmed content owner'],
      ['require_budget_confirmed', 'Require confirmed budget'],
      ['require_acceptance_criteria', 'Require confirmed acceptance criteria'],
      ['require_zero_unverified_findings', 'Require zero unverified findings'],
      ['require_all_high_alerts_resolved', 'Require all high/critical alerts resolved']
    ];

    async function openRulesModal(proj) {
      const formEl = document.getElementById('rules-form');
      const histEl = document.getElementById('approvals-history-list');
      formEl.replaceChildren(el('div', { className: 'mono-copy' }, 'Loading review rules...'));
      histEl.replaceChildren();
      rulesDialog.open();
      try {
        const [prof, hist] = await Promise.all([
          apiFetch(`/api/v1/projects/${proj.backendId}/review-profile`),
          apiFetch(`/api/v1/projects/${proj.backendId}/approvals`)
        ]);
        const scoreInp = el('input', { id: 'rule-min-score', type: 'number', min: '0', max: '100', value: String(prof.min_readiness_score ?? 60), style: { width: '90px', padding: '4px 8px' } });
        formEl.replaceChildren(
          ...RULE_LABELS.map(([key, label]) =>
            el('label', { className: 'card-sub', style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' } },
              el('input', { type: 'checkbox', 'data-rule-key': key, checked: Boolean(prof[key]), style: { width: '16px', height: '16px' } }),
              el('span', { style: { fontSize: '13px', fontWeight: '600' } }, label))),
          el('div', { className: 'card-sub row-between' },
            el('label', { for: 'rule-min-score', style: { fontSize: '13px', fontWeight: '600' } }, 'Minimum readiness score (%)'),
            scoreInp));
        histEl.replaceChildren(...(hist.length ? hist.map(ev =>
          el('div', { className: 'card-sub stack', style: { gap: '3px' } },
            el('div', { className: 'row-between' },
              el('span', { className: `stamp ${ev.decision === 'approved' ? 'stamp-conf' : 'stamp-miss'}` }, ev.decision.toUpperCase()),
              el('span', { className: 'mono-label' }, `v${ev.version_number} · ${ev.readiness_score_at_decision}%`)),
            el('div', { className: 'muted-copy', style: { fontSize: '12px' } }, `${ev.approver_name} (${ev.approver_role}) — ${ev.notes || 'No notes'}`)))
          : [el('div', { className: 'mono-copy' }, 'No approval decisions logged yet.')]));
      } catch (err) {
        formEl.replaceChildren(el('div', { className: 'mono-copy' }, `Failed to load rules: ${err.message}`));
      }
    }

    document.getElementById('rules-modal-close').addEventListener('click', () => rulesDialog.close());
    document.getElementById('rules-save-btn').addEventListener('click', async () => {
      const proj = getActiveProject();
      if (!proj.backendId) return;
      const body = { min_readiness_score: Number(document.getElementById('rule-min-score')?.value || 60) };
      document.querySelectorAll('#rules-form input[data-rule-key]').forEach(cb => {
        body[cb.dataset.ruleKey] = cb.checked;
      });
      try {
        await apiFetch(`/api/v1/projects/${proj.backendId}/review-profile`, { method: 'PUT', body });
        rulesDialog.close();
        renderBackendSignoffBar();
        toast('CUSTOM REVIEW RULES SAVED');
      } catch (err) { toast(`SAVE ERROR: ${err.message}`); }
    });

    document.getElementById('api-status-btn').addEventListener('click', () => {
      document.getElementById('api-base-input').value = apiConfig.baseUrl;
      document.getElementById('api-key-input').value = apiConfig.apiKey;
      updateApiStatusUI();
      apiDialog.open(document.getElementById('api-base-input'));
    });
    document.getElementById('api-modal-cancel').addEventListener('click', () => apiDialog.close());
    document.getElementById('api-modal-save').addEventListener('click', async () => {
      const nextBase = document.getElementById('api-base-input').value.trim() || DEFAULT_API_BASE;
      const nextKey = document.getElementById('api-key-input').value.trim();
      apiConfig.baseUrl = nextBase;
      apiConfig.apiKey = nextKey;
      try {
        localStorage.setItem(API_BASE_KEY, nextBase);
        if (nextKey) localStorage.setItem(API_KEY_STORAGE, nextKey);
        else localStorage.removeItem(API_KEY_STORAGE);
      } catch { /* ignore */ }
      const ok = await checkBackendHealthAndSync(false);
      if (ok) apiDialog.close();
    });

    document.getElementById('confirm-modal-cancel').addEventListener('click', () => confirmDialog.close());
    document.getElementById('confirm-modal-ok').addEventListener('click', () => { const fn = confirmAction; confirmDialog.close(); fn?.(); });
    document.getElementById('banner-close-btn').addEventListener('click', () => { document.getElementById('banner-undo-btn').classList.add('is-hidden'); hideBanner(); });
    document.getElementById('banner-undo-btn').addEventListener('click', () => {
      if (!closedTabUndo) return;
      appData.projects.splice(closedTabUndo.idx, 0, closedTabUndo.project);
      if (!appData.openTabIds.includes(closedTabUndo.project.id)) appData.openTabIds.push(closedTabUndo.project.id);
      appData.currentProjectId = closedTabUndo.project.id;
      closedTabUndo = null;
      document.getElementById('banner-undo-btn').classList.add('is-hidden'); hideBanner();
      document.getElementById('source-input').value = state.sourceText || '';
      renderAllSections(); toast('PROJECT TAB RESTORED');
    });

    /* ------------------------------------------------------------------------
       REALISTIC MODERN TECH OFFICE (PBR + PMREM RoomEnvironment + Selective Bloom)
       Preserves exact desk positions, workflow paths, raycasting, theme toggle & HUD tether.
       ------------------------------------------------------------------------ */
    function init3DStudioOffice() {
      const THREE = window.THREE;
      const canvas = document.getElementById('office-canvas');
      if (!THREE || !canvas) return null;

      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      } catch {
        return null;
      }

      const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      let isReduced = reducedQuery.matches;
      reducedQuery.addEventListener('change', e => { isReduced = e.matches; });

      const hasSRGBColorSpace = 'SRGBColorSpace' in THREE && 'outputColorSpace' in renderer;
      if (THREE.ColorManagement && 'legacyMode' in THREE.ColorManagement) {
        THREE.ColorManagement.legacyMode = false;
      }
      const setColorTex = (tex) => {
        if (hasSRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
        else if ('sRGBEncoding' in THREE) tex.encoding = THREE.sRGBEncoding;
        return tex;
      };
      const maxAniso = Math.min(8, renderer.capabilities?.getMaxAnisotropy?.() || 1);
      const tuneTex = (tex, rx = 1, ry = 1, isColor = true) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(rx, ry);
        tex.anisotropy = maxAniso;
        if (isColor) setColorTex(tex);
        return tex;
      };

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      if (hasSRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
      else if ('sRGBEncoding' in THREE) renderer.outputEncoding = THREE.sRGBEncoding;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 130);

      // EXACT desk positions & camera poses preserved!
      const stations = [
        { id: 0, code: 'INTAKE', sub: 'Paste or upload →', colorHex: '#FF5533', colorInt: 0xFF5533, staffColor: 0xD9381E, pos: [-6.2, 0, -2.4], cam: [-6.2, 4.9, 3.8], look: [-6.2, 1.0, -2.4] },
        { id: 1, code: 'EVIDENCE AUDIT', sub: 'Verify quotes', colorHex: '#F59E0B', colorInt: 0xF59E0B, staffColor: 0x2563EB, pos: [6.2, 0, -2.4], cam: [6.2, 4.9, 3.8], look: [6.2, 1.0, -2.4] },
        { id: 2, code: 'RISKS & GRAPH', sub: 'Spot blockers', colorHex: '#A855F7', colorInt: 0xA855F7, staffColor: 0x7C3AED, pos: [6.2, 0, 2.9], cam: [6.2, 4.9, 9.2], look: [6.2, 1.0, 2.9] },
        { id: 3, code: 'PROJECT BRIEF', sub: 'Edit & sign off', colorHex: '#38BDF8', colorInt: 0x38BDF8, staffColor: 0x0F7A4A, pos: [0.0, 0, 2.9], cam: [0.0, 4.9, 9.2], look: [0.0, 1.0, 2.9] },
        { id: 4, code: 'MCQS & SHIELD', sub: 'Ask & protect', colorHex: '#22C55E', colorInt: 0x22C55E, staffColor: 0x16A34A, pos: [-6.2, 0, 2.9], cam: [-6.2, 4.9, 9.2], look: [-6.2, 1.0, 2.9] },
        { id: 5, code: 'LIVE CALL', sub: 'Real-time notes', colorHex: '#06B6D4', colorInt: 0x06B6D4, staffColor: 0x0891B2, pos: [0.0, 0, -2.4], cam: [0.0, 4.9, 3.8], look: [0.0, 1.0, -2.4] }
      ];

      const camTarget = new THREE.Vector3(0, 0.8, 0.3);
      const camPos = new THREE.Vector3(0, 14.2, 19.6);
      const desiredTarget = camTarget.clone();
      const desiredPos = camPos.clone();

      let isDragging = false;
      let lastX = 0;
      let lastY = 0;

      function clampCamera(pos, target) {
        const offset = pos.clone().sub(target);
        offset.setLength(Math.max(5.5, Math.min(29, offset.length())));
        const next = target.clone().add(offset);
        next.y = Math.max(1.8, Math.min(18, next.y));
        next.x = Math.max(-16, Math.min(16, next.x));
        next.z = Math.max(-9, Math.min(24, next.z));
        return next;
      }

      canvas.addEventListener('pointerdown', e => { isDragging = true; lastX = e.clientX; lastY = e.clientY; });
      window.addEventListener('pointerup', () => { isDragging = false; });
      window.addEventListener('pointercancel', () => { isDragging = false; });
      window.addEventListener('pointermove', e => {
        if (e.target !== canvas && tooltip && tooltip.style.display === 'block') {
          tooltip.style.display = 'none';
        }
        if (!isDragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        const offset = desiredPos.clone().sub(desiredTarget);
        const radius = offset.length();
        const theta = Math.atan2(offset.x, offset.z) - dx * 0.006;
        let phi = Math.acos(Math.max(-1, Math.min(1, offset.y / radius))) - dy * 0.005;
        phi = Math.max(0.28, Math.min(1.32, phi));
        const raw = new THREE.Vector3(
          desiredTarget.x + radius * Math.sin(phi) * Math.sin(theta),
          desiredTarget.y + radius * Math.cos(phi),
          desiredTarget.z + radius * Math.sin(phi) * Math.cos(theta)
        );
        desiredPos.copy(clampCamera(raw, desiredTarget));
      });
      canvas.addEventListener('wheel', e => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const offset = desiredPos.clone().sub(desiredTarget);
        offset.setLength(Math.max(5.2, Math.min(24, offset.length() + e.deltaY * 0.01)));
        desiredPos.copy(clampCamera(desiredTarget.clone().add(offset), desiredTarget));
      }, { passive: false });

      // Procedural RoomEnvironment reflections via PMREMGenerator (zero external addon dependency!)
      function buildRoomEnv(isDark) {
        if (!THREE.PMREMGenerator) return null;
        try {
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader?.();
          const envScene = new THREE.Scene();
          const roomMat = new THREE.MeshBasicMaterial({
            color: isDark ? 0x1A2438 : 0x525A66,
            side: THREE.BackSide
          });
          envScene.add(new THREE.Mesh(new THREE.BoxGeometry(30, 14, 30), roomMat));
          const addPanel = (w, h, col, px, py, pz, rx, ry) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
            m.position.set(px, py, pz);
            m.rotation.set(rx || 0, ry || 0, 0);
            envScene.add(m);
          };
          // Overhead architectural linear softboxes
          [-7, 0, 7].forEach(x => addPanel(4.5, 1.4, isDark ? 0x9BC0EC : 0xD0DAE5, x, 6.8, 0, Math.PI / 2, 0));
          // Warm key side bounce & cool sky window bounce
          addPanel(12, 6, isDark ? 0xFFAE68 : 0xE8D2B4, 14.6, 2.2, 2, 0, -Math.PI / 2);
          addPanel(12, 6, isDark ? 0x4878B4 : 0x90B4DA, -14.6, 2.2, -2, 0, Math.PI / 2);
          // Soft back fill / floor bounce
          addPanel(16, 4, isDark ? 0x3A475E : 0x7A7872, 0, 2.5, -14.6, 0, 0);
          addPanel(24, 24, isDark ? 0x141A24 : 0x3E3C38, 0, -6.9, 0, -Math.PI / 2, 0);
          const tex = pmrem.fromScene(envScene, 0.045).texture;
          pmrem.dispose();
          return tex;
        } catch {
          return null;
        }
      }
      const envDark = buildRoomEnv(true);
      const envLight = buildRoomEnv(false);

      // Procedural Day/Night Horizon Sky Dome (visible through glass curtain walls!)
      const skyUniforms = {
        uTop: { value: new THREE.Color(0x060B18) },
        uMid: { value: new THREE.Color(0x101C34) },
        uHor: { value: new THREE.Color(0x281D2B) }
      };
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(62, 24, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          uniforms: skyUniforms,
          vertexShader: 'varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
          fragmentShader: `
            uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHor; varying vec3 vW;
            void main() {
              float h = clamp(normalize(vW).y, 0.0, 1.0);
              vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.24, h));
              c = mix(c, uTop, smoothstep(0.2, 0.85, h));
              gl_FragColor = vec4(c, 1.0);
            }
          `
        })
      );
      scene.add(skyDome);

      // Soft Contact AO Shadow Texture (anchors every desk, chair, sofa & plant onto floor at zero light cost!)
      function makeContactAOTex() {
        const S = 128;
        const c = document.createElement('canvas'); c.width = S; c.height = S;
        const ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.06, S / 2, S / 2, S * 0.49);
        g.addColorStop(0, 'rgba(0,0,0,0.48)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.18)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
        return new THREE.CanvasTexture(c);
      }
      const contactAOTex = makeContactAOTex();
      const matAO = new THREE.MeshBasicMaterial({ map: contactAOTex, transparent: true, opacity: 0.72, depthWrite: false });
      const addContactAO = (parent, x, z, w, d) => {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), matAO);
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(x, 0.004, z);
        parent.add(plane);
      };

      // Framed Minimalist Architectural Art Prints for Back Wall
      function makeArtPrintTex(variant) {
        const c = document.createElement('canvas'); c.width = 256; c.height = 320;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#F5F2EB'; ctx.fillRect(0, 0, 256, 320);
        if (variant === 0) {
          ctx.fillStyle = '#0F172A'; ctx.fillRect(28, 36, 200, 120);
          ctx.fillStyle = '#FF5533'; ctx.beginPath(); ctx.arc(128, 170, 56, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#10B981'; ctx.fillRect(28, 252, 126, 24);
        } else {
          ctx.fillStyle = '#0284C7'; ctx.beginPath(); ctx.arc(165, 110, 62, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#0F172A'; ctx.fillRect(32, 168, 192, 18);
          ctx.fillStyle = '#F59E0B'; ctx.fillRect(32, 206, 134, 68);
          ctx.fillStyle = '#FF5533'; ctx.fillRect(182, 206, 42, 68);
        }
        return setColorTex(new THREE.CanvasTexture(c));
      }

      // Lighting rig (balanced Hemisphere + high-res soft-shadow Key Sun + cool Fill)
      const hemi = new THREE.HemisphereLight(0x64748B, 0x1E1B18, 0.44);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xDCE8FF, 0.62);
      sun.position.set(11, 18, 10);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.left = -16;
      sun.shadow.camera.right = 16;
      sun.shadow.camera.top = 12;
      sun.shadow.camera.bottom = -12;
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 48;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.03;
      scene.add(sun);
      const rimFill = new THREE.DirectionalLight(0x93C5FD, 0.36);
      rimFill.position.set(-12, 9, -9);
      scene.add(rimFill);

      // ---- Procedural PBR Canvas Texture Generators (map + roughnessMap + bumpMap) ----
      function makeSeededRng(seed) {
        let s = seed >>> 0;
        return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      }

      function makeWoodPBR(isDark) {
        const S = 512;
        const cCol = document.createElement('canvas'); cCol.width = S; cCol.height = S;
        const cBump = document.createElement('canvas'); cBump.width = S; cBump.height = S;
        const ctx = cCol.getContext('2d');
        const bctx = cBump.getContext('2d');
        const rng = makeSeededRng(isDark ? 42 : 84);
        // Dark: warm oiled American walnut | Light: rich natural honey-oak
        const grad = ctx.createLinearGradient(0, 0, S, 0);
        if (isDark) {
          grad.addColorStop(0, '#845C3B'); grad.addColorStop(0.5, '#9F714A'); grad.addColorStop(1, '#7D5738');
        } else {
          grad.addColorStop(0, '#AE8558'); grad.addColorStop(0.5, '#C59A6C'); grad.addColorStop(1, '#A67C50');
        }
        ctx.fillStyle = grad; ctx.fillRect(0, 0, S, S);
        bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, S, S);
        // Plank seams (4 horizontal slats)
        for (let p = 0; p < 4; p++) {
          const py = p * (S / 4);
          ctx.fillStyle = isDark
            ? (p % 2 ? 'rgba(38, 22, 12, 0.11)' : 'rgba(240, 198, 152, 0.05)')
            : (p % 2 ? 'rgba(120, 88, 52, 0.07)' : 'rgba(255, 248, 235, 0.08)');
          ctx.fillRect(0, py, S, S / 4);
          ctx.fillStyle = isDark ? 'rgba(30, 18, 10, 0.36)' : 'rgba(122, 92, 58, 0.24)';
          ctx.fillRect(0, py, S, 2);
          bctx.fillStyle = '#383838'; bctx.fillRect(0, py, S, 2);
        }
        // Organic flowing grain lines + micro pores
        for (let i = 0; i < 240; i++) {
          const y0 = rng() * S;
          const amp = 1.5 + rng() * 5.0;
          const freq = 0.008 + rng() * 0.014;
          const phase = rng() * Math.PI * 2;
          const dark = rng() > 0.34;
          ctx.strokeStyle = isDark
            ? (dark ? `rgba(42, 24, 12, ${(0.09 + rng() * 0.16).toFixed(2)})` : `rgba(218, 178, 134, ${(0.04 + rng() * 0.08).toFixed(2)})`)
            : (dark ? `rgba(136, 102, 66, ${(0.07 + rng() * 0.12).toFixed(2)})` : `rgba(255, 244, 226, ${(0.08 + rng() * 0.11).toFixed(2)})`);
          ctx.lineWidth = 0.8 + rng() * 2.1;
          ctx.beginPath();
          bctx.strokeStyle = dark ? 'rgba(60,60,60,0.2)' : 'rgba(190,190,190,0.16)';
          bctx.lineWidth = ctx.lineWidth;
          bctx.beginPath();
          for (let x = 0; x <= S; x += 16) {
            const y = y0 + Math.sin(x * freq + phase) * amp;
            if (x === 0) { ctx.moveTo(x, y); bctx.moveTo(x, y); }
            else { ctx.lineTo(x, y); bctx.lineTo(x, y); }
          }
          ctx.stroke(); bctx.stroke();
        }
        return {
          map: tuneTex(new THREE.CanvasTexture(cCol), 1, 1, true),
          bumpMap: tuneTex(new THREE.CanvasTexture(cBump), 1, 1, false)
        };
      }

      function makeFloorPBR(isDark) {
        const S = 512;
        const cCol = document.createElement('canvas'); cCol.width = S; cCol.height = S;
        const cRough = document.createElement('canvas'); cRough.width = S; cRough.height = S;
        const ctx = cCol.getContext('2d');
        const rctx = cRough.getContext('2d');
        const rng = makeSeededRng(isDark ? 99 : 177);
        // Dark: honed slate-concrete tiles (true matte-satin roughness 0.66–0.78)
        // Light: warm medium dove-grey/taupe woven acoustic carpet tiles (true matte 0.88–0.96)
        ctx.fillStyle = isDark ? '#303B50' : '#A8A49B';
        ctx.fillRect(0, 0, S, S);
        rctx.fillStyle = isDark ? '#B4B4B4' : '#E6E6E6';
        rctx.fillRect(0, 0, S, S);
        const ts = S / 2;
        for (let ty = 0; ty < 2; ty++) {
          for (let tx = 0; tx < 2; tx++) {
            const shade = ((tx + ty) % 2 === 0)
              ? (isDark ? 'rgba(255,255,255,0.032)' : 'rgba(255,253,248,0.045)')
              : (isDark ? 'rgba(0,0,0,0.06)' : 'rgba(48,46,42,0.09)');
            ctx.fillStyle = shade;
            ctx.fillRect(tx * ts, ty * ts, ts, ts);
            for (let k = 0; k < 280; k++) {
              const px = tx * ts + rng() * ts;
              const py = ty * ts + rng() * ts;
              const v = rng();
              if (isDark) {
                ctx.fillStyle = v > 0.5 ? `rgba(148,163,184,${(rng() * 0.042).toFixed(3)})` : `rgba(8,14,28,${(rng() * 0.075).toFixed(3)})`;
                ctx.fillRect(px, py, 3 + rng() * 8, 3 + rng() * 8);
                const rg = 165 + Math.floor(v * 42);
                rctx.fillStyle = `rgba(${rg},${rg},${rg},0.22)`;
                rctx.fillRect(px, py, 6, 6);
              } else {
                const horiz = (tx + ty) % 2 === 0;
                ctx.fillStyle = v > 0.5 ? 'rgba(255,250,242,0.075)' : 'rgba(58,56,52,0.085)';
                ctx.fillRect(px, py, horiz ? 12 : 2, horiz ? 2 : 12);
                const rg = 222 + Math.floor(v * 26);
                rctx.fillStyle = `rgba(${rg},${rg},${rg},0.24)`;
                rctx.fillRect(px, py, horiz ? 10 : 3, horiz ? 3 : 10);
              }
            }
          }
        }
        // Subtle architectural grout / carpet-tile seam lines
        ctx.strokeStyle = isDark ? 'rgba(8,12,22,0.68)' : 'rgba(72,68,62,0.42)';
        ctx.lineWidth = 3;
        ctx.strokeRect(0, 0, S, S);
        ctx.beginPath(); ctx.moveTo(ts, 0); ctx.lineTo(ts, S); ctx.moveTo(0, ts); ctx.lineTo(S, ts); ctx.stroke();
        rctx.strokeStyle = '#F2F2F2'; rctx.lineWidth = 3;
        rctx.strokeRect(0, 0, S, S);
        rctx.beginPath(); rctx.moveTo(ts, 0); rctx.lineTo(ts, S); rctx.moveTo(0, ts); rctx.lineTo(S, ts); rctx.stroke();
        return {
          map: tuneTex(new THREE.CanvasTexture(cCol), 8, 5, true),
          roughnessMap: tuneTex(new THREE.CanvasTexture(cRough), 8, 5, false),
          bumpMap: tuneTex(new THREE.CanvasTexture(cRough), 8, 5, false)
        };
      }

      function makeBrushedMetalPBR() {
        const S = 256;
        const c = document.createElement('canvas'); c.width = S; c.height = S;
        const ctx = c.getContext('2d');
        const rng = makeSeededRng(303);
        ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, S, S);
        for (let y = 0; y < S; y++) {
          const g = 105 + Math.floor(rng() * 52);
          ctx.fillStyle = `rgb(${g},${g},${g})`;
          ctx.fillRect(0, y, S, 1);
        }
        return {
          bumpMap: tuneTex(new THREE.CanvasTexture(c), 2, 2, false),
          roughnessMap: tuneTex(new THREE.CanvasTexture(c), 2, 2, false)
        };
      }

      function makeFabricPBR(baseHex, accentHex, darkThread = 'rgba(0,0,0,0.08)') {
        const S = 256;
        const cCol = document.createElement('canvas'); cCol.width = S; cCol.height = S;
        const cBump = document.createElement('canvas'); cBump.width = S; cBump.height = S;
        const ctx = cCol.getContext('2d');
        const bctx = cBump.getContext('2d');
        ctx.fillStyle = baseHex; ctx.fillRect(0, 0, S, S);
        bctx.fillStyle = '#707070'; bctx.fillRect(0, 0, S, S);
        for (let y = 0; y < S; y += 4) {
          for (let x = 0; x < S; x += 4) {
            const alt = ((x + y) / 4) % 2 === 0;
            ctx.fillStyle = alt ? accentHex : darkThread;
            ctx.fillRect(x, y, 2, 2);
            bctx.fillStyle = alt ? '#A8A8A8' : '#585858';
            bctx.fillRect(x, y, 2, 2);
          }
        }
        return {
          map: tuneTex(new THREE.CanvasTexture(cCol), 3, 3, true),
          bumpMap: tuneTex(new THREE.CanvasTexture(cBump), 3, 3, false)
        };
      }

      function makeSlatWallPBR(isDark) {
        const S = 512;
        const cCol = document.createElement('canvas'); cCol.width = S; cCol.height = S;
        const cBump = document.createElement('canvas'); cBump.width = S; cBump.height = S;
        const ctx = cCol.getContext('2d');
        const bctx = cBump.getContext('2d');
        const rng = makeSeededRng(isDark ? 55 : 66);
        // Dark: smoked walnut/charcoal acoustic slats | Light: golden-oak slats over deep charcoal felt
        ctx.fillStyle = isDark ? '#111827' : '#3E3D3A';
        ctx.fillRect(0, 0, S, S);
        bctx.fillStyle = '#2A2A2A'; bctx.fillRect(0, 0, S, S);
        for (let x = 0; x < S; x += 16) {
          const jitter = Math.floor((rng() - 0.5) * 14);
          if (isDark) {
            ctx.fillStyle = `rgb(${46 + jitter}, ${56 + jitter}, ${78 + jitter})`;
          } else {
            ctx.fillStyle = `rgb(${166 + jitter}, ${134 + jitter}, ${96 + jitter})`;
          }
          ctx.fillRect(x + 2, 0, 11, S);
          ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,244,224,0.18)';
          ctx.fillRect(x + 2, 0, 2, S);
          ctx.fillStyle = isDark ? 'rgba(0,0,0,0.28)' : 'rgba(68,46,24,0.22)';
          ctx.fillRect(x + 11, 0, 2, S);
          bctx.fillStyle = '#D4D4D4'; bctx.fillRect(x + 2, 0, 11, S);
        }
        return {
          map: tuneTex(new THREE.CanvasTexture(cCol), 6, 1, true),
          bumpMap: tuneTex(new THREE.CanvasTexture(cBump), 6, 1, false)
        };
      }

      function makeSkylineTex(isDark) {
        const c = document.createElement('canvas');
        c.width = 128; c.height = 256;
        const ctx = c.getContext('2d');
        const rng = makeSeededRng(isDark ? 7 : 13);
        ctx.fillStyle = isDark ? '#101A2C' : '#7C96B0';
        ctx.fillRect(0, 0, 128, 256);
        // Subtle architectural glass floor bands
        for (let y = 0; y < 256; y += 16) {
          ctx.fillStyle = isDark ? 'rgba(2,6,23,0.45)' : 'rgba(232,242,252,0.34)';
          ctx.fillRect(0, y, 128, 2);
        }
        for (let y = 8; y < 248; y += 16) {
          for (let x = 8; x < 118; x += 18) {
            const r = rng();
            if (isDark) {
              ctx.fillStyle = r > 0.78 ? 'rgba(253,210,130,0.68)' : (r > 0.60 ? 'rgba(147,197,253,0.42)' : 'rgba(24,36,56,0.75)');
            } else {
              ctx.fillStyle = r > 0.56 ? 'rgba(184,208,230,0.72)' : 'rgba(90,116,142,0.68)';
            }
            ctx.fillRect(x, y, 12, 9);
          }
        }
        return setColorTex(new THREE.CanvasTexture(c));
      }

      function makeBrandSignTex(isDark) {
        const c = document.createElement('canvas');
        c.width = 768; c.height = 160;
        const ctx = c.getContext('2d');
        const drawPanel = () => {
          ctx.clearRect(0, 0, 768, 160);
          if (isDark) {
            ctx.fillStyle = '#0B111E'; ctx.fillRect(0, 0, 768, 160);
            ctx.strokeStyle = '#FF5533'; ctx.lineWidth = 5; ctx.strokeRect(4, 4, 760, 152);
          } else {
            ctx.fillStyle = '#F0ECE4'; ctx.fillRect(0, 0, 768, 160);
            ctx.strokeStyle = '#C82E12'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 760, 152);
          }
        };
        drawPanel();
        ctx.fillStyle = isDark ? '#FFFFFF' : '#0F172A';
        ctx.font = 'bold 54px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('BRIEFREADY', 384, 88);
        ctx.fillStyle = isDark ? '#FF785A' : '#A82610';
        ctx.font = 'bold 17px ui-monospace, monospace';
        ctx.fillText('REQUIREMENT CLARIFICATION WORKFLOW', 384, 134);

        const tex = setColorTex(new THREE.CanvasTexture(c));
        const img = new Image();
        const prefix = window.location.protocol === 'file:' ? '../assets/' : '/assets/';
        img.onload = () => {
          drawPanel();
          const maxW = 540;
          const maxH = 92;
          const ratio = Math.min(maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
          const dw = img.width * ratio;
          const dh = img.height * ratio;
          ctx.drawImage(img, (768 - dw) / 2, 16 + (maxH - dh) / 2, dw, dh);
          ctx.fillStyle = isDark ? '#FF785A' : '#A82610';
          ctx.font = 'bold 17px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText('REQUIREMENT CLARIFICATION WORKFLOW', 384, 136);
          tex.needsUpdate = true;
        };
        img.src = `${prefix}${isDark ? 'briefready-logo-dark.png' : 'briefready-logo-light.png'}`;
        return tex;
      }

      function makeKeyboardTex() {
        const c = document.createElement('canvas'); c.width = 256; c.height = 96;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#1E2634'; ctx.fillRect(0, 0, 256, 96);
        ctx.fillStyle = '#475569';
        for (let r = 0; r < 5; r++) {
          for (let k = 0; k < 14; k++) {
            const kw = (r === 4 && k === 4) ? 58 : 14;
            if (r === 4 && k > 4 && k < 8) continue;
            ctx.fillRect(6 + k * 17.5, 8 + r * 17, kw, 13);
          }
        }
        ctx.fillStyle = '#FF6B4A'; ctx.fillRect(228, 42, 18, 13);
        return setColorTex(new THREE.CanvasTexture(c));
      }

      const woodDarkPBR = makeWoodPBR(true);
      const woodLightPBR = makeWoodPBR(false);
      const floorDarkPBR = makeFloorPBR(true);
      const floorLightPBR = makeFloorPBR(false);
      const wallDarkPBR = makeSlatWallPBR(true);
      const wallLightPBR = makeSlatWallPBR(false);
      const metalPBR = makeBrushedMetalPBR();
      const chairDarkPBR = makeFabricPBR('#3B485E', 'rgba(148,163,184,0.12)');
      const chairLightPBR = makeFabricPBR('#444F5E', 'rgba(255,255,255,0.08)', 'rgba(15,23,42,0.12)');
      const deskMatDarkPBR = makeFabricPBR('#252F40', 'rgba(255,255,255,0.05)');
      const deskMatLightPBR = makeFabricPBR('#3A434F', 'rgba(255,255,255,0.06)', 'rgba(0,0,0,0.12)');
      const sofaDarkPBR = makeFabricPBR('#3F5370', 'rgba(255,255,255,0.09)');
      const sofaLightPBR = makeFabricPBR('#4A6376', 'rgba(255,255,255,0.09)', 'rgba(15,23,42,0.1)');
      const rugDarkPBR = makeFabricPBR('#2F3A4E', 'rgba(255,107,74,0.08)');
      const rugLightPBR = makeFabricPBR('#999285', 'rgba(255,248,236,0.09)', 'rgba(110,60,42,0.08)');
      const kbTex = makeKeyboardTex();
      const skyDarkTex = makeSkylineTex(true);
      const skyLightTex = makeSkylineTex(false);
      const signDarkTex = makeBrandSignTex(true);
      const signLightTex = makeBrandSignTex(false);

      // ---- Shared PBR Materials ----
      const matFloor = new THREE.MeshStandardMaterial({
        map: floorDarkPBR.map,
        roughnessMap: floorDarkPBR.roughnessMap,
        bumpMap: floorDarkPBR.bumpMap,
        bumpScale: 0.015,
        roughness: 0.96,
        metalness: 0.06,
        envMapIntensity: 0.65
      });
      const matWall = new THREE.MeshStandardMaterial({
        map: wallDarkPBR.map,
        bumpMap: wallDarkPBR.bumpMap,
        bumpScale: 0.05,
        roughness: 0.86,
        metalness: 0.03
      });
      const matTrim = new THREE.MeshStandardMaterial({
        color: 0x4C586B,
        bumpMap: metalPBR.bumpMap,
        bumpScale: 0.006,
        roughnessMap: metalPBR.roughnessMap,
        roughness: 0.62,
        metalness: 0.80
      });
      const matWood = new THREE.MeshStandardMaterial({
        map: woodDarkPBR.map,
        bumpMap: woodDarkPBR.bumpMap,
        bumpScale: 0.018,
        roughness: 0.46,
        metalness: 0.03,
        envMapIntensity: 0.72
      });
      const matSteel = new THREE.MeshStandardMaterial({
        color: 0x556377,
        bumpMap: metalPBR.bumpMap,
        bumpScale: 0.008,
        roughnessMap: metalPBR.roughnessMap,
        roughness: 0.60,
        metalness: 0.84,
        envMapIntensity: 1.05
      });
      const matGlass = new THREE.MeshPhysicalMaterial
        ? new THREE.MeshPhysicalMaterial({
            color: 0x9BCBF6,
            transparent: true,
            opacity: 0.14,
            roughness: 0.06,
            metalness: 0.06,
            reflectivity: 0.88,
            envMapIntensity: 1.35,
            depthWrite: false
          })
        : new THREE.MeshStandardMaterial({ color: 0x99C8E8, transparent: true, opacity: 0.14, roughness: 0.08, metalness: 0.18, depthWrite: false });
      const matChair = new THREE.MeshStandardMaterial({
        map: chairDarkPBR.map,
        bumpMap: chairDarkPBR.bumpMap,
        bumpScale: 0.016,
        roughness: 0.92,
        metalness: 0.02
      });
      const matDeskMat = new THREE.MeshStandardMaterial({
        map: deskMatDarkPBR.map,
        bumpMap: deskMatDarkPBR.bumpMap,
        bumpScale: 0.012,
        roughness: 0.94,
        metalness: 0.02
      });
      const matPlant = new THREE.MeshStandardMaterial({ color: 0x226840, roughness: 0.64, metalness: 0.02, envMapIntensity: 0.22 });
      const matPlantLight = new THREE.MeshStandardMaterial({ color: 0x2F8554, roughness: 0.60, metalness: 0.02, envMapIntensity: 0.22 });
      const matPotCeramic = new THREE.MeshStandardMaterial({ color: 0x4B5668, roughness: 0.52, metalness: 0.04, envMapIntensity: 0.26 });
      const matSoil = new THREE.MeshStandardMaterial({ color: 0x2A1F16, roughness: 0.96, envMapIntensity: 0.14 });

      // ---- Office Architecture (Floor, Acoustic Slat Back Wall, Glass Partitions, Perimeter Trim, Overhead Lights) ----
      const floor = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.32, 15.4), matFloor);
      floor.position.y = -0.16;
      floor.receiveShadow = true;
      scene.add(floor);
      const grid = new THREE.GridHelper(24, 24, 0x64748B, 0x263449);
      grid.position.y = 0.008;
      grid.material.transparent = true;
      grid.material.opacity = 0.06;
      scene.add(grid);

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(24.4, 5.4, 0.36), matWall);
      backWall.position.set(0, 2.7, -7.55);
      backWall.receiveShadow = true;
      scene.add(backWall);
      // Baseboard & crown brushed-aluminum trim
      const baseboard = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.18, 0.42), matTrim);
      baseboard.position.set(0, 0.09, -7.5);
      scene.add(baseboard);
      const crownTrim = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.12, 0.42), matTrim);
      crownTrim.position.set(0, 5.36, -7.5);
      scene.add(crownTrim);

      // Luminous Architectural Brand Sign (obsidian acrylic at night, matte warm-stone architectural panel by day)
      const signFrame = new THREE.Mesh(new THREE.BoxGeometry(7.38, 1.62, 0.1), matTrim);
      signFrame.position.set(0, 3.65, -7.3);
      scene.add(signFrame);
      const signGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 0.42, 0.24) });
      const signHalo = new THREE.Mesh(new THREE.BoxGeometry(7.52, 0.06, 0.08), signGlowMat);
      signHalo.position.set(0, 2.82, -7.32);
      scene.add(signHalo);
      const signMat = new THREE.MeshStandardMaterial({
        map: signDarkTex,
        emissiveMap: signDarkTex,
        emissive: 0xFFFFFF,
        emissiveIntensity: 0.42,
        roughness: 0.3,
        metalness: 0.08
      });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(7.16, 1.44, 0.14), signMat);
      sign.position.set(0, 3.65, -7.24);
      scene.add(sign);

      // Back-wall Cove Grazing Accent LED Strip tucked cleanly under crown trim
      const coveGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 0.86, 0.68) });
      const coveStrip = new THREE.Mesh(new THREE.BoxGeometry(23.6, 0.05, 0.06), coveGlowMat);
      coveStrip.position.set(0, 5.26, -7.33);
      scene.add(coveStrip);

      // Two Framed Minimalist Art Prints flanking the brand sign on the acoustic slat wall
      [[-7.8, 0], [7.8, 1]].forEach(([ax, variant]) => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.78, 2.22, 0.08), matTrim);
        frame.position.set(ax, 3.05, -7.33);
        frame.castShadow = true;
        scene.add(frame);
        const canvasArt = new THREE.Mesh(
          new THREE.PlaneGeometry(1.6, 2.02),
          new THREE.MeshStandardMaterial({ map: makeArtPrintTex(variant), roughness: 0.72, metalness: 0.02 })
        );
        canvasArt.position.set(ax, 3.05, -7.285);
        scene.add(canvasArt);
      });

      // Floor-to-ceiling Acoustic Glass Perimeter Walls + Columns + Transoms + Privacy Safety Band
      const sideGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.6, 15.2), matGlass);
      sideGlassL.position.set(-12.1, 2.3, 0);
      scene.add(sideGlassL);
      const sideGlassR = sideGlassL.clone();
      sideGlassR.position.x = 12.1;
      scene.add(sideGlassR);
      const matFrostedBand = new THREE.MeshStandardMaterial({ color: 0xE2E8F0, transparent: true, opacity: 0.22, roughness: 0.65, depthWrite: false });
      [-12.1, 12.1].forEach(gx => {
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 15.2), matTrim);
        botRail.position.set(gx, 0.07, 0); scene.add(botRail);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 15.2), matTrim);
        topRail.position.set(gx, 4.65, 0); scene.add(topRail);
        const transom = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 15.2), matTrim);
        transom.position.set(gx, 3.35, 0); scene.add(transom);
        const safetyBand = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.14, 15.1), matFrostedBand);
        safetyBand.position.set(gx, 1.25, 0); scene.add(safetyBand);
      });
      // Structural Corner Columns
      [[-12.1, -7.45], [12.1, -7.45], [-12.1, 7.45], [12.1, 7.45]].forEach(([cx, cz]) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.46, 5.45, 0.46), matTrim);
        col.position.set(cx, 2.725, cz); col.castShadow = true; col.receiveShadow = true;
        scene.add(col);
      });
      for (let z = -7.4; z <= 7.4; z += 3.7) {
        const mL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.7, 0.14), matTrim);
        mL.position.set(-12.1, 2.35, z);
        scene.add(mL);
        const mR = mL.clone(); mR.position.x = 12.1; scene.add(mR);
      }
      // Subtle Inlaid Architectural Floor Zone Mats unifying Front & Back Desk Islands
      const matZone = new THREE.MeshStandardMaterial({ color: 0x1A2232, roughness: 0.96, metalness: 0.02 });
      [-2.4, 2.9].forEach(zz => {
        const zone = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.014, 3.85), matZone);
        zone.position.set(0, 0.007, zz);
        zone.receiveShadow = true;
        scene.add(zone);
      });
      // Contact AO under server rack & lounge furniture
      addContactAO(scene, -10.5, -6.15, 2.3, 1.75);
      addContactAO(scene, 9.4, 6.0, 3.2, 1.6);
      addContactAO(scene, 9.4, 4.88, 2.1, 1.3);

      // Subtle architectural interior glass divider partitions between front & back rows (clear of desk footprints!)
      [-3.1, 3.1].forEach(px => {
        const partPane = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.55, 2.0), matGlass);
        partPane.position.set(px, 0.85, 0.25);
        scene.add(partPane);
        const partRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 2.08), matTrim);
        partRail.position.set(px, 1.64, 0.25);
        scene.add(partRail);
        const partBase = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 2.08), matTrim);
        partBase.position.set(px, 0.04, 0.25);
        scene.add(partBase);
      });

      // Exterior skyline towers
      const towerMat = new THREE.MeshStandardMaterial({ map: skyDarkTex, emissiveMap: skyDarkTex, emissive: 0xFFFFFF, emissiveIntensity: 0.35, roughness: 0.7 });
      [[-18, -4, 12], [-17, 3, 15], [18, -3, 14], [17, 4, 10], [-20, -12, 16], [20, -12, 13]].forEach(([tx, tz, th]) => {
        const tw = new THREE.Mesh(new THREE.BoxGeometry(2.8, th, 2.8), towerMat);
        tw.position.set(tx, th / 2 - 4, tz);
        scene.add(tw);
      });

      // Suspended Architectural Overhead Linear LED Lights (dual steel cables + extruded frame + glowing HDR bar)
      const ceilingLightMats = [];
      [-6.2, 0, 6.2].forEach(x => {
        const housing = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.1, 0.34), matTrim);
        housing.position.set(x, 4.92, 0.25);
        scene.add(housing);
        [-1.6, 1.6].forEach(rx => {
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.7, 6), matSteel);
          rod.position.set(x + rx, 5.3, 0.25);
          scene.add(rod);
        });
        const lMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.48, 1.75) });
        ceilingLightMats.push(lMat);
        const diffuser = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.045, 0.22), lMat);
        diffuser.position.set(x, 4.86, 0.25);
        scene.add(diffuser);
      });

      // Server Rack with Glass Door & Glowing Status LEDs
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.55, 3.65, 1.05), matSteel);
      rack.position.set(-10.5, 1.825, -6.15);
      rack.castShadow = true; rack.receiveShadow = true;
      scene.add(rack);
      const rackDoor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 3.4, 0.04), matGlass);
      rackDoor.position.set(-10.5, 1.825, -5.6);
      scene.add(rackDoor);
      const leds = [];
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 4; c++) {
          const lm = new THREE.MeshBasicMaterial({ color: c % 2 === 0 ? new THREE.Color(0.25, 1.6, 0.75) : new THREE.Color(0.35, 1.25, 1.8) });
          const led = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.04), lm);
          led.position.set(-10.84 + c * 0.22, 0.9 + r * 0.42, -5.63);
          scene.add(led);
          leds.push(led);
        }
      }

      // Lounge Area with Woven Rug, Fabric Sofa, Armrests, Pillows & Oak Coffee Table
      const sofaMat = new THREE.MeshStandardMaterial({ map: sofaDarkPBR.map, bumpMap: sofaDarkPBR.bumpMap, bumpScale: 0.02, roughness: 0.92, envMapIntensity: 0.22 });
      const rugMat = new THREE.MeshStandardMaterial({ map: rugDarkPBR.map, bumpMap: rugDarkPBR.bumpMap, bumpScale: 0.02, roughness: 0.96, envMapIntensity: 0.18 });
      const loungeRug = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.025, 2.8), rugMat);
      loungeRug.position.set(9.4, 0.012, 5.4);
      loungeRug.receiveShadow = true;
      scene.add(loungeRug);
      const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 1.0), sofaMat);
      sofaBase.position.set(9.4, 0.22, 6.0);
      sofaBase.castShadow = true; sofaBase.receiveShadow = true;
      scene.add(sofaBase);
      const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.24), sofaMat);
      sofaBack.position.set(9.4, 0.68, 6.38); sofaBack.castShadow = true;
      scene.add(sofaBack);
      [-1.22, 1.22].forEach(ax => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 1.0), sofaMat);
        arm.position.set(9.4 + ax, 0.52, 6.0); arm.castShadow = true;
        scene.add(arm);
      });
      const pillowMat = new THREE.MeshStandardMaterial({ color: 0xD95338, roughness: 0.9 });
      const pilL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.14), pillowMat);
      pilL.position.set(8.55, 0.62, 6.18); pilL.rotation.set(-0.2, 0.22, 0.12);
      scene.add(pilL);
      const lTable = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.78), matWood);
      lTable.position.set(9.4, 0.38, 4.88); lTable.castShadow = true; lTable.receiveShadow = true;
      scene.add(lTable);
      [[-0.64, -0.3], [0.64, -0.3], [-0.64, 0.3], [0.64, 0.3]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.36, 8), matSteel);
        leg.position.set(9.4 + lx, 0.19, 4.88 + lz);
        scene.add(leg);
      });

      // Subtle Ambient Floating Motes
      const moteCount = 84;
      const motePos = new Float32Array(moteCount * 3);
      for (let i = 0; i < moteCount; i++) {
        motePos[i * 3] = (Math.random() - 0.5) * 22;
        motePos[i * 3 + 1] = 0.5 + Math.random() * 4.2;
        motePos[i * 3 + 2] = (Math.random() - 0.5) * 13;
      }
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
      const moteMat = new THREE.PointsMaterial({ color: 0xFF6B4A, size: 0.065, transparent: true, opacity: 0.42 });
      const motes = new THREE.Points(moteGeo, moteMat);
      scene.add(motes);

      const activeRingMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.55, 0.25), side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
      const activeRing = new THREE.Mesh(new THREE.RingGeometry(1.76, 1.9, 48), activeRingMat);
      activeRing.rotation.x = -Math.PI / 2;
      activeRing.position.y = 0.04;
      scene.add(activeRing);

      // ---- Build 6 Upgraded Workstations (Exact positions preserved!) ----
      const deskHits = [];
      const padMats = [];
      const beacons = [];
      const signboards = [];
      const deskLamps = [];
      const deskLampBulbs = [];
      const screenMats = [];
      const staffHeads = [];

      function makeScreenTex(title, colorHex) {
        const c = document.createElement('canvas'); c.width = 512; c.height = 256;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#0B1220'; ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = colorHex; ctx.fillRect(0, 0, 512, 28);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = 'bold 14px ui-monospace, monospace';
        ctx.fillText(`BRIEFREADY // ${title}`, 16, 19);
        // Realistic app dashboard skeleton lines
        ctx.fillStyle = '#1E293B'; ctx.fillRect(18, 46, 130, 190);
        ctx.fillStyle = '#141D2E'; ctx.fillRect(164, 46, 330, 120);
        ctx.fillStyle = '#141D2E'; ctx.fillRect(164, 178, 330, 58);
        ctx.fillStyle = '#E2E8F0'; ctx.font = 'bold 26px ui-monospace, monospace';
        ctx.fillText(title, 182, 86);
        ctx.fillStyle = '#475569';
        ctx.fillRect(182, 104, 240, 12); ctx.fillRect(182, 126, 180, 12);
        ctx.fillStyle = colorHex;
        ctx.fillRect(182, 146, 120, 10);
        ctx.fillRect(30, 66, 98, 12);
        ctx.fillStyle = '#334155';
        ctx.fillRect(30, 92, 92, 10); ctx.fillRect(30, 114, 78, 10); ctx.fillRect(30, 136, 102, 10);
        return setColorTex(new THREE.CanvasTexture(c));
      }

      const matBezel = new THREE.MeshStandardMaterial({ color: 0x11151E, roughness: 0.34, metalness: 0.6 });
      const matBulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.38, 0.85) });
      const matCoffee = new THREE.MeshStandardMaterial({ color: 0x321F14, roughness: 0.25 });
      const matKb = new THREE.MeshStandardMaterial({ map: kbTex, roughness: 0.55, metalness: 0.15 });
      const matMug = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.22, metalness: 0.05 });

      stations.forEach((st, idx) => {
        const g = new THREE.Group();
        g.position.set(st.pos[0], 0, st.pos[2]);
        scene.add(g);

        const pMat = new THREE.MeshBasicMaterial({ color: st.colorInt, transparent: true, opacity: 0.14 });
        padMats.push(pMat);
        const pad = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.024, 2.35), pMat);
        pad.position.y = 0.012;
        g.add(pad);

        // Oak/Walnut Desktop with Brushed Steel Under-Frame & Cable Tray
        const top = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.095, 1.24), matWood);
        top.position.y = 0.85;
        top.castShadow = true; top.receiveShadow = true;
        g.add(top);
        const frameBar = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 0.06), matSteel);
        frameBar.position.set(0, 0.78, -0.34);
        g.add(frameBar);
        const cableTray = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.16), matSteel);
        cableTray.position.set(0, 0.73, -0.44);
        g.add(cableTray);
        [[-1.14, -0.48], [1.14, -0.48], [-1.14, 0.48], [1.14, 0.48]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.83, 0.065), matSteel);
          leg.position.set(lx, 0.415, lz);
          leg.castShadow = true;
          g.add(leg);
        });
        // Foot sleds linking front & back legs for realistic modern sit/stand frame
        [-1.14, 1.14].forEach(lx => {
          const sled = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.035, 1.08), matSteel);
          sled.position.set(lx, 0.02, 0);
          g.add(sled);
        });

        // Full Stitched Desk Mat under keyboard & mouse
        const deskMat = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.014, 0.56), matDeskMat);
        deskMat.position.set(0.02, 0.904, 0.22);
        deskMat.receiveShadow = true;
        g.add(deskMat);

        // Articulated Dual Monitor Arm (desk clamp + vertical pole + twin angled arms)
        const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.14), matSteel);
        clamp.position.set(0, 0.91, -0.56);
        g.add(clamp);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.58, 12), matSteel);
        pole.position.set(0, 1.18, -0.54);
        pole.castShadow = true;
        g.add(pole);
        [-0.24, 0.24].forEach((ax, mi) => {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.04, 0.045), matSteel);
          arm.position.set(ax, 1.32, -0.44);
          arm.rotation.y = mi === 0 ? 0.35 : -0.35;
          g.add(arm);
        });

        // Dual Bezel-Framed Monitors with Subtle Emissive Screen Glow
        const sTex = makeScreenTex(st.code, st.colorHex);
        const scrMat = new THREE.MeshStandardMaterial({
          map: sTex,
          emissiveMap: sTex,
          emissive: new THREE.Color(st.colorHex),
          emissiveIntensity: 0.42,
          roughness: 0.2,
          metalness: 0.08
        });
        screenMats.push(scrMat);
        [-0.49, 0.49].forEach((sx, mi) => {
          const monGrp = new THREE.Group();
          monGrp.position.set(sx, 1.29, -0.26);
          monGrp.rotation.y = mi === 0 ? 0.16 : -0.16;
          const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.042), matBezel);
          bezel.castShadow = true;
          monGrp.add(bezel);
          const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.89, 0.5), scrMat);
          screen.position.z = 0.022;
          monGrp.add(screen);
          g.add(monGrp);
        });

        // Mechanical Keyboard, Sculpted Mouse, Ceramic Mug & Notebook
        const kb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.028, 0.19), matKb);
        kb.position.set(-0.08, 0.922, 0.2);
        kb.castShadow = true;
        g.add(kb);
        const mouseObj = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), matBezel);
        mouseObj.scale.set(0.76, 0.52, 1.3);
        mouseObj.position.set(0.42, 0.926, 0.22);
        g.add(mouseObj);
        const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.115, 14), matMug);
        mug.position.set(-0.92, 0.956, 0.2);
        mug.castShadow = true;
        g.add(mug);
        const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.048, 12), matCoffee);
        coffee.rotation.x = -Math.PI / 2;
        coffee.position.set(-0.92, 1.008, 0.2);
        g.add(coffee);
        const note = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.31), new THREE.MeshStandardMaterial({ color: 0xF1F5F9, roughness: 0.78 }));
        note.position.set(-0.76, 0.916, -0.04);
        note.rotation.y = 0.2;
        g.add(note);

        // Architect Hinged Desk Lamp + Warm Glowing Bulb + Tuned Warm PointLight
        const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.125, 0.04, 16), matSteel);
        lampBase.position.set(0.98, 0.92, -0.16);
        g.add(lampBase);
        const lampLow = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.032), matSteel);
        lampLow.position.set(0.99, 1.09, -0.16);
        lampLow.rotation.z = -0.18;
        g.add(lampLow);
        const lampUp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.32, 0.03), matSteel);
        lampUp.position.set(0.94, 1.37, -0.12);
        lampUp.rotation.z = 0.48;
        g.add(lampUp);
        const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.16, 16), matBezel);
        lampShade.position.set(0.84, 1.48, -0.06);
        lampShade.rotation.z = 0.52;
        g.add(lampShade);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), matBulb);
        bulb.position.set(0.81, 1.43, -0.04);
        g.add(bulb);
        deskLampBulbs.push(bulb);
        const lamp = new THREE.PointLight(0xFFD296, 0.0, 5.2, 2);
        lamp.position.set(0.76, 1.36, 0.05);
        g.add(lamp);
        deskLamps.push(lamp);

        // Upgraded Ergonomic Mesh Office Chair (5-star base + casters + pneumatic cylinder + armrests + curved back + headrest)
        for (let sp = 0; sp < 5; sp++) {
          const ang = (sp * Math.PI * 2) / 5;
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.032, 0.36), matSteel);
          spoke.position.set(Math.sin(ang) * 0.15, 0.065, 0.72 + Math.cos(ang) * 0.15);
          spoke.rotation.y = ang;
          g.add(spoke);
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.032, 8), matBezel);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(Math.sin(ang) * 0.31, 0.034, 0.72 + Math.cos(ang) * 0.31);
          g.add(wheel);
        }
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.42, 12), matSteel);
        cyl.position.set(0, 0.27, 0.72);
        g.add(cyl);
        const chair = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.095, 0.52), matChair);
        chair.position.set(0, 0.49, 0.72);
        chair.castShadow = true; chair.receiveShadow = true;
        g.add(chair);
        const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.065), matChair);
        cBack.position.set(0, 0.84, 0.96);
        cBack.rotation.x = -0.06;
        cBack.castShadow = true;
        g.add(cBack);
        const cHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), matChair);
        cHead.position.set(0, 1.24, 0.98);
        g.add(cHead);
        [-0.31, 0.31].forEach(ax => {
          const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.05), matSteel);
          armPost.position.set(ax, 0.59, 0.72); g.add(armPost);
          const armPad = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.3), matBezel);
          armPad.position.set(ax, 0.71, 0.7); g.add(armPad);
        });

        // Stylized Staff Figure (preserved & refined fabric roughness)
        const staffMat = new THREE.MeshStandardMaterial({ color: st.staffColor, roughness: 0.78, metalness: 0.02 });
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.54, 16), staffMat);
        torso.position.set(0, 0.84, 0.65); torso.castShadow = true;
        g.add(torso);
        [-0.24, 0.24].forEach(ax => {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.36, 12), staffMat);
          arm.position.set(ax, 0.9, 0.5); arm.rotation.x = -0.7;
          g.add(arm);
        });
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 16), new THREE.MeshStandardMaterial({ color: 0xE6C2A5, roughness: 0.55 }));
        head.position.set(0, 1.32, 0.62); head.castShadow = true;
        g.add(head);
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0x1E1B18, roughness: 0.82 }));
        hair.position.set(0, 1.34, 0.63);
        g.add(hair);
        if (idx % 2 === 1 || idx === 5) {
          const hp = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 18, Math.PI), matSteel);
          hp.position.set(0, 1.32, 0.62);
          g.add(hp);
        }
        // Soft Ground Contact AO under every desk & chair + vertical under-desk cable spine
        addContactAO(g, 0, 0, 3.3, 1.9);
        addContactAO(g, 0, 0.72, 1.15, 1.15);
        const cableSpine = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 8), matBezel);
        cableSpine.position.set(-0.32, 0.36, -0.44);
        g.add(cableSpine);
        const grommet = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.016, 12), matTrim);
        grommet.position.set(-0.32, 0.012, -0.44);
        g.add(grommet);

        // Unique subtle personal prop per desk so no two stations look identical!
        if (idx === 0) {
          const mp = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.052, 0.09, 10), matPotCeramic);
          mp.position.set(0.76, 0.945, 0.3); g.add(mp);
          const ml = new THREE.Mesh(new THREE.DodecahedronGeometry(0.075, 0), matPlantLight);
          ml.position.set(0.76, 1.03, 0.3); g.add(ml);
        } else if (idx === 1) {
          const f1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.34), new THREE.MeshStandardMaterial({ color: 0xF59E0B, roughness: 0.7 }));
          f1.position.set(0.76, 0.915, 0.28); f1.rotation.y = -0.14; g.add(f1);
          const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.34), new THREE.MeshStandardMaterial({ color: 0xE2E8F0, roughness: 0.75 }));
          f2.position.set(0.75, 0.94, 0.28); f2.rotation.y = 0.08; g.add(f2);
        } else if (idx === 2) {
          const tStand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.14), matSteel);
          tStand.position.set(0.78, 0.91, 0.24); g.add(tStand);
          const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.015), matBezel);
          tablet.position.set(0.78, 1.04, 0.21); tablet.rotation.set(-0.35, -0.35, 0); g.add(tablet);
        } else if (idx === 3) {
          const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 10), new THREE.MeshStandardMaterial({ color: 0xF1F5F9, roughness: 0.65 }));
          tube.rotation.z = Math.PI / 2; tube.rotation.y = 0.22;
          tube.position.set(0.74, 0.935, 0.28); g.add(tube);
        } else if (idx === 4) {
          const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.24, 12), new THREE.MeshStandardMaterial({ color: 0x10B981, roughness: 0.28, metalness: 0.45 }));
          bottle.position.set(0.84, 1.02, 0.26); bottle.castShadow = true; g.add(bottle);
        }

        // Signature prop on Live Call desk: broadcast boom mic + glowing cyan ON-AIR tally
        if (idx === 5) {
          const micBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.05, 12), matSteel);
          micBase.position.set(-0.88, 0.92, -0.02); g.add(micBase);
          const micArm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 8), matSteel);
          micArm.position.set(-0.76, 1.13, 0.04); micArm.rotation.z = -0.5; g.add(micArm);
          const micCap = new THREE.Mesh(new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.04, 0.09, 4, 8) : new THREE.CylinderGeometry(0.04, 0.04, 0.14, 10), matBezel);
          micCap.position.set(-0.62, 1.3, 0.1); g.add(micCap);
          const tally = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 1.65, 1.9) }));
          tally.position.set(-0.62, 1.4, 0.1); g.add(tally);
        }
        staffHeads.push(head);

        // HDR-bright Floating Status Beacon
        const bMat = new THREE.MeshBasicMaterial({ color: 0x94A3B8 });
        const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), bMat);
        beacon.position.set(0, 2.35, 0);
        g.add(beacon);
        beacons.push({ mesh: beacon, mat: bMat });

        const sbCanvas = document.createElement('canvas'); sbCanvas.width = 512; sbCanvas.height = 144;
        const sbTex = setColorTex(new THREE.CanvasTexture(sbCanvas));
        const sbSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sbTex, transparent: true, depthTest: true }));
        sbSprite.position.set(0, 3.05, 0);
        sbSprite.scale.set(2.8, 0.78, 1);
        g.add(sbSprite);
        signboards.push({ canvas: sbCanvas, tex: sbTex, sprite: sbSprite, idx });

        const hitBox = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.6, 2.0), new THREE.MeshBasicMaterial({ visible: false }));
        hitBox.position.set(0, 1.3, 0);
        hitBox.userData = { station: idx };
        g.add(hitBox);
        deskHits.push(hitBox);
      });

      // Architectural Ceramic Potted Plants with Soil, Trunk & Layered Botanical Foliage
      const matTrunk = new THREE.MeshStandardMaterial({ color: 0x5B422E, roughness: 0.9 });
      [[-10.4, 5.8], [10.4, -5.8], [10.4, 5.8], [-3.2, -6.2], [3.2, -6.2]].forEach(([px, pz], pi) => {
        addContactAO(scene, px, pz, 1.25, 1.25);
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.27, 0.62, 16), matPotCeramic);
        pot.position.set(px, 0.31, pz); pot.castShadow = true; pot.receiveShadow = true;
        scene.add(pot);
        const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.04, 14), matSoil);
        soil.position.set(px, 0.6, pz); scene.add(soil);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.85, 8), matTrunk);
        trunk.position.set(px, 0.98, pz); trunk.castShadow = true; scene.add(trunk);
        for (let li = 0; li < 6; li++) {
          const ang = (li * Math.PI * 2) / 6 + pi * 0.4;
          const rad = 0.22 + (li % 2) * 0.1;
          const lf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), li % 2 ? matPlant : matPlantLight);
          lf.scale.set(1.2, 0.35, 0.72);
          lf.position.set(px + Math.cos(ang) * rad, 1.32 + (li % 3) * 0.18, pz + Math.sin(ang) * rad);
          lf.rotation.set(0.25 - (li % 2) * 0.4, -ang, 0.3);
          lf.castShadow = true;
          scene.add(lf);
        }
      });

      // Glowing Workflow Path Tube (HDR-bright so selective bloom catches ONLY workflow lines & beacons!)
      const cableCurve = new THREE.CatmullRomCurve3(WORKFLOW_ORDER.map(id => new THREE.Vector3(stations[id].pos[0], 0.045, stations[id].pos[2])));
      const cableMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 0.48, 0.24), transparent: true, opacity: 0.78 });
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 72, 0.055, 8, false), cableMat));

      const packets = [];
      const packetGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);

      function spawnPackets(colorHex = '#F59E0B', count = 4) {
        if (isReduced || !officeVisible) return;
        const baseCol = new THREE.Color(colorHex).multiplyScalar(1.85);
        for (let i = 0; i < count; i++) {
          const mat = new THREE.MeshBasicMaterial({ color: baseCol });
          const pm = new THREE.Mesh(packetGeo, mat);
          scene.add(pm);
          packets.push({ mesh: pm, mat, t: -i * 0.14, speed: 0.34 });
        }
      }

      // ---- Tuned Selective UnrealBloom-Equivalent Post-Processing Pipeline (Pure Core Three.js!) ----
      let bloomEnabled = false;
      let sceneRT = null;
      let bloomRT1 = null;
      let bloomRT2 = null;
      let postScene = null;
      let postCam = null;
      let postQuad = null;
      let extractMat = null;
      let blurMat = null;
      let compositeMat = null;
      let currentIsDark = true;

      try {
        const isGL2 = Boolean(renderer.capabilities?.isWebGL2);
        const halfOk = Boolean(
          THREE.HalfFloatType && (
            isGL2
              ? (renderer.extensions?.get?.('EXT_color_buffer_float') || renderer.extensions?.get?.('EXT_color_buffer_half_float'))
              : renderer.extensions?.get?.('EXT_color_buffer_half_float')
          )
        );
        const rtType = halfOk ? THREE.HalfFloatType : THREE.UnsignedByteType;
        const linOpts = { type: rtType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
        sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: rtType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
        bloomRT1 = new THREE.WebGLRenderTarget(1, 1, linOpts);
        bloomRT2 = new THREE.WebGLRenderTarget(1, 1, linOpts);
        postScene = new THREE.Scene();
        postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const fsVert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

        extractMat = new THREE.ShaderMaterial({
          uniforms: { tDiffuse: { value: null }, threshold: { value: 0.88 } },
          vertexShader: fsVert,
          fragmentShader: `
            uniform sampler2D tDiffuse; uniform float threshold; varying vec2 vUv;
            void main() {
              vec3 c = texture2D(tDiffuse, vUv).rgb;
              float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
              float soft = clamp(lum - threshold, 0.0, 1.0);
              float contrib = max(soft * soft * 2.0, smoothstep(threshold, threshold + 0.55, lum));
              gl_FragColor = vec4(c * contrib, 1.0);
            }
          `
        });

        blurMat = new THREE.ShaderMaterial({
          uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2(1, 0) } },
          vertexShader: fsVert,
          fragmentShader: `
            uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
            void main() {
              vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
              sum += texture2D(tDiffuse, vUv + dir * 1.384615).rgb * 0.316216;
              sum += texture2D(tDiffuse, vUv - dir * 1.384615).rgb * 0.316216;
              sum += texture2D(tDiffuse, vUv + dir * 3.230769).rgb * 0.070270;
              sum += texture2D(tDiffuse, vUv - dir * 3.230769).rgb * 0.070270;
              gl_FragColor = vec4(sum, 1.0);
            }
          `
        });

        compositeMat = new THREE.ShaderMaterial({
          uniforms: {
            tScene: { value: null },
            tBloom: { value: null },
            bloomStrength: { value: 0.48 },
            exposure: { value: 1.08 },
            vignette: { value: 0.24 }
          },
          vertexShader: fsVert,
          fragmentShader: `
            uniform sampler2D tScene; uniform sampler2D tBloom;
            uniform float bloomStrength; uniform float exposure; uniform float vignette; varying vec2 vUv;
            vec3 aces(vec3 x) {
              const float a = 2.51; const float b = 0.03;
              const float c = 2.43; const float d = 0.59; const float e = 0.14;
              return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
            }
            vec3 toSRGB(vec3 c) {
              vec3 lo = c * 12.92;
              vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
              return mix(lo, hi, step(vec3(0.0031308), c));
            }
            void main() {
              vec3 col = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * bloomStrength;
              col = aces(col * exposure);
              float v = smoothstep(0.42, 1.25, length((vUv - 0.5) * vec2(1.15, 1.05)));
              col *= (1.0 - v * vignette);
              gl_FragColor = vec4(toSRGB(clamp(col, 0.0, 1.0)), 1.0);
            }
          `
        });

        postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), extractMat);
        postScene.add(postQuad);
        bloomEnabled = true;
      } catch {
        bloomEnabled = false;
      }

      function renderFrame() {
        if (!bloomEnabled || !sceneRT) {
          renderer.render(scene, camera);
          return;
        }
        // Pass 1: crisp full-res scene
        renderer.setRenderTarget(sceneRT);
        renderer.render(scene, camera);
        // Pass 2: selective bright threshold extract (quarter-res)
        extractMat.uniforms.tDiffuse.value = sceneRT.texture;
        postQuad.material = extractMat;
        renderer.setRenderTarget(bloomRT1);
        renderer.render(postScene, postCam);
        // Pass 3: separable Gaussian blur (H then V at quarter-res for smooth 60 FPS)
        const bw = Math.max(1, bloomRT1.width);
        const bh = Math.max(1, bloomRT1.height);
        blurMat.uniforms.tDiffuse.value = bloomRT1.texture;
        blurMat.uniforms.dir.value.set(1.25 / bw, 0);
        postQuad.material = blurMat;
        renderer.setRenderTarget(bloomRT2);
        renderer.render(postScene, postCam);

        blurMat.uniforms.tDiffuse.value = bloomRT2.texture;
        blurMat.uniforms.dir.value.set(0, 1.25 / bh);
        renderer.setRenderTarget(bloomRT1);
        renderer.render(postScene, postCam);
        // Pass 4: ACES Filmic tone-mapped composite onto screen
        compositeMat.uniforms.tScene.value = sceneRT.texture;
        compositeMat.uniforms.tBloom.value = bloomRT1.texture;
        postQuad.material = compositeMat;
        renderer.setRenderTarget(null);
        renderer.render(postScene, postCam);
      }

      function updateVisuals() {
        const nextIdx = getNextStepIdx();
        const analyzed = hasAnalysisData();
        beacons.forEach((b, i) => {
          const locked = !analyzed && i >= 1 && i <= 4;
          if (currentIsDark) {
            if (locked) { b.mat.color.setRGB(0.24, 0.3, 0.4); padMats[i].color.setHex(0x334155); }
            else if (state.cleared[i]) { b.mat.color.setRGB(0.2, 1.55, 0.72); padMats[i].color.setHex(0x22C55E); }
            else if (i === nextIdx) { b.mat.color.setRGB(1.85, 1.15, 0.2); padMats[i].color.setHex(0xFF5533); }
            else { b.mat.color.setRGB(0.62, 0.74, 0.9); padMats[i].color.setHex(0x64748B); }
          } else {
            if (locked) { b.mat.color.setRGB(0.48, 0.54, 0.62); padMats[i].color.setHex(0x94A3B8); }
            else if (state.cleared[i]) { b.mat.color.setRGB(0.08, 0.68, 0.38); padMats[i].color.setHex(0x059669); }
            else if (i === nextIdx) { b.mat.color.setRGB(0.95, 0.32, 0.14); padMats[i].color.setHex(0xE04322); }
            else { b.mat.color.setRGB(0.38, 0.47, 0.6); padMats[i].color.setHex(0x64748B); }
          }
        });
        signboards.forEach(({ canvas: c, tex, idx }) => {
          const ctx = c.getContext('2d');
          const locked = !analyzed && idx >= 1 && idx <= 4;
          const isDone = state.cleared[idx];
          const isSel = appData.activeDesk === idx;
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.fillStyle = currentIsDark
            ? (locked ? '#0B1120' : (isSel ? '#1E293B' : '#162032'))
            : (locked ? '#E2E8F0' : (isSel ? '#0F172A' : '#FFFFFF'));
          ctx.fillRect(4, 4, c.width - 8, c.height - 8);
          ctx.lineWidth = isSel ? 6 : 4;
          ctx.strokeStyle = locked
            ? (currentIsDark ? '#334155' : '#94A3B8')
            : (isDone ? (currentIsDark ? '#22C55E' : '#059669') : isSel ? (currentIsDark ? '#FF6B4A' : '#C82E12') : (currentIsDark ? '#64748B' : '#334155'));
          ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
          ctx.fillStyle = currentIsDark
            ? (locked ? '#64748B' : '#FFFFFF')
            : (locked ? '#475569' : (isSel ? '#FFFFFF' : '#0F172A'));
          ctx.font = 'bold 28px system-ui, sans-serif';
          ctx.fillText(stations[idx].code, 22, 56);
          ctx.fillStyle = locked
            ? '#64748B'
            : (isDone ? (currentIsDark ? '#4ADE80' : '#047857') : (isSel ? '#FF9074' : (currentIsDark ? '#FBBF24' : '#B45309')));
          ctx.font = 'bold 22px ui-monospace, monospace';
          ctx.fillText(locked ? 'ANALYZE INTAKE FIRST' : (isDone ? 'DONE ✓' : (idx === nextIdx ? stations[idx].sub : 'Click to open')), 22, 104);
          tex.needsUpdate = true;
        });
      }

      function applyTheme(isDark) {
        currentIsDark = isDark;
        scene.background = new THREE.Color(isDark ? 0x090F1D : 0xC7D8E8);
        scene.fog = new THREE.Fog(isDark ? 0x0F172A : 0xD8E3EE, isDark ? 28 : 32, isDark ? 66 : 76);
        if (isDark ? envDark : envLight) scene.environment = isDark ? envDark : envLight;

        // Panoramic Sky Dome colors matched seamlessly to horizon fog
        skyUniforms.uTop.value.setHex(isDark ? 0x050B18 : 0x4A8CCB);
        skyUniforms.uMid.value.setHex(isDark ? 0x10203E : 0x9BC4E6);
        skyUniforms.uHor.value.setHex(isDark ? 0x1E2E4E : 0xD8E3EE);

        // Swap ALL PBR textures cleanly between Dark (twilight slate + walnut) & Light (daylight carpet + honey oak)
        const fp = isDark ? floorDarkPBR : floorLightPBR;
        matFloor.map = fp.map; matFloor.roughnessMap = fp.roughnessMap; matFloor.bumpMap = fp.bumpMap;
        matFloor.roughness = isDark ? 0.96 : 1.0;
        matFloor.metalness = isDark ? 0.08 : 0.0;
        matFloor.envMapIntensity = isDark ? 0.55 : 0.16;
        matFloor.needsUpdate = true;

        const wp = isDark ? wallDarkPBR : wallLightPBR;
        matWall.map = wp.map; matWall.bumpMap = wp.bumpMap;
        matWall.envMapIntensity = isDark ? 0.42 : 0.2;
        matWall.needsUpdate = true;

        const wdp = isDark ? woodDarkPBR : woodLightPBR;
        matWood.map = wdp.map; matWood.bumpMap = wdp.bumpMap;
        matWood.roughness = isDark ? 0.46 : 0.56;
        matWood.envMapIntensity = isDark ? 0.58 : 0.26;
        matWood.needsUpdate = true;

        const cp = isDark ? chairDarkPBR : chairLightPBR;
        matChair.map = cp.map; matChair.bumpMap = cp.bumpMap;
        matChair.envMapIntensity = isDark ? 0.42 : 0.18;
        matChair.needsUpdate = true;

        const dmp = isDark ? deskMatDarkPBR : deskMatLightPBR;
        matDeskMat.map = dmp.map; matDeskMat.bumpMap = dmp.bumpMap;
        matDeskMat.envMapIntensity = isDark ? 0.4 : 0.18;
        matDeskMat.needsUpdate = true;

        const sp = isDark ? sofaDarkPBR : sofaLightPBR;
        sofaMat.map = sp.map; sofaMat.bumpMap = sp.bumpMap;
        sofaMat.envMapIntensity = isDark ? 0.42 : 0.18;
        sofaMat.needsUpdate = true;

        const rp = isDark ? rugDarkPBR : rugLightPBR;
        rugMat.map = rp.map; rugMat.bumpMap = rp.bumpMap;
        rugMat.envMapIntensity = isDark ? 0.35 : 0.15;
        rugMat.needsUpdate = true;

        // Swap architectural brand wall sign (obsidian backlit night panel vs matte warm-stone day panel)
        signMat.map = isDark ? signDarkTex : signLightTex;
        signMat.emissiveMap = signMat.map;
        signMat.emissiveIntensity = isDark ? 0.45 : 0.0;
        signMat.roughness = isDark ? 0.28 : 0.78;
        signMat.metalness = isDark ? 0.08 : 0.02;
        signMat.envMapIntensity = isDark ? 0.45 : 0.16;
        signMat.needsUpdate = true;

        // True real-world sRGB albedos (ColorManagement.legacyMode = false handles sRGB -> linear!)
        matTrim.color.setHex(isDark ? 0x607086 : 0x55606F);
        matTrim.roughness = isDark ? 0.56 : 0.62;
        matTrim.envMapIntensity = isDark ? 1.15 : 0.9;
        matSteel.color.setHex(isDark ? 0x6A7A90 : 0x434D5B);
        matSteel.roughness = isDark ? 0.56 : 0.6;
        matSteel.envMapIntensity = isDark ? 1.15 : 0.92;
        matBezel.color.setHex(isDark ? 0x1E2634 : 0x222832);
        matBezel.envMapIntensity = isDark ? 0.6 : 0.32;
        matMug.color.setHex(isDark ? 0xE2E8F0 : 0xECE8E0);
        matPotCeramic.color.setHex(isDark ? 0x525E72 : 0xCEC7BC);
        matPotCeramic.envMapIntensity = isDark ? 0.42 : 0.24;
        matPlant.color.setHex(isDark ? 0x2B7648 : 0x2B7447);
        matPlantLight.color.setHex(isDark ? 0x3A965E : 0x3E8F5B);
        matZone.color.setHex(isDark ? 0x1F2736 : 0x828486);
        matZone.envMapIntensity = isDark ? 0.38 : 0.16;
        pillowMat.color.setHex(isDark ? 0xC94B32 : 0xB8442B);
        pillowMat.envMapIntensity = isDark ? 0.35 : 0.18;
        matGlass.color.setHex(isDark ? 0x9BCBF6 : 0xAED4F2);
        matGlass.opacity = isDark ? 0.14 : 0.12;
        matGlass.envMapIntensity = isDark ? 1.35 : 1.1;
        matAO.opacity = isDark ? 0.72 : 0.38;
        matFrostedBand.opacity = isDark ? 0.14 : 0.2;

        towerMat.map = isDark ? skyDarkTex : skyLightTex;
        towerMat.emissiveMap = towerMat.map;
        towerMat.emissiveIntensity = isDark ? 0.52 : 0.0;
        towerMat.roughness = isDark ? 0.55 : 0.65;
        towerMat.envMapIntensity = isDark ? 0.4 : 0.3;
        towerMat.needsUpdate = true;

        // Calibrated for Three.js r147 (ColorManagement.legacyMode = false, legacy light scaling)
        hemi.color.setHex(isDark ? 0x92A6C2 : 0xEBF3FC);
        hemi.groundColor.setHex(isDark ? 0x3E352D : 0x8A8276);
        hemi.intensity = isDark ? 0.58 : 0.58;
        sun.color.setHex(isDark ? 0xDCE8FF : 0xFFF5E6);
        sun.intensity = isDark ? 0.68 : 0.78;
        rimFill.color.setHex(isDark ? 0x8BB8F0 : 0xB4D0EC);
        rimFill.intensity = isDark ? 0.34 : 0.18;
        deskLamps.forEach(l => { l.color.setHex(0xFFAF5F); l.distance = 7.0; l.intensity = isDark ? 3.2 : 0.0; });
        if (isDark) matBulb.color.setRGB(1.95, 1.42, 0.88);
        else matBulb.color.setHex(0xC8C2B8);
        deskLampBulbs.forEach(b => { b.visible = true; });
        screenMats.forEach(m => { m.emissiveIntensity = isDark ? 0.48 : 0.08; });
        ceilingLightMats.forEach(m => m.color.setRGB(isDark ? 1.24 : 0.86, isDark ? 1.38 : 0.86, isDark ? 1.66 : 0.84));
        coveGlowMat.color.setRGB(isDark ? 1.18 : 0.68, isDark ? 0.86 : 0.60, isDark ? 0.58 : 0.50);
        cableMat.color.setRGB(isDark ? 1.82 : 0.72, isDark ? 0.48 : 0.22, isDark ? 0.24 : 0.12);
        signGlowMat.color.setRGB(isDark ? 1.52 : 0.55, isDark ? 0.42 : 0.22, isDark ? 0.24 : 0.16);
        activeRingMat.color.setRGB(isDark ? 1.8 : 0.92, isDark ? 0.55 : 0.26, isDark ? 0.25 : 0.10);
        activeRingMat.opacity = isDark ? 0.85 : 0.6;
        moteMat.color.setHex(isDark ? 0xFF8A65 : 0xF5E6C8);
        moteMat.opacity = isDark ? 0.36 : 0.1;
        grid.visible = isDark;
        grid.material.opacity = isDark ? 0.06 : 0.0;

        renderer.toneMappingExposure = isDark ? 1.08 : 0.96;
        if (bloomEnabled) {
          extractMat.uniforms.threshold.value = isDark ? 0.94 : 1.85;
          compositeMat.uniforms.bloomStrength.value = isDark ? 0.42 : 0.04;
          compositeMat.uniforms.exposure.value = isDark ? 1.08 : 0.96;
          compositeMat.uniforms.vignette.value = isDark ? 0.18 : 0.06;
        }
        updateVisuals();
      }
      applyTheme(document.documentElement.classList.contains('dark'));

      const raycaster = new THREE.Raycaster();
      const mouse = new THREE.Vector2();
      let hoveredIdx = -1;
      let downX = 0; let downY = 0; let lastRayAt = 0;

      const tooltip = document.getElementById('desk-tooltip');
      canvas.addEventListener('pointerdown', e => { downX = e.clientX; downY = e.clientY; });
      canvas.addEventListener('pointerleave', () => {
        hoveredIdx = -1;
        if (tooltip) tooltip.style.display = 'none';
      });
      canvas.addEventListener('pointermove', e => {
        if (e.target !== canvas) {
          if (tooltip) tooltip.style.display = 'none';
          return;
        }
        const now = performance.now();
        if (now - lastRayAt < 32) return;
        lastRayAt = now;
        mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const hits = raycaster.intersectObjects(deskHits);
        if (hits.length) {
          hoveredIdx = hits[0].object.userData.station;
          canvas.style.cursor = 'pointer';
          if (tooltip) {
            tooltip.style.display = 'block';
            tooltip.style.left = `${e.clientX + 14}px`;
            tooltip.style.top = `${e.clientY + 14}px`;
            tooltip.textContent = `${stations[hoveredIdx].code} — ${DESK_META[hoveredIdx].title}`;
          }
        } else {
          hoveredIdx = -1;
          canvas.style.cursor = isDragging ? 'grabbing' : 'grab';
          if (tooltip) tooltip.style.display = 'none';
        }
      });
      canvas.addEventListener('pointerup', e => {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6 && hoveredIdx >= 0) {
          selectDesk(hoveredIdx);
        }
      });

      let officeVisible = window.innerWidth > 768;
      let rafId = null;
      let lastTime = performance.now();
      let elapsed = 0;

      function resize3D() {
        const w = Math.max(1, window.innerWidth);
        const h = Math.max(1, window.innerHeight);
        const pr = Math.min(window.devicePixelRatio || 1, 2);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(pr);
        renderer.setSize(w, h);
        if (bloomEnabled && sceneRT) {
          sceneRT.setSize(Math.floor(w * pr), Math.floor(h * pr));
          const bw = Math.max(1, Math.floor((w * pr) / 4));
          const bh = Math.max(1, Math.floor((h * pr) / 4));
          bloomRT1.setSize(bw, bh);
          bloomRT2.setSize(bw, bh);
        }
        officeVisible = w > 768;
        if (officeVisible && !document.hidden && !rafId) {
          lastTime = performance.now();
          rafId = requestAnimationFrame(animate);
        }
      }
      window.addEventListener('resize', resize3D);
      resize3D();

      function animate(now) {
        if (document.hidden || !officeVisible) { rafId = null; return; }
        rafId = requestAnimationFrame(animate);
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        elapsed += dt;

        const alpha = 1 - Math.exp(-6.0 * dt);
        camPos.lerp(desiredPos, alpha);
        camTarget.lerp(desiredTarget, alpha);
        camera.position.copy(camPos);
        camera.lookAt(camTarget);

        const nextIdx = getNextStepIdx();
        if (nextIdx < stations.length) {
          activeRing.visible = true;
          activeRing.position.x = stations[nextIdx].pos[0];
          activeRing.position.z = stations[nextIdx].pos[2];
          if (!isReduced) activeRing.rotation.z = elapsed * 0.9;
        } else {
          activeRing.visible = false;
        }

        if (!isReduced) {
          motes.rotation.y = elapsed * 0.025;
          staffHeads.forEach((h, i) => { h.position.y = 1.32 + Math.sin(elapsed * 2.1 + i) * 0.02; });
          leds.forEach((led, i) => { led.visible = Math.sin(elapsed * 4.5 + i * 1.7) > -0.2; });
        }
        const drawerOpenNow = document.body.classList.contains('drawer-open');
        beacons.forEach((b, i) => {
          if (!isReduced) {
            b.mesh.rotation.y += 1.5 * dt;
            b.mesh.position.y = 2.35 + Math.sin(elapsed * 2.5 + i) * 0.1;
          }
          if (currentIsDark) {
            padMats[i].opacity = hoveredIdx === i ? 0.36 : (i === appData.activeDesk ? 0.24 : 0.1);
          } else {
            padMats[i].opacity = hoveredIdx === i ? 0.28 : (i === appData.activeDesk ? 0.18 : 0.06);
          }
        });
        signboards.forEach(sb => {
          if (sb.sprite) sb.sprite.visible = !(drawerOpenNow && sb.idx === appData.activeDesk);
        });

        for (let i = packets.length - 1; i >= 0; i--) {
          const p = packets[i];
          p.t += p.speed * dt;
          if (p.t >= 0 && p.t <= 1) {
            p.mesh.visible = true;
            const u = Math.min(0.9999, Math.max(0, p.t));
            p.mesh.position.copy(cableCurve.getPointAt(u));
            p.mesh.position.y += 0.14;
          } else if (p.t < 0) {
            p.mesh.visible = false;
          } else {
            scene.remove(p.mesh);
            p.mat.dispose();
            packets.splice(i, 1);
          }
        }

        renderFrame();

        // Live 3D-to-2D Tether Line (dirty-checked to avoid 60fps DOM thrashing)
        const tetherLine = document.getElementById('tether-line');
        const tetherDot = document.getElementById('tether-dot');
        const drawerHead = document.querySelector('.drawer-head');
        if (tetherLine && tetherDot && drawerHead && document.body.classList.contains('drawer-open') && window.innerWidth > 768 && !document.body.classList.contains('approval-mode')) {
          const st = stations[appData.activeDesk] || stations[0];
          const v = new THREE.Vector3(st.pos[0], 1.5, st.pos[2]).project(camera);
          const sx = Math.round(((v.x * 0.5 + 0.5) * window.innerWidth) * 2) / 2;
          const sy = Math.round(((-v.y * 0.5 + 0.5) * window.innerHeight) * 2) / 2;
          const hr = drawerHead.getBoundingClientRect();
          const tx = Math.round((hr.left + hr.width * 0.5) * 2) / 2;
          const ty = Math.round(hr.bottom * 2) / 2;
          const sig = `${sx},${sy},${tx},${ty}`;
          if (tetherLine.dataset.sig !== sig) {
            tetherLine.dataset.sig = sig;
            tetherLine.setAttribute('x1', String(sx));
            tetherLine.setAttribute('y1', String(sy));
            tetherLine.setAttribute('x2', String(tx));
            tetherLine.setAttribute('y2', String(ty));
            tetherDot.setAttribute('cx', String(sx));
            tetherDot.setAttribute('cy', String(sy));
          }
        }
      }

      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && officeVisible && !rafId) {
          lastTime = performance.now();
          rafId = requestAnimationFrame(animate);
        }
      });

      updateVisuals();
      if (officeVisible) rafId = requestAnimationFrame(animate);
      void currentIsDark;

      return {
        spawnPackets,
        updateVisuals,
        applyTheme,
        focusDesk(idx) {
          const st = stations[idx];
          if (st) {
            desiredPos.set(st.cam[0], st.cam[1], st.cam[2]);
            desiredTarget.set(st.look[0], st.look[1], st.look[2]);
          }
          updateVisuals();
        },
        resetOverview() {
          desiredPos.set(0, 14.2, 19.6);
          desiredTarget.set(0, 0.8, 0.3);
        },
        setCameraPose(pos, target) {
          if (Array.isArray(pos) && pos.length === 3) desiredPos.set(pos[0], pos[1], pos[2]);
          if (Array.isArray(target) && target.length === 3) desiredTarget.set(target[0], target[1], target[2]);
        },
        setVisible(vis) {
          officeVisible = vis;
          if (vis && !rafId) { lastTime = performance.now(); rafId = requestAnimationFrame(animate); }
        }
      };
    }

    officeCanvas = init3DStudioOffice();
    if (!officeCanvas) {
      document.getElementById('webgl-fallback')?.classList.add('is-visible');
    }

    // Hero Section CTAs (replaces auto-opening modal on startup)
    document.getElementById('hero-start-btn')?.addEventListener('click', () => {
      selectDesk(0);
      setTimeout(() => document.getElementById('source-input')?.focus(), 140);
    });
    document.getElementById('hero-demo-btn')?.addEventListener('click', () => {
      const proj = getActiveProject();
      const val = SAMPLES.proposal;
      proj.name = 'Optional Demo — 5-Page Site';
      proj.sourceText = val;
      proj.originalSourceText = val;
      proj.rawUnmaskedText = val;
      document.getElementById('source-input').value = val;
      runAnalysis();
    });

    // Scroll-based Next / Previous Desk Navigation
    let lastDeskScrollAt = 0;
    let lastInnerScrollAt = 0;
    document.getElementById('desk-drawer')?.addEventListener('scroll', () => {
      lastInnerScrollAt = performance.now();
    }, { capture: true, passive: true });

    function canScrollInsideTarget(target, deltaY) {
      let node = target && target.nodeType === 1 ? target : target?.parentElement || null;
      while (node && node !== document.body) {
        const style = window.getComputedStyle(node);
        const overflowY = style.overflowY;
        const isScrollable = (overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 2;
        if (isScrollable) {
          if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 2) return true;
          if (deltaY < 0 && node.scrollTop > 2) return true;
        }
        node = node.parentElement;
      }
      return false;
    }

    window.addEventListener('wheel', e => {
      if (window.innerWidth <= 768) return;
      if (document.body.classList.contains('approval-mode')) return;
      if (e.ctrlKey || e.metaKey) return;
      if (document.querySelector('.modal-overlay.is-open')) return;
      const now = performance.now();
      if (canScrollInsideTarget(e.target, e.deltaY)) {
        lastInnerScrollAt = now;
        return;
      }
      if (Math.abs(e.deltaY) < 24) return;
      if (now - lastInnerScrollAt < 550) return;
      if (now - lastDeskScrollAt < 420) return;
      lastDeskScrollAt = now;

      const isOpen = document.body.classList.contains('drawer-open');
      const ord = hasAnalysisData() ? WORKFLOW_ORDER : [0, 5];
      const pos = ord.indexOf(appData.activeDesk);
      if (e.deltaY > 0) {
        if (!isOpen) selectDesk(0);
        else if (pos >= 0 && pos < ord.length - 1) selectDesk(ord[pos + 1]);
      } else if (isOpen) {
        if (pos > 0) selectDesk(ord[pos - 1]);
        else {
          officeCanvas?.resetOverview?.();
          closeDrawer();
        }
      }
    }, { passive: true });

    // Public bridge for modular BriefReady Award Features suite
    window.BriefReadyStudio = Object.freeze({
      getActiveProject,
      getAppData: () => appData,
      getApiConfig: () => apiConfig,
      apiFetch,
      renderAll: renderAllSections,
      selectDesk,
      closeDrawer,
      runAnalysis,
      applyClientReply: (replyText) => {
        const proj = getActiveProject();
        const res = applyClientReplyToProject(proj, replyText);
        if (res.ok) {
          state.cleared[4] = true;
          const srcInp = document.getElementById('source-input');
          if (srcInp) srcInp.value = proj.sourceText || '';
          renderAllSections();
          scheduleSave();
        }
        return res;
      },
      undoReply: () => {
        const proj = getActiveProject();
        if (undoLastReply(proj)) {
          const srcInp = document.getElementById('source-input');
          if (srcInp) srcInp.value = proj.sourceText || '';
          renderAllSections();
          scheduleSave();
          return true;
        }
        return false;
      },
      openDesk5Mcqs: () => {
        selectDesk(4);
        setTimeout(() => {
          const panel = document.getElementById('interactive-mcq-panel');
          if (panel) {
            panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
            panel.classList.remove('br-spotlight');
            void panel.offsetWidth;
            panel.classList.add('br-spotlight');
            setTimeout(() => panel.classList.remove('br-spotlight'), 1800);
          }
        }, 180);
      },
      toast,
      copyText,
      scheduleSave,
      createProject: (name, text, category = 'website') => {
        const p = makeProject(`proj_${Date.now()}`, name, text || '', category);
        appData.projects.push(p);
        appData.openTabIds.push(p.id);
        appData.currentProjectId = p.id;
        const inp = document.getElementById('source-input');
        if (inp) inp.value = text || '';
        renderAllSections();
        return p;
      },
      setSourceText: (text) => {
        const proj = getActiveProject();
        proj.sourceText = text;
        proj.originalSourceText = text;
        proj.rawUnmaskedText = text;
        const inp = document.getElementById('source-input');
        if (inp) inp.value = text;
        updateRestorePiiBtn();
        scheduleSave();
      },
      setCategory: (cat) => {
        const proj = getActiveProject();
        if (Object.prototype.hasOwnProperty.call(PROJECT_CATEGORIES, cat)) {
          proj.category = cat;
          renderProjectTabs();
          scheduleSave();
        }
      },
      openVersionsModal: () => openVersionsModal(getActiveProject()),
      openRulesModal: () => openRulesModal(getActiveProject()),
      openApiModal: () => {
        document.getElementById('api-base-input').value = apiConfig.baseUrl;
        document.getElementById('api-key-input').value = apiConfig.apiKey;
        updateApiStatusUI();
        apiDialog.open(document.getElementById('api-base-input'));
      },
      refreshFromBackend: () => checkBackendHealthAndSync(true),
      resetToFreshWorkspace: () => {
        appData = createDefaultAppData();
        const srcInp = document.getElementById('source-input');
        if (srcInp) srcInp.value = '';
        const repInp = document.getElementById('reply-input');
        if (repInp) repInp.value = '';
        updatePersistBtn();
        updateRestorePiiBtn();
        renderAllSections();
        officeCanvas?.resetOverview?.();
        closeDrawer();
      },
      ensureBackendProject,
      getWorkspaceSnapshot: () => structuredClone({
        currentProjectId: appData.currentProjectId,
        openTabIds: appData.openTabIds,
        activeDesk: appData.activeDesk,
        projects: (appData.projects || []).map(p => ({ ...p, undoStack: [] }))
      }),
      restoreWorkspaceSnapshot: (snap) => {
        if (!snap || !Array.isArray(snap.projects) || !snap.projects.length) return false;
        appData.projects = snap.projects;
        appData.openTabIds = Array.isArray(snap.openTabIds) && snap.openTabIds.length
          ? snap.openTabIds.filter(id => appData.projects.some(p => p.id === id))
          : [appData.projects[0].id];
        if (!appData.openTabIds.length) appData.openTabIds = [appData.projects[0].id];
        appData.currentProjectId = appData.projects.some(p => p.id === snap.currentProjectId)
          ? snap.currentProjectId
          : appData.openTabIds[0];
        appData.activeDesk = Number.isInteger(snap.activeDesk) ? snap.activeDesk : 0;
        const srcInp = document.getElementById('source-input');
        if (srcInp) srcInp.value = state.sourceText || '';
        updateRestorePiiBtn();
        renderAllSections();
        return true;
      },
      upsertBackendProject: (detail) => {
        if (!detail?.id) return null;
        const existing = appData.projects.find(p => p.backendId === detail.id);
        const hydrated = hydrateProjectFromBackend(detail, existing || null);
        if (!existing) appData.projects.push(hydrated);
        if (!appData.openTabIds.includes(hydrated.id)) appData.openTabIds.push(hydrated.id);
        appData.currentProjectId = hydrated.id;
        const srcInp = document.getElementById('source-input');
        if (srcInp) srcInp.value = hydrated.sourceText || '';
        updateRestorePiiBtn();
        renderAllSections();
        return hydrated;
      },
      getDefaultApiBase: () => DEFAULT_API_BASE
    });

    // Honor deep-link query params from home page (?desk=0..5, ?role=client|freelancer, ?demo=1, ?demo_auth=builder|client)
    try {
      const qp = new URLSearchParams(window.location.search);
      const hasOneShot = qp.has('role') || qp.has('demo') || qp.has('demo_auth') || qp.has('desk');
      if (qp.get('role') === 'client') setTimeout(() => document.querySelector('.role-btn[data-role="client"]')?.click(), 120);
      else if (qp.get('role') === 'freelancer') setTimeout(() => document.querySelector('.role-btn[data-role="freelancer"]')?.click(), 120);
      if (qp.get('demo') === '1') setTimeout(() => document.getElementById('hero-demo-btn')?.click(), 180);
      else if (qp.get('demo_auth') === 'builder') setTimeout(() => document.getElementById('hero-demo-builder-btn')?.click(), 220);
      else if (qp.get('demo_auth') === 'client') setTimeout(() => document.getElementById('hero-demo-client-btn')?.click(), 220);
      else if (qp.has('desk')) {
        const dIdx = Number(qp.get('desk'));
        if (Number.isInteger(dIdx) && dIdx >= 0 && dIdx <= 5) setTimeout(() => selectDesk(dIdx), 160);
      }
      // Clean URL bar back to /office after consuming one-shot params (keep ?approve= & #brief= intact!)
      if (!qp.has('approve') && !window.location.hash.startsWith('#brief=') && (hasOneShot || window.location.hash)) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    } catch { /* ignore */ }

    updatePersistBtn();
    document.getElementById('source-input').value = state.sourceText || '';
    updateRestorePiiBtn();
    renderAllSections();
    officeCanvas?.resetOverview?.();
    updateApiStatusUI();
    checkBackendHealthAndSync(true);
    try { window.dispatchEvent(new CustomEvent('briefready:ready')); } catch { /* ignore */ }
  });
})();
