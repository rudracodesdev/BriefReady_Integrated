/* BriefReady — Strict-CSP Safe DOM Markdown Renderer (v2)
 * Zero innerHTML / outerHTML / eval. Parses Markdown, WhatsApp/Slack *bold*,
 * email Subject headers, A/B/C option rows, nested lists, checklists, tables,
 * blockquotes, code blocks, links, and inline styles into clean DOM nodes
 * with zero stray "#", "**", "*", "`", or "---" symbols left in display.
 * Raw Markdown text is preserved separately for Copy / Download actions.
 */
(() => {
  'use strict';

  function safeUrl(raw) {
    try {
      const u = new URL(String(raw || '').trim(), window.location.origin);
      if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:') return u.href;
    } catch { /* invalid */ }
    return null;
  }

  function stripStray(s) {
    // Only strip dangling literal double-asterisks left by malformed LLM output
    return String(s || '').replace(/\*\*/g, '');
  }

  function normalizeText(raw) {
    let s = String(raw ?? '').replace(/\r\n?/g, '\n');
    // Unescape literal \n sequences only when there are no real newlines and multiple \n tokens exist
    if (!s.includes('\n') && (s.match(/\\n/g) || []).length >= 2) {
      s = s.replace(/\\n/g, '\n');
    }
    return s;
  }

  function appendInline(parent, text, opts = {}) {
    const s = String(text || '');
    const rx = /(`[^`\n]+`)|(\[([^\]\n]+)\]\(((?:\([^)\s]*\)|[^)\s])+)\))|(\*\*\*([^*\n]+?)\*\*\*)|(_{3}([^_\n]+?)_{3})|(\*\*([^*\n]+?)\*\*)|(__([^_\n]+?)__)|(~~([^~\n]+?)~~)|((?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*))|((?<![\p{L}\p{N}_])_(?!\s)([^_\n]+?)(?<!\s)_(?![\p{L}\p{N}_]))/gu;
    let last = 0;
    let m;
    while ((m = rx.exec(s)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(stripStray(s.slice(last, m.index))));
      if (m[1]) {
        const code = document.createElement('code');
        code.className = 'br-md-code';
        code.textContent = m[1].slice(1, -1);
        parent.appendChild(code);
      } else if (m[2]) {
        const href = safeUrl(m[4]);
        if (href) {
          const a = document.createElement('a');
          a.className = 'br-md-link';
          a.href = href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          appendInline(a, m[3], opts);
          parent.appendChild(a);
        } else {
          appendInline(parent, m[3], opts);
        }
      } else if (m[5] || m[7]) {
        const strong = document.createElement('strong');
        const em = document.createElement('em');
        appendInline(em, m[6] ?? m[8], opts);
        strong.appendChild(em);
        parent.appendChild(strong);
      } else if (m[9] || m[11]) {
        const strong = document.createElement('strong');
        appendInline(strong, m[10] ?? m[12], opts);
        parent.appendChild(strong);
      } else if (m[13]) {
        const del = document.createElement('del');
        appendInline(del, m[14], opts);
        parent.appendChild(del);
      } else if (m[15]) {
        // WhatsApp/Slack use *bold*; standard Markdown uses *italic*
        const tag = opts.whatsappBold ? 'strong' : 'em';
        const node = document.createElement(tag);
        appendInline(node, m[16], opts);
        parent.appendChild(node);
      } else if (m[17]) {
        const em = document.createElement('em');
        appendInline(em, m[18], opts);
        parent.appendChild(em);
      }
      last = rx.lastIndex;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(stripStray(s.slice(last))));
  }

  function isTableSep(line) {
    return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
  }

  function splitTableRow(line) {
    let t = line.trim();
    if (t.startsWith('|')) t = t.slice(1);
    if (t.endsWith('|')) t = t.slice(0, -1);
    return t.split('|').map((c) => c.trim());
  }

  const isListLine = (t) => /^([-*•]|\u2022)\s+/.test(t);
  const isOrdLine = (t) => /^\d+[.)]\s+/.test(t);
  const isOptLine = (t) => /^[A-D]\)\s+/.test(t);
  const isHeadingLine = (t) => /^#{1,6}\s*\S/.test(t);
  const isHrLine = (t) => /^(\-{3,}|\*{3,}|_{3,})$/.test(t);

  function renderInto(container, rawText, opts = {}) {
    if (!container) return container;
    const text = normalizeText(rawText);
    const frag = document.createDocumentFragment();
    const lines = text.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) { i++; continue; }

      // Fenced code block ```...```
      if (/^```/.test(trimmed)) {
        const lang = trimmed.slice(3).trim();
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        const pre = document.createElement('pre');
        pre.className = 'br-md-pre';
        if (lang) pre.setAttribute('data-lang', lang);
        const code = document.createElement('code');
        code.textContent = codeLines.join('\n');
        pre.appendChild(code);
        frag.appendChild(pre);
        continue;
      }

      // Horizontal rule
      if (isHrLine(trimmed)) {
        const hr = document.createElement('hr');
        hr.className = 'br-md-hr';
        frag.appendChild(hr);
        i++;
        continue;
      }

      // Email Subject: header line
      const subjM = /^Subject:\s+(.+)$/i.exec(trimmed);
      if (subjM && i < 3) {
        const bar = document.createElement('div');
        bar.className = 'br-md-subject';
        const lbl = document.createElement('span');
        lbl.className = 'br-md-subject-lbl';
        lbl.textContent = 'Subject';
        const val = document.createElement('span');
        appendInline(val, subjM[1], opts);
        bar.append(lbl, val);
        frag.appendChild(bar);
        i++;
        continue;
      }

      // Heading (# Title or ##Title##)
      const hm = /^(#{1,6})\s*(.+?)\s*#*$/.exec(trimmed);
      if (hm) {
        const lvl = Math.min(6, hm[1].length);
        const tag = `h${Math.max(2, Math.min(5, lvl + 1))}`;
        const h = document.createElement(tag);
        h.className = `br-md-h br-md-h${lvl}`;
        appendInline(h, hm[2], opts);
        frag.appendChild(h);
        i++;
        continue;
      }

      // Markdown table
      if (trimmed.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const wrap = document.createElement('div');
        wrap.className = 'br-md-table-wrap';
        const tbl = document.createElement('table');
        tbl.className = 'br-md-table';
        const thead = document.createElement('thead');
        const hrow = document.createElement('tr');
        for (const cell of splitTableRow(line)) {
          const th = document.createElement('th');
          appendInline(th, cell, opts);
          hrow.appendChild(th);
        }
        thead.appendChild(hrow);
        tbl.appendChild(thead);
        const tbody = document.createElement('tbody');
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          const tr = document.createElement('tr');
          for (const cell of splitTableRow(lines[i])) {
            const td = document.createElement('td');
            appendInline(td, cell, opts);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
          i++;
        }
        tbl.appendChild(tbody);
        wrap.appendChild(tbl);
        frag.appendChild(wrap);
        continue;
      }

      // Blockquote >
      if (/^>\s?/.test(trimmed)) {
        const bq = document.createElement('blockquote');
        bq.className = 'br-md-quote';
        const qLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        renderInto(bq, qLines.join('\n'), opts);
        frag.appendChild(bq);
        continue;
      }

      // A) / B) / C) / D) option chips (great for MCQs & client tone messages!)
      if (isOptLine(trimmed)) {
        const list = document.createElement('div');
        list.className = 'br-md-opts';
        while (i < lines.length && isOptLine(lines[i].trim())) {
          const om = /^([A-D])\)\s+(.*)$/.exec(lines[i].trim());
          const row = document.createElement('div');
          row.className = 'br-md-opt';
          const badge = document.createElement('span');
          badge.className = 'br-md-opt-key';
          badge.textContent = om[1];
          const txt = document.createElement('span');
          appendInline(txt, om[2], opts);
          row.append(badge, txt);
          list.appendChild(row);
          i++;
        }
        frag.appendChild(list);
        continue;
      }

      // Task list (- [x] / - [ ]) or unordered list (- / * / •) with indentation depth
      if (isListLine(trimmed)) {
        const ul = document.createElement('ul');
        ul.className = 'br-md-ul';
        while (i < lines.length && isListLine(lines[i].trim())) {
          const indent = (lines[i].match(/^\s*/) || [''])[0].length;
          const rawItem = lines[i].trim().replace(/^([-*•]|\u2022)\s+/, '');
          const li = document.createElement('li');
          if (indent >= 2) li.classList.add('is-nested');
          const tm = /^\[([ xX✓✔])\]\s+(.*)$/.exec(rawItem);
          if (tm) {
            const checked = tm[1].trim() !== '';
            li.classList.add('br-md-task');
            if (checked) li.classList.add('is-done');
            const box = document.createElement('span');
            box.className = 'br-md-check';
            box.setAttribute('aria-hidden', 'true');
            box.textContent = checked ? '✓' : '';
            const txt = document.createElement('span');
            appendInline(txt, tm[2], opts);
            li.append(box, txt);
          } else {
            appendInline(li, rawItem, opts);
          }
          ul.appendChild(li);
          i++;
        }
        frag.appendChild(ul);
        continue;
      }

      // Ordered list 1. 2. (preserve explicit starting number so items separated by options/paragraphs don't reset to 1!)
      if (isOrdLine(trimmed)) {
        const ol = document.createElement('ol');
        ol.className = 'br-md-ol';
        const firstOm = /^(\d+)[.)]\s+/.exec(trimmed);
        if (firstOm && Number(firstOm[1]) > 1) ol.start = Number(firstOm[1]);
        while (i < lines.length && isOrdLine(lines[i].trim())) {
          const rawItem = lines[i].trim().replace(/^\d+[.)]\s+/, '');
          const li = document.createElement('li');
          appendInline(li, rawItem, opts);
          ol.appendChild(li);
          i++;
        }
        frag.appendChild(ol);
        continue;
      }

      // Paragraph
      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^```/.test(lines[i].trim()) &&
        !isHeadingLine(lines[i].trim()) &&
        !/^>\s?/.test(lines[i].trim()) &&
        !isListLine(lines[i].trim()) &&
        !isOrdLine(lines[i].trim()) &&
        !isOptLine(lines[i].trim()) &&
        !isHrLine(lines[i].trim()) &&
        !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      const p = document.createElement('p');
      p.className = 'br-md-p';
      pLines.forEach((pl, idx) => {
        if (idx > 0) p.appendChild(document.createElement('br'));
        appendInline(p, pl, opts);
      });
      frag.appendChild(p);
    }

    container.classList.add('br-md-doc');
    if (opts.compact) container.classList.add('is-compact');
    container.replaceChildren(frag);
    return container;
  }

  function toElement(rawText, opts = {}) {
    const div = document.createElement('div');
    return renderInto(div, rawText, opts);
  }

  function inlineEl(tag, rawText, className = '', opts = {}) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    appendInline(node, normalizeText(rawText).replace(/^#{1,6}\s+/, ''), opts);
    return node;
  }

  function strip(raw) {
    return normalizeText(raw)
      .replace(/^```[^\n]*\n?|\n?```$/gm, '')
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/^\s*[-*•]\s+\[[ xX✓✔]\]\s+/gm, '')
      .replace(/^\s*[-*•]\s+/gm, '')
      .replace(/\*\*\*([^*\n]+)\*\*\*/g, '$1')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/__([^_\n]+)__/g, '$1')
      .replace(/~~([^~\n]+)~~/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/\*\*/g, '')
      .trim();
  }

  window.BriefReadyMD = Object.freeze({
    render: renderInto,
    toElement,
    inlineEl,
    appendInline,
    strip
  });
})();
