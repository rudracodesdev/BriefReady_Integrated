/* BriefReady — Strict-CSP Safe DOM Markdown Renderer
 * Zero innerHTML / outerHTML / eval. Parses Markdown into clean, styled DOM nodes
 * so headings, bold, italic, code, lists, checklists, tables, blockquotes, links,
 * and dividers render cleanly without visible "#", "**", "*", "`", or "---" symbols.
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

  function appendInline(parent, text) {
    const s = String(text || '');
    // Order: inline code, markdown link, bold (** or __), italic (* or _), strike (~~)
    const rx = /(`[^`\n]+`)|(\[([^\]\n]+)\]\(((?:\([^)\s]*\)|[^)\s])+)\))|(\*\*([^*\n]+?)\*\*)|(__([^_\n]+?)__)|(~~([^~\n]+?)~~)|((?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*))|((?<![A-Za-z0-9_])_(?!\s)([^_\n]+?)(?<!\s)_(?![A-Za-z0-9_]))/g;
    let last = 0;
    let m;
    while ((m = rx.exec(s)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(s.slice(last, m.index)));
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
          appendInline(a, m[3]);
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(m[3]));
        }
      } else if (m[5] || m[7]) {
        const strong = document.createElement('strong');
        appendInline(strong, m[6] ?? m[8]);
        parent.appendChild(strong);
      } else if (m[9]) {
        const del = document.createElement('del');
        appendInline(del, m[10]);
        parent.appendChild(del);
      } else if (m[11] || m[13]) {
        const em = document.createElement('em');
        appendInline(em, m[12] ?? m[14]);
        parent.appendChild(em);
      }
      last = rx.lastIndex;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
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

  function renderInto(container, rawText, opts = {}) {
    if (!container) return container;
    const text = String(rawText ?? '').replace(/\r\n/g, '\n');
    const frag = document.createDocumentFragment();
    const lines = text.split('\n');
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Skip extra blank lines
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

      // Horizontal rule --- / *** / ___
      if (/^(\-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        const hr = document.createElement('hr');
        hr.className = 'br-md-hr';
        frag.appendChild(hr);
        i++;
        continue;
      }

      // Heading # .. ######
      const hm = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
      if (hm) {
        const lvl = Math.min(6, hm[1].length);
        const tag = `h${Math.max(2, Math.min(5, lvl + 1))}`;
        const h = document.createElement(tag);
        h.className = `br-md-h br-md-h${lvl}`;
        appendInline(h, hm[2]);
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
        const hr = document.createElement('tr');
        for (const cell of splitTableRow(line)) {
          const th = document.createElement('th');
          appendInline(th, cell);
          hr.appendChild(th);
        }
        thead.appendChild(hr);
        tbl.appendChild(thead);
        const tbody = document.createElement('tbody');
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          const tr = document.createElement('tr');
          for (const cell of splitTableRow(lines[i])) {
            const td = document.createElement('td');
            appendInline(td, cell);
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
        renderInto(bq, qLines.join('\n'));
        frag.appendChild(bq);
        continue;
      }

      // Task list (- [x] / - [ ]) or unordered list (- / * / •)
      if (/^([-*•]|\u2022)\s+/.test(trimmed)) {
        const ul = document.createElement('ul');
        ul.className = 'br-md-ul';
        while (i < lines.length && /^([-*•]|\u2022)\s+/.test(lines[i].trim())) {
          const rawItem = lines[i].trim().replace(/^([-*•]|\u2022)\s+/, '');
          const li = document.createElement('li');
          const tm = /^\[([ xX])\]\s+(.*)$/.exec(rawItem);
          if (tm) {
            const checked = tm[1].toLowerCase() === 'x';
            li.className = `br-md-task ${checked ? 'is-done' : ''}`;
            const box = document.createElement('span');
            box.className = 'br-md-check';
            box.setAttribute('aria-hidden', 'true');
            box.textContent = checked ? '✓' : '';
            const txt = document.createElement('span');
            appendInline(txt, tm[2]);
            li.append(box, txt);
          } else {
            appendInline(li, rawItem);
          }
          ul.appendChild(li);
          i++;
        }
        frag.appendChild(ul);
        continue;
      }

      // Ordered list 1. 2.
      if (/^\d+[.)]\s+/.test(trimmed)) {
        const ol = document.createElement('ol');
        ol.className = 'br-md-ol';
        while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
          const rawItem = lines[i].trim().replace(/^\d+[.)]\s+/, '');
          const li = document.createElement('li');
          appendInline(li, rawItem);
          ol.appendChild(li);
          i++;
        }
        frag.appendChild(ol);
        continue;
      }

      // Paragraph (coalesce contiguous plain lines with soft line breaks)
      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(```|#{1,6}\s|>\s?|[-*•]\s|\d+[.)]\s|(\-{3,}|\*{3,}|_{3,})$)/.test(lines[i].trim()) &&
        !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      const p = document.createElement('p');
      p.className = 'br-md-p';
      pLines.forEach((pl, idx) => {
        if (idx > 0) p.appendChild(document.createElement('br'));
        appendInline(p, pl);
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

  window.BriefReadyMD = Object.freeze({
    render: renderInto,
    toElement,
    strip: (raw) => String(raw ?? '')
      .replace(/^```[^\n]*\n?|\n?```$/gm, '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/`([^`\n]+)`/g, '$1')
      .trim()
  });
})();
