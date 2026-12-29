/* BriefReady — Editorial Architectural Home Page (frontend/index.html)
 * Pure DOM (zero innerHTML), strict CSP compliant, optimized for Light & Dark modes.
 * Features:
 * - Real interactive Three.js 6-desk office walkthrough (drag to orbit + click desks + Play Walkthrough!)
 * - Clean /office routing & semantic Home brand navigation
 * - Scroll-integrated per-band architectural depth scenes (zero fixed floating clutter!)
 * - ALL 36 real features organized into 6 clean pillar cards (incl. Multi-Project Tabs & Saved User Accounts!)
 * - Live interactive demos: Stage switcher, Tabbed Multitasking preview, Hallucination Guard,
 *   Quick-Favor Creep Shield, 4-Reader Simulator, Morph Slider, 10-Model 429 Failover Cascade
 * - Fast parallel 18-language MT translator (GTX -> Lingva -> MyMemory, zero LLM latency)
 * - Preserves ?approve= and #brief= client approval links cleanly by routing to /office
 */
(() => {
  'use strict';

  const IS_FILE = window.location.protocol === 'file:';
  const HOME_URL = IS_FILE ? './index.html' : '/';
  const OFFICE_URL = IS_FILE ? './office/index.html' : '/office';
  const officeHref = (qs = '') => `${OFFICE_URL}${qs}`;

  try {
    const _qp = new URLSearchParams(window.location.search);
    if (_qp.get('approve') || window.location.hash.startsWith('#brief=')) {
      window.location.replace(`${OFFICE_URL}${window.location.search}${window.location.hash}`);
      return;
    }
  } catch { /* ignore */ }

  const THEME_KEY = 'briefready_theme_v1';
  const LANG_KEY = 'briefready_ui_lang';
  const CACHE_KEY = 'br_i18n_cache_v3';

  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly' || k === 'open') node[k] = Boolean(v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false || c === true) continue;
      node.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return node;
  };

  const LANG_TO_ISO = {
    en: 'en', or: 'or', odlish: 'or', hi: 'hi', hinglish: 'hi',
    bn: 'bn', as: 'as', te: 'te', ta: 'ta', mr: 'mr', gu: 'gu',
    kn: 'kn', ml: 'ml', pa: 'pa', ur: 'ur', es: 'es', fr: 'fr', de: 'de'
  };
  const LANGUAGES = [
    ['en', 'English', 'Global'], ['or', 'ଓଡ଼ିଆ', 'Odia'], ['odlish', 'Odlish', 'Odia+EN'],
    ['hi', 'हिन्दी', 'Hindi'], ['hinglish', 'Hinglish', 'HI+EN'], ['bn', 'বাংলা', 'Bengali'],
    ['as', 'অসমীয়া', 'Assamese'], ['te', 'తెలుగు', 'Telugu'], ['ta', 'தமிழ்', 'Tamil'],
    ['mr', 'मराठी', 'Marathi'], ['gu', 'ગુજરાતી', 'Gujarati'], ['kn', 'ಕನ್ನಡ', 'Kannada'],
    ['ml', 'മലയാളം', 'Malayalam'], ['pa', 'ਪੰਜਾਬੀ', 'Punjabi'], ['ur', 'اردو', 'Urdu · RTL'],
    ['es', 'Español', 'Spanish'], ['fr', 'Français', 'French'], ['de', 'Deutsch', 'German']
  ];

  // Theme sync (Light + Dark)
  let themeBtn = null;
  let studio3D = null;
  function applyTheme(isDark) {
    document.documentElement.classList.toggle('dark', isDark);
    try { localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light'); } catch { /* ignore */ }
    if (themeBtn) {
      themeBtn.textContent = isDark ? '☀️' : '🌙';
      themeBtn.setAttribute('aria-label', isDark ? 'Switch to Light mode' : 'Switch to Dark mode');
    }
    studio3D?.applyTheme?.(isDark);
  }
  const savedTheme = (() => { try { return localStorage.getItem(THEME_KEY); } catch { return null; } })();
  applyTheme(savedTheme ? savedTheme === 'dark' : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false));

  // Interactive Three.js 6-Desk Office Walkthrough
  const DESK_SPECS = [
    { idx: 0, x: -4.2, z: 2.0, color: 0xFF5533, name: 'Intake & Multimodal', desc: 'Paste messy chats, drop PDF/DOCX/image/audio, clean noise & mask PII.', cam: [-6.4, 4.6, 8.6], look: [-4.2, 0.8, 2.0] },
    { idx: 5, x: 0.0, z: 2.0, color: 0x06B6D4, name: 'Live Call Companion', desc: 'Dictate live calls in 18 languages and tick off open decisions in real time.', cam: [0.0, 4.5, 8.4], look: [0.0, 0.8, 2.0] },
    { idx: 1, x: 4.2, z: 2.0, color: 0x10B981, name: 'Evidence Audit', desc: 'Bidirectional quote highlighting, grounding verifier & edit provenance.', cam: [6.4, 4.6, 8.6], look: [4.2, 0.8, 2.0] },
    { idx: 2, x: 4.2, z: -2.2, color: 0xF59E0B, name: 'Risks & Graph', desc: 'Iceberg alerts, red-flag radar, Like-X deconstructor & 3-col dep graph.', cam: [6.8, 4.8, 3.8], look: [4.2, 0.8, -2.2] },
    { idx: 3, x: 0.0, z: -2.2, color: 0x38BDF8, name: 'Project Brief', desc: 'Clean brief, milestones, PDF export & shareable Q&A sign-off link.', cam: [0.0, 4.8, 4.2], look: [0.0, 0.8, -2.2] },
    { idx: 4, x: -4.2, z: -2.2, color: 0xA855F7, name: 'MCQs & Shield', desc: 'Tailored A/B/C MCQs, v1→v2 diff, Quick-Favor creep detector & Copilot.', cam: [-6.8, 4.8, 3.8], look: [-4.2, 0.8, -2.2] }
  ];

  function mountInteractive3D(canvasEl, onPickDesk, onUserInteract) {
    const THREE = window.THREE;
    const box = canvasEl?.parentElement;
    const showFallback = () => {
      if (!box) return;
      canvasEl.style.display = 'none';
      if (box.querySelector('.brh-3d-fallback')) return;
      box.appendChild(el('div', { className: 'brh-3d-fallback' },
        el('div', { className: 'brh-3d-iso-mini' }, ...DESK_SPECS.map((d) => el('div', { className: 'brh-3d-mini-desk' }, d.name.split(' ')[0]))),
        el('span', { className: 'mono-copy' }, 'WebGL unavailable — click any desk button on the right to jump in.')));
    };
    if (!THREE || !canvasEl || !box) { showFallback(); return null; }
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setClearColor(0x000000, 0);
    } catch { showFallback(); return null; }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1.5, 0.1, 100);
    const curPos = new THREE.Vector3(0, 8.8, 14.8);
    const desiredPos = new THREE.Vector3(0, 8.8, 14.8);
    const curLook = new THREE.Vector3(0, 0.6, 0);
    const desiredLook = new THREE.Vector3(0, 0.6, 0);
    camera.position.copy(curPos);

    const resize = () => {
      const rect = box.getBoundingClientRect();
      const w = Math.max(280, Math.round(rect.width || box.clientWidth || 680));
      const h = Math.max(360, Math.round(rect.height || box.clientHeight || 440));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    setTimeout(resize, 120);
    window.addEventListener('resize', resize);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(box);

    const hemi = new THREE.HemisphereLight(0xFFFFFF, 0x475569, 1.05);
    const sun = new THREE.DirectionalLight(0xFFF6E8, 1.15);
    sun.position.set(10, 16, 10);
    const rim = new THREE.DirectionalLight(0x38BDF8, 0.45);
    rim.position.set(-10, 8, -8);
    scene.add(hemi, sun, rim);

    const floorMat = new THREE.MeshStandardMaterial({ color: 0x0E1525, roughness: 0.4, metalness: 0.14 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.28, 10.0), floorMat);
    floor.position.y = -0.14;
    scene.add(floor);
    const grid = new THREE.GridHelper(16.0, 16, 0xFF6B4A, 0x1E293B);
    grid.position.y = 0.015;
    scene.add(grid);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x162036, roughness: 0.85 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16.0, 3.8, 0.22), wallMat);
    backWall.position.set(0, 1.9, -4.95);
    scene.add(backWall);

    // Subtle LED light bar along top edge of back wall
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0xFF6B4A }));
    ledStrip.position.set(0, 3.65, -4.78);
    scene.add(ledStrip);

    // Side architectural glass panes
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38BDF8, transparent: true, opacity: 0.14, roughness: 0.08, metalness: 0.35 });
    const paneL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.4, 9.6), glassMat);
    paneL.position.set(-7.95, 1.7, -0.1);
    const paneR = paneL.clone(); paneR.position.x = 7.95;
    scene.add(paneL, paneR);

    // Potted studio plants at corners for warmth & realism
    const potMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x10B981, roughness: 0.72 });
    [[-6.9, -4.1], [6.9, -4.1], [-6.9, 4.0], [6.9, 4.0]].forEach(([px, pz]) => {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.52, 12), potMat);
      pot.position.set(px, 0.26, pz);
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), leafMat);
      bush.position.set(px, 0.78, pz);
      scene.add(pot, bush);
    });

    // Subtle crisp wall sign
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 96;
    const sctx = sc.getContext('2d');
    sctx.fillStyle = '#0B1120'; sctx.fillRect(0, 0, 512, 96);
    sctx.strokeStyle = '#FF5533'; sctx.lineWidth = 4; sctx.strokeRect(4, 4, 504, 88);
    sctx.fillStyle = '#FFFFFF'; sctx.font = 'bold 34px system-ui, sans-serif'; sctx.textAlign = 'center';
    sctx.fillText('BRIEFREADY OFFICE', 256, 54);
    sctx.fillStyle = '#FF6B4A'; sctx.font = 'bold 14px ui-monospace, monospace';
    sctx.fillText('6-DESK CLARIFICATION WORKFLOW', 256, 78);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.96, 0.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc) }));
    sign.position.set(0, 2.5, -4.78);
    scene.add(sign);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0xB8926A, roughness: 0.52 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.65 });
    const screenMat = (col) => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.86 });

    const beacons = [];
    const pads = [];
    const hitTargets = [];
    const pts = [];
    let activeOrder = -1;

    DESK_SPECS.forEach((d, i) => {
      const grp = new THREE.Group();
      grp.position.set(d.x, 0, d.z);
      grp.userData.orderIdx = i;

      const padMat = new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.16 });
      const pad = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.04, 1.75), padMat);
      pad.position.y = 0.025;
      pad.userData.orderIdx = i;
      grp.add(pad);
      pads.push(padMat);
      hitTargets.push(pad);

      const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 1.0), woodMat);
      top.position.set(0, 0.82, 0);
      top.userData.orderIdx = i;
      grp.add(top);
      hitTargets.push(top);

      [[-0.9, -0.4], [0.9, -0.4], [-0.9, 0.4], [0.9, 0.4]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 0.08), legMat);
        leg.position.set(lx, 0.41, lz);
        grp.add(leg);
      });

      const monL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 0.05), screenMat(d.color));
      monL.position.set(-0.4, 1.18, -0.2); monL.rotation.y = 0.18;
      const monR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 0.05), screenMat(d.color));
      monR.position.set(0.4, 1.18, -0.2); monR.rotation.y = -0.18;
      monL.userData.orderIdx = i; monR.userData.orderIdx = i;
      grp.add(monL, monR);
      hitTargets.push(monL, monR);

      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.52, 0.55), legMat);
      chair.position.set(0, 0.28, 0.72);
      grp.add(chair);

      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshStandardMaterial({ color: d.color, emissive: d.color, emissiveIntensity: 0.8, roughness: 0.2 })
      );
      beacon.position.set(0, 1.92, 0);
      beacon.userData.orderIdx = i;
      grp.add(beacon);
      beacons.push({ mesh: beacon, phase: i * 1.05 });
      hitTargets.push(beacon);

      scene.add(grp);
      pts.push(new THREE.Vector3(d.x, 0.14, d.z));
    });

    const curve = new THREE.CatmullRomCurve3(pts);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 84, 0.055, 8, false), new THREE.MeshBasicMaterial({ color: 0xFF6B4A, transparent: true, opacity: 0.72 })));

    const packets = [];
    for (let i = 0; i < 8; i++) {
      const pm = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x34D399 : 0x38BDF8 }));
      scene.add(pm);
      packets.push({ mesh: pm, t: i / 8, speed: 0.11 });
    }

    // Orbit drag + Raycast click-to-fly directly onto any 3D desk!
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let dragging = false; let moved = 0; let lx = 0; let ly = 0;
    canvasEl.addEventListener('pointerdown', (e) => {
      dragging = true; moved = 0; lx = e.clientX; ly = e.clientY;
      if (typeof onUserInteract === 'function') onUserInteract();
    });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      if (e && e.type === 'pointerup' && moved < 6) {
        const r = canvasEl.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        pointerNdc.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(hitTargets, false);
        if (hits.length && typeof hits[0].object.userData.orderIdx === 'number') {
          focusOrder(hits[0].object.userData.orderIdx, true);
        }
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', () => { dragging = false; });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lx; const dy = e.clientY - ly;
      moved += Math.abs(dx) + Math.abs(dy);
      lx = e.clientX; ly = e.clientY;
      const off = desiredPos.clone().sub(desiredLook);
      const r = Math.max(4, Math.min(24, off.length()));
      const theta = Math.atan2(off.x, off.z) - dx * 0.009;
      const phi = Math.max(0.32, Math.min(1.26, Math.acos(Math.max(-1, Math.min(1, off.y / Math.max(0.01, r)))) - dy * 0.007));
      desiredPos.set(
        desiredLook.x + r * Math.sin(phi) * Math.sin(theta),
        desiredLook.y + r * Math.cos(phi),
        desiredLook.z + r * Math.sin(phi) * Math.cos(theta)
      );
    });

    const applySceneTheme = (isDark) => {
      floorMat.color.setHex(isDark ? 0x0E1525 : 0xD8D1C2);
      wallMat.color.setHex(isDark ? 0x162036 : 0xEFECE4);
      grid.material.opacity = isDark ? 0.55 : 0.35;
      grid.material.transparent = true;
      hemi.intensity = isDark ? 0.95 : 1.18;
    };
    applySceneTheme(document.documentElement.classList.contains('dark'));

    const focusOrder = (i, notify = false) => {
      activeOrder = i;
      if (i < 0 || i >= DESK_SPECS.length) {
        desiredPos.set(0, 8.8, 14.8);
        desiredLook.set(0, 0.6, 0);
      } else {
        const d = DESK_SPECS[i];
        desiredPos.set(d.cam[0], d.cam[1], d.cam[2]);
        desiredLook.set(d.look[0], d.look[1], d.look[2]);
      }
      pads.forEach((p, idx) => { p.opacity = idx === i ? 0.44 : 0.14; });
      if (notify && typeof onPickDesk === 'function' && i >= 0) onPickDesk(i);
    };

    const isReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let last = performance.now(); let elapsed = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; elapsed += dt;
      curPos.lerp(desiredPos, Math.min(1, dt * 5.2));
      curLook.lerp(desiredLook, Math.min(1, dt * 5.2));
      camera.position.copy(curPos);
      camera.lookAt(curLook);
      if (!isReduced) {
        beacons.forEach((b, i) => {
          b.mesh.rotation.y += dt * (i === activeOrder ? 2.5 : 1.1);
          b.mesh.position.y = 1.92 + Math.sin(elapsed * 2.2 + b.phase) * 0.1;
        });
        packets.forEach((p) => {
          p.t = ((p.t + p.speed * dt) % 1 + 1) % 1;
          const u = Math.min(0.9999, Math.max(0, p.t));
          p.mesh.position.copy(curve.getPointAt(u));
          p.mesh.position.y += 0.08;
        });
      }
      renderer.render(scene, camera);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    return { focusOrder, applyTheme: applySceneTheme };
  }

  // Fast Parallel 18-Language Dedicated MT Translator (GTX -> Lingva -> MyMemory, ZERO LLMs!)
  const origTextMap = new WeakMap();
  const appliedTextMap = new WeakMap();
  let txCache = {};
  try { txCache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch { txCache = {}; }
  let activeLang = (() => { try { return localStorage.getItem(LANG_KEY) || 'en'; } catch { return 'en'; } })();
  let txRunId = 0;
  function setBadge(msg) { const b = $('brh-tx-badge'); if (!b) return; b.classList.toggle('is-hidden', !msg); b.textContent = msg || ''; }
  function collectNodes() {
    const root = $('br-home-root'); if (!root) return [];
    const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      const p = n.parentElement;
      if (!p || ['SCRIPT', 'STYLE', 'SELECT', 'OPTION'].includes(p.tagName) || p.closest('.brh-lang-grid, .brh-brand, [data-no-translate="1"]')) continue;
      const cur = n.nodeValue || ''; const prev = appliedTextMap.get(n);
      if (!origTextMap.has(n) || (prev !== undefined && cur !== prev)) origTextMap.set(n, cur);
      const t = (origTextMap.get(n) || '').trim();
      if (!t || t.length < 2 || t.length > 600 || /^[\d\s.,:%/+\-→←✕✓!•|·()[\]#$₹€£@]+$/.test(t)) continue;
      nodes.push(n);
    }
    return nodes;
  }
  async function translateHome(code) {
    activeLang = code || 'en';
    try { localStorage.setItem(LANG_KEY, activeLang); } catch { /* ignore */ }
    const iso = LANG_TO_ISO[activeLang] || 'en';
    document.documentElement.dir = activeLang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = iso;
    document.querySelectorAll('.brh-lang-card').forEach((c) => c.classList.toggle('is-current', c.dataset.lang === activeLang));
    const sel = $('br-home-lang'); if (sel && sel.value !== activeLang) sel.value = activeLang;
    const myRun = ++txRunId; const nodes = collectNodes();
    if (activeLang === 'en') {
      nodes.forEach((n) => { const o = origTextMap.get(n); if (o !== undefined) { n.nodeValue = o; appliedTextMap.set(n, o); } });
      setBadge(''); return;
    }
    const paint = () => nodes.forEach((n) => {
      const o = origTextMap.get(n) || ''; const k = o.trim();
      const tx = txCache[`${activeLang}::${k}`] || txCache[`${iso}::${k}`];
      if (tx) { const next = `${o.match(/^\s*/)[0]}${tx}${o.match(/\s*$/)[0]}`; if (n.nodeValue !== next) n.nodeValue = next; appliedTextMap.set(n, next); }
    });
    paint();
    const missing = Array.from(new Set(nodes.map((n) => (origTextMap.get(n) || '').trim()).filter((k) => k && !txCache[`${activeLang}::${k}`] && !txCache[`${iso}::${k}`])));
    if (!missing.length) { setBadge(''); return; }
    const t0 = performance.now(); setBadge(`🌐 Translating (${missing.length})...`);
    const chunks = []; let cur = []; let len = 0;
    for (const s of missing) {
      if (cur.length && (len + s.length + 1 > 900 || cur.length >= 10)) { chunks.push(cur); cur = []; len = 0; }
      cur.push(s); len += s.length + 1;
    }
    if (cur.length) chunks.push(cur);
    for (let ci = 0; ci < chunks.length; ci += 3) {
      if (myRun !== txRunId) return;
      await Promise.all(chunks.slice(ci, ci + 3).map(async (ch) => {
        const joined = ch.map((s) => s.replace(/\r?\n/g, ' ⏎ ')).join('\n');
        try {
          const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(iso)}&dt=t&q=${encodeURIComponent(joined)}`);
          if (r.ok) {
            const data = await r.json();
            const lines = (Array.isArray(data?.[0]) ? data[0] : []).map((s) => s?.[0] || '').join('').split('\n');
            if (lines.length === ch.length) {
              ch.forEach((s, i) => { const c = (lines[i] || '').replace(/\s*⏎\s*/g, '\n').trim(); if (c) { txCache[`${activeLang}::${s}`] = c; txCache[`${iso}::${s}`] = c; } });
              return;
            }
          }
        } catch { /* fallback */ }
        // Cascade fallback: Lingva -> MyMemory (preserves resilience when GTX rate-limits!)
        for (const s of ch) {
          if (myRun !== txRunId) return;
          try {
            const lv = await fetch(`https://lingva.ml/api/v1/en/${encodeURIComponent(iso)}/${encodeURIComponent(s.slice(0, 600))}`);
            if (lv.ok) { const ljson = await lv.json(); if (ljson?.translation) { txCache[`${activeLang}::${s}`] = ljson.translation; txCache[`${iso}::${s}`] = ljson.translation; continue; } }
          } catch { /* fallback */ }
          try {
            const r2 = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(s.slice(0, 480))}&langpair=en|${encodeURIComponent(iso)}`);
            if (r2.ok) { const j = await r2.json(); const tx = (j?.responseData?.translatedText || '').trim(); if (tx && !tx.toUpperCase().includes('MYMEMORY WARNING')) { txCache[`${activeLang}::${s}`] = tx; txCache[`${iso}::${s}`] = tx; } }
          } catch { /* ignore */ }
        }
      }));
    }
    if (myRun !== txRunId) return;
    try { const s = JSON.stringify(txCache); if (s.length < 400000) localStorage.setItem(CACHE_KEY, s); } catch { /* ignore */ }
    paint(); setBadge(`✓ ${((performance.now() - t0) / 1000).toFixed(1)}s`);
    setTimeout(() => { if (myRun === txRunId) setBadge(''); }, 1500);
  }

  // ALL 36 Real Features Organized into 6 Balanced Pillar Cards
  const PILLARS = [
    { ico: '📎', title: 'Intake & Multimodal', desk: 0, items: [
      ['Multimodal File Intake', 'PDF, DOCX, TXT/MD, screenshots & audio up to 15 MB.'],
      ['Messy Chat Cleaner', 'Strips WhatsApp/Slack noise while keeping speakers.'],
      ['Timestamped Voice Citations', 'Clickable [00:42–00:58] inline audio replay chips.'],
      ['Wireframe Spatial Pinning', 'Pin Unclear flags directly on image coordinates & persist.'],
      ['Multi-Source Conflict Merger', 'Detects contradictions across emails, PDFs & chats.'],
      ['Live Call Companion', 'Real-time mic capture ticking off open decisions.']
    ]},
    { ico: '🛡', title: 'Trust & Grounding', desk: 1, items: [
      ['Bidirectional Highlighting', 'Click quote or requirement to jump both ways.'],
      ['Post-Generation Verifier', 'Word-boundary + fuzzy span strips hallucinations.'],
      ['Explainable Badges', '1-line rationale on Confirmed, Unclear & Missing.'],
      ['Strict vs. Advisory Sandbox', 'Keeps AI tips isolated from factual client scope.'],
      ['Edit Provenance Tracking', 'Manual edits tag “Edited by You” & detach quotes.'],
      ['Local Privacy Shield', 'Masks names, emails, phones, payment IDs & keys before AI sees them.']
    ]},
    { ico: '⚡', title: 'Intelligence & Radar', desk: 2, items: [
      ['Unified Readiness Score', 'One clear 0–100% readiness score across every view.'],
      ['Contradiction Detector', 'Flags “full store, super simple, by Friday” traps.'],
      ['Iceberg Feature Alerts', 'Spots hidden work inside phrases like “simple login”.'],
      ['Domain-Adaptive Checklists', '9 project types: Web, App, E-Com, UI/UX, Video, AI.'],
      ['Red-Flag & Creep Radar', 'Spots unlimited revisions & unpaid discovery work.'],
      ['Visual Dependency Map', 'Shows which tasks are ready vs. waiting on the client.']
    ]},
    { ico: '🗂', title: 'Multitasking & Accounts', desk: 0, items: [
      ['Multi-Project Tab System', 'Color-coded client tabs — switch, rename, close w/ Undo.'],
      ['All Projects Directory', 'Manage every open & archived project in one view.'],
      ['Saved User Profiles', 'Save and reopen every project cleanly across sessions.'],
      ['Agency vs. Client Role', 'Stores your perspective & tailors questions and copy.'],
      ['Auto-Save & Fresh Guest', 'Guest mode starts clean; 1-click Demo Builder & Client.'],
      ['Command Palette & Keys', 'Quick search (Ctrl+K), 1–6 desk keys, Ctrl+Enter run.']
    ]},
    { ico: '🌐', title: 'Multilingual & Sharing', desk: 4, items: [
      ['18-Language Translation', 'Fast dedicated translation across Indian & global languages.'],
      ['Shareable Question Link', 'Send one link so anyone can answer open questions inline.'],
      ['Tailored A/B/C MCQs', 'Clickable options tailored for Builders OR Clients.'],
      ['Client Self-Check Mode', 'Clients check their own brief before sending it out.'],
      ['Tone Switcher & Read-Aloud', 'Copy cleanly as plain text or listen via voice playback.'],
      ['Scope Negotiation Helper', 'Trade-off advice and polite client phrasing on demand.']
    ]},
    { ico: '🔒', title: 'Lifecycle & Scope Shield', desk: 3, items: [
      ['Multi-Round v1→v2 Diff', 'Follow-up replies flip gaps & track readiness progress.'],
      ['Auto Out-of-Scope Block', 'Unresolved items go straight to “Not Included Yet”.'],
      ['Testable Handover Checks', 'Clear pass/fail acceptance checklists saved with the brief.'],
      ['Dependency Milestones', 'Phases tied directly to assets the client owes first.'],
      ['Zero-Login Approval Link', 'Clients answer questions inline & confirm scope on one page.'],
      ['Quick-Favor Creep Shield', 'Flags post-approval extras + drafts polite change orders.']
    ]}
  ];

  const MODEL_CASCADE = [
    ['gemini-3.5-flash-lite', 'Primary · Fast'], ['gemini-3.1-flash-lite', 'Fast Backup'],
    ['gemini-3.8-flash', 'High Quality'], ['gemini-3.6-flash', 'Balanced'],
    ['gemini-helium', 'Deep Reasoning'], ['gemini-4-hydrogen', 'Complex Briefs'],
    ['gemini-3-flash-preview', 'Preview Backup'], ['gemini-2.5-flash-lite', 'Lightweight'],
    ['gemma-4-31b-it', 'High Capacity'], ['gemma-4-26b-a4b-it', 'High Capacity'],
    ['Local Rules Engine', 'Instant · Offline']
  ];

  const DEMO_TABS = [
    { name: 'Harbor Roast Café', cls: '', cat: 'STOREFRONT', score: '84% READY', meta: 'v2 · 5 verified · 1 open (Tax handling) · Synced to profile', quote: '“Home, Menu, Order Inquiry + $2,500 budget · 5-week schedule.”' },
    { name: 'Utkal Crafts (ଓଡ଼ିଆ)', cls: 'c-blue', cat: 'COMMERCE', score: '52% REVIEW', meta: 'v1 · Translated in 0.4s · PII shielded ([EMAIL_1])', quote: '“ଅନଲାଇନ୍ ଷ୍ଟୋର୍ ୱେବସାଇଟ୍ ଦରକାର login ଏବଂ Razorpay payment ସହିତ।”' },
    { name: 'Helios HR Portal', cls: 'c-green', cat: 'WEB APP', score: '95% LOCKED', meta: 'Signed & Locked · Creep Shield active · Handover 5/5 ready', quote: '“Phase 1 locked — Admin roles formally moved to Phase 2.”' }
  ];

  const READERS_DATA = {
    premium: { quote: '“premium”', bars: [['Bespoke visual polish', 2, 50], ['Custom motion & brand kit', 1, 25], ['High-end template setup', 1, 25]], q: 'When you ask for “premium”, do you expect custom art direction, motion, or a refined template?' },
    'quick checkout': { quote: '“quick checkout”', bars: [['Guest checkout only', 1, 25], ['UPI + card gateway', 2, 50], ['Saved cards + invoices', 1, 25]], q: 'Should checkout support guest orders, UPI/cards, or automated tax invoices?' },
    asap: { quote: '“asap”', bars: [['This week (cut scope)', 1, 25], ['Next 2–3 weeks', 2, 50], ['Within 4–6 weeks', 1, 25]], q: 'What exact calendar launch date (YYYY-MM-DD) are we committing to?' }
  };

  const COMPARE_ROWS = [
    ['Unsupported Claims', 'Fabricates timelines & prices', 'Verified against source text or marked Missing'],
    ['Client Questions', 'Manual back-and-forth emails', 'One shareable link — answer inline, no login'],
    ['Parallel Projects', 'Buried in scattered threads', 'Color-coded workspace tabs + saved profiles'],
    ['Sensitive Data (PII)', 'Exposes raw contact & payment info', 'Masked locally before any AI or translation call'],
    ['Reliability', 'Stops when one model is busy', 'Automatic backup models + offline local rules'],
    ['Post-Launch Creep', 'Stops after first draft', 'Locked sign-off link + change-order drafts']
  ];

  const FAQ_DATA = [
    ['What does BriefReady cost to run?', 'Core rule checks, local privacy masking, the six-station workflow, multi-tab workspaces, shareable Q&A links, exports, and translation are all free. Optional AI features run on Google AI Studio’s free tier.'],
    ['Do clients need an account to answer questions?', 'No! Share a single link from your brief — your client or teammate opens it on any phone or browser, picks answers inline, and confirms scope without creating an account.'],
    ['How do multiple client briefs stay organized?', 'Keep separate color-coded tabs open side by side, rename or close with Undo, view everything in All Projects, and restore saved work anytime inside your account.'],
    ['How does BriefReady prevent invented requirements?', 'AI only drafts candidate claims. Built-in verification checks each quote directly against the original client message — anything unbacked drops straight to Missing.'],
    ['How are 18 languages translated so quickly?', 'BriefReady uses fast dedicated translation services with smart caching instead of waiting on slow AI models to rewrite every label.'],
    ['What happens if an AI model is busy or offline?', 'Busy models are skipped automatically as requests move down our backup chain — and instant offline Local Rules keep the entire app working even without internet AI.']
  ];

  function boot() {
    const root = $('br-home-root'); if (!root) return;

    const progressFill = el('div', { className: 'brh-progress-fill' });
    const rail = el('div', { className: 'brh-progress-rail', 'aria-hidden': 'true' }, progressFill);

    const langSel = el('select', { id: 'br-home-lang', className: 'br-lang-select', 'aria-label': 'Select language', onChange: (e) => translateHome(e.target.value) },
      ...LANGUAGES.map(([c, nat, sub]) => el('option', { value: c }, `${nat} (${sub})`)));
    langSel.value = activeLang;

    themeBtn = el('button', { type: 'button', className: 'btn btn-icon', 'aria-label': 'Toggle theme', onClick: () => applyTheme(!document.documentElement.classList.contains('dark')) },
      document.documentElement.classList.contains('dark') ? '☀️' : '🌙');

    // Clean smooth section scroll helper — zero #... clutter in the address bar!
    const scrollToSection = (id) => {
      const target = document.getElementById(id);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      try {
        if (window.location.hash && !window.location.hash.startsWith('#brief=')) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      } catch { /* ignore */ }
    };

    const makeBrandLogo = (cls = 'brh-brand-logo') => el('span', { className: 'br-brand-logos' },
      el('img', { className: `${cls} br-logo-light`, src: './assets/briefready-logo-light.png', alt: 'BriefReady' }),
      el('img', { className: `${cls} br-logo-dark`, src: './assets/briefready-logo-dark.png', alt: 'BriefReady' }));

    // Refined Floating Navbar with BriefReady Script+Pen Logo
    const navShell = el('div', { className: 'brh-nav-shell' },
      el('header', { className: 'brh-nav' },
        el('a', { className: 'brh-brand', href: HOME_URL, title: 'BriefReady Home', 'aria-label': 'BriefReady Home' },
          makeBrandLogo('brh-brand-logo')),
        el('nav', { className: 'brh-nav-links', 'aria-label': 'Sections' },
          el('button', { type: 'button', className: 'brh-nav-link', onClick: () => scrollToSection('office-tour') }, 'Stations'),
          el('button', { type: 'button', className: 'brh-nav-link', onClick: () => scrollToSection('multitask') }, 'Workspaces'),
          el('button', { type: 'button', className: 'brh-nav-link', onClick: () => scrollToSection('arena') }, 'Live Lab'),
          el('button', { type: 'button', className: 'brh-nav-link', onClick: () => scrollToSection('all-features') }, 'Features'),
          el('button', { type: 'button', className: 'brh-nav-link', onClick: () => scrollToSection('faq') }, 'FAQ')),
        el('div', { className: 'brh-nav-actions' }, langSel, themeBtn, el('a', { className: 'brh-key-btn is-sm', href: officeHref() }, el('span', { className: 'brh-cta-long' }, 'Launch '), 'Office →'))));

    // BAND 1: Original Hero + Interactive 4-Stage Mockup + Integrated Drafting Floor Scene
    const mockCard = el('div', { className: 'brh-mock-card' });
    const stageTabs = ['Intake', 'Verify', 'Clarify', 'Sign Off'].map((lbl, i) =>
      el('button', { type: 'button', className: `brh-stage-tab ${i === 0 ? 'is-on' : ''}`, onClick: () => setHeroStage(i) }, `${i + 1}. ${lbl}`));
    function setHeroStage(idx) {
      stageTabs.forEach((b, i) => b.classList.toggle('is-on', i === idx));
      if (idx === 0) {
        mockCard.replaceChildren(
          el('div', { className: 'row-between' }, el('strong', {}, 'Incoming Client Thread'), el('span', { className: 'stamp stamp-ink' }, 'STAGE 1')),
          el('div', { className: 'brh-quote-box' }, 'Need a ', el('span', { className: 'brh-u-unc' }, 'premium'), ' ', el('span', { className: 'brh-u-good' }, 'five-page website'), ' with ', el('span', { className: 'brh-u-unc' }, 'quick checkout'), '. Ship ', el('span', { className: 'brh-u-miss' }, 'asap'), '.'),
          el('div', { className: 'mono-copy' }, 'Ambiguous wording flagged automatically · PII masked locally'),
          el('div', { className: 'row-between' }, el('a', { className: 'brh-key-btn is-sm', href: officeHref('?demo=1') }, 'Run Check ', el('span', { className: 'brh-keycap' }, 'Ctrl ↵')), el('span', { className: 'mono-copy' }, '18 languages')));
      } else if (idx === 1) {
        mockCard.replaceChildren(
          el('div', { className: 'row-between' }, el('strong', {}, 'Quote Audit · Evidence Split'), el('span', { className: 'stamp stamp-conf' }, '✓ 100% VERIFIED')),
          el('div', { className: 'brh-triage-cols' },
            el('div', { className: 'brh-pile is-conf' }, el('strong', {}, 'CONFIRMED (1)'), el('span', {}, '5-page website')),
            el('div', { className: 'brh-pile is-unc' }, el('strong', {}, 'UNCLEAR (2)'), el('span', {}, '“premium” · checkout')),
            el('div', { className: 'brh-pile is-miss' }, el('strong', {}, 'MISSING (4)'), el('span', {}, 'Date, Budget, Owner, DoD'))),
          el('div', { className: 'mono-copy' }, 'Every confirmed requirement points directly to verbatim client text.'));
      } else if (idx === 2) {
        mockCard.replaceChildren(
          el('div', { className: 'row-between' }, el('strong', {}, 'Client-Ready A/B/C Options'), el('span', { className: 'stamp stamp-accent' }, '27% → 86%')),
          el('div', { className: 'brh-pile is-conf' }, el('strong', {}, 'Q1. Target launch window?'), el('span', {}, '✓ Picked: B) 4–6 weeks (full build)')),
          el('div', { className: 'brh-pile' }, el('strong', {}, 'Q2. Content & photo owner?'), el('span', {}, 'A) Client  ·  B) Team  ·  C) Shared')),
          el('div', { className: 'mono-copy' }, 'Copy cleanly as plain text or share straight to chat/email.'));
      } else {
        mockCard.replaceChildren(
          el('div', { className: 'row-between' }, el('strong', {}, 'One-Link Q&A & Sign-Off'), el('span', { className: 'stamp stamp-conf' }, 'LOCKED')),
          el('div', { className: 'brh-pile is-conf' }, el('strong', {}, 'Share With Anyone — Zero Login'), el('span', {}, 'Clients answer open questions inline & confirm scope on one page.')),
          el('div', { className: 'brh-pile is-miss' }, el('strong', {}, '⚡ Extra Ask Flagged: “Add SMS alerts”'), el('span', {}, 'Out of Original Scope → Change-order reply drafted!')));
      }
    }
    setHeroStage(0);

    const heroFx = el('div', { className: 'brh-band-fx brh-fx-hero', 'aria-hidden': 'true' },
      el('div', { className: 'brh-hero-plane' }),
      el('div', { className: 'brh-hero-beam' }),
      el('span', { className: 'brh-cross-mark cm-tl' }, '+'),
      el('span', { className: 'brh-cross-mark cm-br' }, '+'));

    const heroBand = el('section', { className: 'brh-hero-band brh-scroll-band' },
      heroFx,
      el('div', { className: 'brh-wrap brh-hero-grid' },
        el('div', { className: 'brh-hero-left' },
          el('span', { className: 'brh-eyebrow', style: { alignSelf: 'flex-start' } }, 'EVIDENCE-FIRST SCOPING WORKSPACE'),
          el('h1', { className: 'brh-h1' }, 'Quote every requirement. ', el('span', { className: 'brh-accent-word' }, 'Guess'), ' nothing.'),
          el('p', { className: 'brh-lead' }, 'BriefReady turns raw emails, chats, docs, voice notes, and sketches into verified project briefs — share one link so clients answer open questions directly and lock scope without guesswork.'),
          el('div', { className: 'btn-group' },
            el('a', { className: 'brh-key-btn', href: officeHref() }, 'Launch Office →'),
            el('a', { className: 'brh-key-btn is-ghost', href: officeHref('?role=client') }, '👤 Client Self-Check'),
            el('a', { className: 'btn btn-sm btn-violet', href: officeHref('?demo=1') }, '▶ Open Sample')),
          el('div', { className: 'brh-trust-row' },
            el('span', {}, 'Shareable Q&A link'),
            el('span', {}, 'Zero mandatory signup'),
            el('span', {}, '18 languages'),
            el('span', {}, 'Local privacy shield'))),
        el('div', { className: 'brh-hero-stage' },
          el('div', { className: 'brh-stage-tabs', role: 'tablist', 'aria-label': 'Workflow preview' }, ...stageTabs),
          mockCard)));

    // BAND 2: Ticker + Stats Ribbon (human-readable product metrics — zero DB/protocol jargon)
    const mPills = [
      ['SHAREABLE Q&A LINKS', 'is-accent'], ['ZERO-LOGIN CLIENT ANSWERS', 'is-conf'], ['QUOTE-VERIFIED SPECS', 'is-conf'],
      ['MULTI-TAB WORKSPACES', 'is-accent'], ['HIDDEN-SCOPE ALERTS', 'is-unc'], ['LOCAL PRIVACY MASKING', 'is-conf'],
      ['FAST 18-LANGUAGE TRANSLATION', 'is-accent'], ['CHANGE-ORDER DRAFTS', 'is-miss'], ['ALWAYS-ON BACKUP AI', 'is-conf']
    ];
    const band2 = el('div', {},
      el('div', { className: 'brh-marquee-wrap', 'aria-hidden': 'true' },
        el('div', { className: 'brh-marquee-track' }, ...[...mPills, ...mPills].map(([t, c]) => el('span', { className: `brh-mpill ${c}` }, t)))),
      el('div', { className: 'brh-wrap' },
        el('div', { className: 'brh-stats-ribbon brh-reveal' },
          ...[['36', 'Built-In Tools'], ['6', 'Guided Stations'], ['18', 'Languages Supported'], ['1-Link', 'Share Q&A & Sign-Off'], ['20', 'Ready Scenarios'], ['100%', 'Quote-Backed']]
            .map(([n, l]) => el('div', { className: 'brh-stat-tile' }, el('div', { className: 'brh-stat-num' }, n), el('div', { className: 'brh-stat-lbl' }, l))))));

    // BAND 3: Interactive 6-Desk Office Walkthrough + Integrated Drafting Horizon
    const c3d = el('canvas', { id: 'brh-3d-canvas', 'aria-label': 'Interactive 6-desk BriefReady office walkthrough' });
    const capDot = el('span', { className: 'brh-3d-caption-dot', 'aria-hidden': 'true' });
    const capTxt = el('span', {}, 'Overview · 6 Desks Connected');
    const caption3d = el('div', { className: 'brh-3d-caption' }, capDot, capTxt);
    const deskBtns = DESK_SPECS.map((d, i) => el('button', {
      type: 'button', className: 'brh-desk-btn',
      onClick: () => { stopAutoTour(); select3D(i); }
    }, el('strong', {}, d.name), el('span', {}, d.desc)));
    const launchBtn = el('a', { className: 'brh-key-btn is-sm', href: officeHref('?desk=0') }, 'Open Intake Desk →');
    let autoTourTimer = null;
    let tourStep = 0;
    const playTourBtn = el('button', { type: 'button', className: 'btn btn-sm btn-emerald', onClick: () => toggleAutoTour() }, '▶ Play Walkthrough');
    function stopAutoTour() {
      if (autoTourTimer) { clearInterval(autoTourTimer); autoTourTimer = null; }
      playTourBtn.textContent = '▶ Play Walkthrough';
    }
    function toggleAutoTour() {
      if (autoTourTimer) { stopAutoTour(); return; }
      playTourBtn.textContent = '⏸ Stop Walkthrough';
      select3D(tourStep);
      autoTourTimer = setInterval(() => {
        tourStep = (tourStep + 1) % DESK_SPECS.length;
        select3D(tourStep);
      }, 2600);
    }
    function select3D(i) {
      tourStep = i;
      deskBtns.forEach((b, idx) => b.classList.toggle('is-on', idx === i));
      studio3D?.focusOrder?.(i, false);
      const spec = DESK_SPECS[i];
      capTxt.textContent = `${i + 1}/6 · ${spec.name}`;
      capDot.style.background = `#${spec.color.toString(16).padStart(6, '0')}`;
      launchBtn.href = officeHref(`?desk=${spec.idx}`);
      launchBtn.textContent = `Open ${spec.name.split(' ')[0]} Desk →`;
    }
    const officeFx = el('div', { className: 'brh-band-fx brh-fx-office', 'aria-hidden': 'true' },
      el('div', { className: 'brh-office-arc' }),
      el('span', { className: 'brh-bracket brk-l' }),
      el('span', { className: 'brh-bracket brk-r' }));
    const band3 = el('section', { id: 'office-tour', className: 'brh-band brh-scroll-band' },
      officeFx,
      el('div', { className: 'brh-wrap brh-reveal' },
        el('div', { className: 'brh-sec-head is-split' },
          el('div', {},
            el('span', { className: 'brh-eyebrow' }, 'INTERACTIVE WORKFLOW TOUR'),
            el('h2', { className: 'brh-h2' }, 'Explore all six stations.'),
            el('p', { className: 'brh-lead' }, 'Orbit the office floor, select any station directly, or start the guided tour to see how every stage connects.')),
          el('div', { className: 'btn-group' },
            playTourBtn,
            el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => { stopAutoTour(); tourStep = 0; deskBtns.forEach((b) => b.classList.remove('is-on')); capTxt.textContent = 'Overview · 6 Desks Connected'; capDot.style.background = 'var(--h-accent)'; studio3D?.focusOrder?.(-1, false); } }, '↺ Overview'))),
        el('div', { className: 'brh-3d-shell' },
          el('div', { className: 'brh-3d-viewport' }, c3d, caption3d, el('div', { className: 'brh-3d-hint' }, 'DRAG TO ORBIT · CLICK DESKS TO FLY')),
          el('div', { className: 'brh-3d-panel' }, ...deskBtns, launchBtn))));

    // BAND 4: Multi-Project Tabbed Multitasking + Saved Accounts (MISSING FEATURE HIGHLIGHTED!)
    const pTabBody = el('div', { className: 'brh-ptab-body' });
    const pTabs = DEMO_TABS.map((t, i) => el('button', {
      type: 'button', className: `brh-ptab ${t.cls} ${i === 0 ? 'is-on' : ''}`,
      onClick: () => paintPTab(i)
    }, t.name));
    function paintPTab(i) {
      const t = DEMO_TABS[i];
      pTabs.forEach((b, idx) => b.classList.toggle('is-on', idx === i));
      pTabBody.replaceChildren(
        el('div', { className: 'row-between' }, el('span', { className: 'stamp stamp-accent' }, t.cat), el('span', { className: 'stamp stamp-conf' }, t.score)),
        el('div', { className: 'brh-quote-box', style: { fontSize: '15px' } }, t.quote),
        el('div', { className: 'mono-copy' }, t.meta));
    }
    paintPTab(0);

    const tabsFx = el('div', { className: 'brh-band-fx brh-fx-tabs', 'aria-hidden': 'true' },
      el('div', { className: 'brh-folder-deck' }, el('span', { className: 'fd-1' }), el('span', { className: 'fd-2' }), el('span', { className: 'fd-3' })));
    const band4 = el('section', { id: 'multitask', className: 'brh-band-alt brh-scroll-band' },
      tabsFx,
      el('div', { className: 'brh-wrap brh-reveal' },
        el('div', { className: 'brh-sec-head' },
          el('span', { className: 'brh-eyebrow', style: { alignSelf: 'flex-start' } }, 'PARALLEL WORKSPACES & PROFILES'),
          el('h2', { className: 'brh-h2' }, 'One tab per client. Synced to your account.'),
          el('p', { className: 'brh-lead' }, 'Run multiple client scopes side by side in color-coded tabs — every edit, quote link, and role setting saves cleanly inside your account.')),
        el('div', { className: 'brh-mt-grid' },
          el('div', { className: 'brh-tabs-demo' },
            el('div', { className: 'brh-tabs-bar', role: 'tablist', 'aria-label': 'Sample project tabs' }, ...pTabs, el('a', { className: 'brh-ptab', href: officeHref() }, '+ New Tab')),
            pTabBody),
          el('div', { className: 'brh-acct-card' },
            el('span', { className: 'mono-label accent-text' }, 'ACCOUNTS & WORKSPACE TOOLS'),
            el('div', { className: 'brh-mini-row' }, el('strong', {}, '🔗 Shareable Q&A Link'), el('span', { className: 'stamp stamp-conf' }, 'ZERO LOGIN')),
            el('div', { className: 'brh-mini-row' }, el('strong', {}, '👤 Agency vs. Client Role'), el('span', { className: 'stamp stamp-ink' }, 'SAVED')),
            el('div', { className: 'brh-mini-row' }, el('strong', {}, '☁ Save & Restore Projects'), el('span', { className: 'stamp stamp-ink' }, 'CLOUD SYNCED')),
            el('div', { className: 'brh-mini-row' }, el('strong', {}, '🧪 20 Ready Scenarios'), el('span', { className: 'stamp stamp-unc' }, 'ODIA / HI / EN')),
            el('div', { className: 'btn-group' },
              el('a', { className: 'btn btn-sm btn-emerald', href: officeHref('?demo_auth=builder') }, '⚡ Demo Builder'),
              el('a', { className: 'btn btn-sm btn-sky', href: officeHref('?demo_auth=client') }, '⚡ Demo Client'))))));

    // BAND 5: Live Guardrail Arena
    let hCaught = false;
    const hOut = el('div', { className: 'brh-arena-out' },
      el('div', {}, el('span', { className: 'stamp stamp-conf' }, '✓ 100% GROUNDED'), ' Source: “5-page website with login”'),
      el('span', { className: 'muted-copy', style: { fontSize: '12px' } }, 'Inject a fake AI claim to see code-level verification catch it.'));
    const hBtn = el('button', {
      type: 'button', className: 'btn btn-sm btn-accent',
      onClick: () => {
        hCaught = !hCaught;
        hBtn.textContent = hCaught ? '↺ Reset Test' : '⚡ Inject Fake AI Claim';
        hOut.className = `brh-arena-out ${hCaught ? 'is-caught' : ''}`;
        if (hCaught) hOut.replaceChildren(
          el('div', { className: 'btn-group' }, el('span', { className: 'stamp stamp-miss' }, '✕ INTERCEPTED'), el('span', { className: 'stamp stamp-conf' }, '✓ 100% GROUNDED')),
          el('div', {}, el('span', { className: 'brh-strike' }, '“Blockchain NFT minting on Solana”')),
          el('span', { className: 'mono-copy' }, '0% match in client text → demoted to MISSING.'));
        else hOut.replaceChildren(
          el('div', {}, el('span', { className: 'stamp stamp-conf' }, '✓ 100% GROUNDED'), ' Source: “5-page website with login”'),
          el('span', { className: 'muted-copy', style: { fontSize: '12px' } }, 'Inject a fake AI claim to see code-level verification catch it.'));
      }
    }, '⚡ Inject Fake AI Claim');

    const cOut = el('div', { className: 'brh-arena-out' },
      el('div', { className: 'mono-label' }, 'Locked Baseline: 5-page site + Login'),
      el('span', { className: 'muted-copy', style: { fontSize: '12px' } }, 'Tap a later “quick favor” request to trigger scope protection.'));
    const testFavor = (f, eff) => {
      cOut.className = 'brh-arena-out is-caught';
      cOut.replaceChildren(
        el('span', { className: 'stamp stamp-miss', style: { alignSelf: 'flex-start' } }, `⚠ OUT OF SCOPE · ${eff}`),
        el('div', {}, `Extra ask: “${f}”`),
        el('span', { className: 'mono-copy' }, `Draft: “Happy to add ${f}! Prefer A) Quick change order (${eff}) or B) Phase 2?”`));
    };
    const guardFx = el('div', { className: 'brh-band-fx brh-fx-guard', 'aria-hidden': 'true' },
      el('div', { className: 'brh-guard-ring' }),
      el('div', { className: 'brh-guard-diamond' }),
      el('div', { className: 'brh-guard-scan' }));
    const band5 = el('section', { id: 'arena', className: 'brh-band brh-scroll-band' },
      guardFx,
      el('div', { className: 'brh-wrap brh-reveal' },
        el('div', { className: 'brh-sec-head' },
          el('span', { className: 'brh-eyebrow', style: { alignSelf: 'flex-start' } }, 'LIVE VERIFICATION LAB'),
          el('h2', { className: 'brh-h2' }, 'Break it yourself — watch the checks hold.')),
        el('div', { className: 'brh-arena-grid' },
          el('div', { className: 'brh-arena-card is-guard' },
            el('strong', { style: { fontSize: '17px' } }, 'Grounded Claim Check'),
            hOut,
            el('div', { className: 'btn-group' }, hBtn, el('a', { className: 'btn btn-sm btn-subtle', href: officeHref('?desk=1') }, 'Open Verifier →'))),
          el('div', { className: 'brh-arena-card is-creep' },
            el('strong', { style: { fontSize: '17px' } }, 'Post-Sign-Off Scope Check'),
            el('div', { className: 'btn-group' },
              el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => testFavor('Dark mode', '0.5–1d') }, '+ Dark mode'),
              el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => testFavor('SMS alerts', '2–3d') }, '+ SMS alerts'),
              el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => testFavor('Razorpay', '4–7d') }, '+ Payments')),
            cOut)),
        el('div', { className: 'brh-arena-card is-creep', style: { marginTop: '18px' } },
          el('div', { className: 'row-between' },
            el('div', { className: 'stack', style: { gap: '5px' } },
              el('span', { className: 'stamp stamp-conf', style: { alignSelf: 'flex-start' } }, 'SHAREABLE Q&A LINK · NO LOGIN NEEDED'),
              el('strong', { style: { fontSize: '18px' } }, 'Send one link — let anyone answer your open questions inline.'),
              el('span', { className: 'muted-copy', style: { fontSize: '13.5px', maxWidth: '720px' } }, 'Generate a shareable link for your draft brief and send it to a client, founder, or teammate on WhatsApp, Slack, or Email. They review the scope, pick answers right on the page, and lock the final version from any device — zero signup required.')),
            el('a', { className: 'brh-key-btn is-sm', href: officeHref('?desk=3') }, 'Try Share Link →')))));

    // BAND 6: Full-Bleed Accent 4-Reader Simulator
    const rQuote = el('div', { style: { fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: '800' } });
    const rBars = el('div', { className: 'stack', style: { gap: '9px' } });
    const rSynth = el('div', { className: 'mono-copy', style: { color: '#334155', paddingTop: '8px', borderTop: '1px solid #CBD5E1' } });
    const paintR = (w) => {
      const d = READERS_DATA[w]; rQuote.textContent = d.quote;
      rBars.replaceChildren(...d.bars.map(([l, c, p]) => el('div', { className: 'brh-vote-row' },
        el('div', { className: 'row-between', style: { fontSize: '12.5px', fontWeight: '700' } }, el('span', {}, l), el('span', {}, `${c} of 4`)),
        el('div', { className: 'brh-vote-track' }, el('div', { className: 'brh-vote-fill', style: { width: `${p}%` } })))));
      rSynth.textContent = `Question: “${d.q}”`;
    };
    paintR('premium');
    const wBtns = Object.keys(READERS_DATA).map((w, i) => el('button', {
      type: 'button', className: `brh-word-btn ${i === 0 ? 'is-on' : ''}`,
      onClick: (ev) => { wBtns.forEach((b) => b.classList.remove('is-on')); ev.currentTarget.classList.add('is-on'); paintR(w); }
    }, `“${w}”`));
    const readersFx = el('div', { className: 'brh-band-fx brh-fx-readers', 'aria-hidden': 'true' },
      el('span', { className: 'brh-giant-quote q-l' }, '“'),
      el('span', { className: 'brh-giant-quote q-r' }, '”'),
      el('div', { className: 'brh-ripple-arc' }));
    const band6 = el('section', { className: 'brh-band-accent brh-scroll-band' },
      readersFx,
      el('div', { className: 'brh-wrap brh-readers-split brh-reveal' },
        el('div', { className: 'stack', style: { gap: '12px' } },
          el('h2', { className: 'brh-h2', style: { color: '#FFFFFF' } }, 'Same phrase. Four different builds.'),
          el('p', { style: { fontSize: '16px', lineHeight: '1.6', opacity: '0.94' } }, 'Compare how four separate readers interpret subjective client requests before a single line gets quoted.'),
          el('div', { className: 'btn-group' }, ...wBtns)),
        el('div', { className: 'brh-reader-panel' }, el('span', { className: 'mono-label', style: { color: '#9A220E' } }, 'AMBIGUITY PERSPECTIVE LAB'), rQuote, rBars, rSynth)));

    // BAND 7: Isometric Proof Stack + Scope Maturity Slider (zero real phone/email data!)
    const mBadge = el('span', { className: 'stamp stamp-unc' }, '50% · VERIFYING');
    const mFill = el('div', { className: 'brh-score-fill', style: { width: '58%' } });
    const mScore = el('span', { className: 'mono-label' }, '58%');
    const mL = el('div', { className: 'brh-mini-pane' });
    const mR = el('div', { className: 'brh-mini-pane is-ok' });
    const paintM = (v) => {
      const n = Number(v); const sc = Math.round(22 + n * 0.72);
      mFill.style.width = `${sc}%`; mScore.textContent = `${sc}%`;
      if (n < 34) {
        mBadge.className = 'stamp stamp-miss'; mBadge.textContent = `${n}% · RAW INPUT`;
        mL.replaceChildren(el('strong', {}, 'Unstructured Thread'), el('span', {}, 'need store by Friday! name@example.com / 555-0100'));
        mR.replaceChildren(el('strong', {}, 'Unprotected Estimate'), el('span', {}, 'Open-ended ask invites missed dates and unpaid extras.'));
      } else if (n < 70) {
        mBadge.className = 'stamp stamp-unc'; mBadge.textContent = `${n}% · AUDITING`;
        mL.replaceChildren(el('strong', {}, 'Cleaned & Shielded'), el('span', {}, '[EMAIL_1] & [PHONE_1] masked · Conflict flagged.'));
        mR.replaceChildren(el('strong', {}, 'Unsupported Claim Dropped'), el('span', {}, 'Unbacked “NFT minting” demoted to Missing.'));
      } else {
        mBadge.className = 'stamp stamp-conf'; mBadge.textContent = `${n}% · BASELINED`;
        mL.replaceChildren(el('strong', {}, 'Decisions Confirmed'), el('span', {}, '1A 5-page store · 2B 5 weeks · 3A Client assets.'));
        mR.replaceChildren(el('strong', {}, 'Locked & Signed'), el('span', {}, 'Quote-verified · Handover ready · Creep shield armed.'));
      }
    };
    paintM(50);
    const band7 = el('section', { id: 'honest', className: 'brh-band-grid brh-scroll-band brh-fx-stack' },
      el('div', { className: 'brh-wrap brh-proof-grid brh-reveal' },
        el('div', { className: 'brh-iso-stage', 'aria-label': '4-layer verification stack' },
          el('div', { className: 'brh-iso-stack' },
            el('div', { className: 'brh-iso-layer l1' }, el('span', { className: 'brh-iso-title' }, '1. Client Input'), el('span', { className: 'brh-iso-sub' }, 'Privacy masked locally')),
            el('div', { className: 'brh-iso-layer l2' }, el('span', { className: 'brh-iso-title' }, '2. Structured Draft'), el('span', { className: 'brh-iso-sub' }, 'Backup AI chain')),
            el('div', { className: 'brh-iso-layer l3' }, el('span', { className: 'brh-iso-title', style: { color: 'var(--h-accent)' } }, '3. Quote Audit ✓'), el('span', { className: 'brh-iso-sub' }, 'Verified spans only')),
            el('div', { className: 'brh-iso-layer l4' }, el('span', { className: 'brh-iso-title', style: { color: 'var(--h-conf)' } }, '4. Shared & Locked'), el('span', { className: 'brh-iso-sub' }, 'Client sign-off link')))),
        el('div', { className: 'brh-morph-card' },
          el('span', { className: 'mono-label accent-text' }, 'SCOPE MATURITY SIMULATOR'),
          el('div', { className: 'brh-morph-bar' }, mBadge, el('input', { type: 'range', min: '0', max: '100', value: '50', className: 'brh-slider', 'aria-label': 'Chaos to clarity slider', onInput: (e) => paintM(e.target.value) }), mScore),
          el('div', { className: 'brh-score-meter' }, mFill),
          el('div', { className: 'grid-2' }, mL, mR))));

    // BAND 8: 10-Model AI Resilience Cascade (Dark Control Room)
    let actM = 0;
    const nodeEls = MODEL_CASCADE.map(([nm, mt], i) => el('div', { className: `brh-node ${i === 0 ? 'is-active' : ''}` },
      el('strong', {}, nm), el('span', { className: 'brh-node-meta' }, mt), el('span', { className: 'brh-node-state' }, i === 0 ? '● ACTIVE' : 'STANDBY')));
    const simBtn = el('button', {
      type: 'button', className: 'btn btn-sm btn-amber',
      onClick: () => {
        actM = (actM + 1) % MODEL_CASCADE.length;
        nodeEls.forEach((n, i) => {
          n.classList.remove('is-active', 'is-cool');
          const s = n.querySelector('.brh-node-state');
          if (actM === 0) { if (s) s.textContent = i === 0 ? '● ACTIVE' : 'STANDBY'; }
          else if (i < actM) { n.classList.add('is-cool'); if (s) s.textContent = 'BUSY · SKIPPED'; }
          else if (i === actM) { n.classList.add('is-active'); if (s) s.textContent = '● ACTIVE'; }
          else if (s) s.textContent = 'STANDBY';
        });
        if (actM === 0) nodeEls[0].classList.add('is-active');
        simBtn.textContent = actM === MODEL_CASCADE.length - 1 ? '↺ Reset Chain' : `⚡ Try Next Backup (#${actM + 1})`;
      }
    }, '⚡ Simulate Failover');
    const cascadeFx = el('div', { className: 'brh-band-fx brh-fx-cascade', 'aria-hidden': 'true' },
      el('div', { className: 'brh-radar-ring' }),
      el('div', { className: 'brh-radar-sweep' }));
    const band8 = el('section', { className: 'brh-band-dark brh-scroll-band' },
      cascadeFx,
      el('div', { className: 'brh-wrap brh-reveal' },
        el('div', { className: 'brh-sec-head is-split' },
          el('div', {},
            el('span', { className: 'brh-eyebrow', style: { color: '#34D399', borderColor: '#34D399', background: 'rgba(16,185,129,0.14)' } }, 'ALWAYS-ON BACKUP ENGINE'),
            el('h2', { className: 'brh-h2', style: { color: '#FFFFFF' } }, 'Never stuck waiting on one busy model.'),
            el('p', { style: { color: '#94A3B8', maxWidth: '580px' } }, 'If one AI model is busy or unavailable, BriefReady automatically switches to the next — and keeps working offline with instant local rules.')),
          simBtn),
        el('div', { className: 'brh-cascade-grid' }, ...nodeEls)));

    // BAND 9: Privacy Pipeline + Comparison Table
    const privFx = el('div', { className: 'brh-band-fx brh-fx-priv', 'aria-hidden': 'true' },
      el('div', { className: 'brh-cipher-bands' }));
    const band9 = el('section', { id: 'privacy', className: 'brh-band-alt brh-scroll-band' },
      privFx,
      el('div', { className: 'brh-wrap brh-reveal' },
        el('div', { className: 'brh-sec-head' },
          el('span', { className: 'brh-eyebrow', style: { alignSelf: 'flex-start' } }, 'PRIVACY & RELIABILITY'),
          el('h2', { className: 'brh-h2' }, 'Built for real client work — not chat summaries.')),
        el('div', { className: 'brh-priv-flow' },
          el('div', { className: 'brh-priv-card' }, el('span', { className: 'mono-label' }, 'LOCAL BROWSER'), el('strong', {}, 'sample@example.upi · 555-0100'), el('span', { className: 'muted-copy', style: { fontSize: '12.5px' } }, 'Example contact & payment tokens stay on your device.')),
          el('div', { className: 'brh-priv-arrow', 'aria-hidden': 'true' }, '→'),
          el('div', { className: 'brh-priv-card is-dark' }, el('span', { className: 'mono-label', style: { color: '#38BDF8' } }, 'SENT FOR ANALYSIS'), el('strong', {}, '[UPI_1] · [PHONE_1]'), el('span', { style: { fontSize: '12.5px', color: '#CBD5E1' } }, 'Masked placeholders only across AI & MT APIs.')),
          el('div', { className: 'brh-priv-arrow', 'aria-hidden': 'true' }, '→'),
          el('div', { className: 'brh-priv-card' }, el('span', { className: 'mono-label conf-text' }, 'RESTORED LOCALLY'), el('strong', {}, 'Verified project brief'), el('span', { className: 'muted-copy', style: { fontSize: '12.5px' } }, 'Citations stay aligned inside your browser.'))),
        el('div', { className: 'brh-compare' },
          el('div', { className: 'brh-cmp-row is-head' }, el('span', {}, 'Dimension'), el('span', {}, 'Generic AI Chat'), el('span', {}, 'BriefReady Workspace')),
          ...COMPARE_ROWS.map(([d, b, g]) => el('div', { className: 'brh-cmp-row' }, el('strong', {}, d), el('span', { className: 'brh-cmp-bad' }, `✕ ${b}`), el('span', { className: 'brh-cmp-good' }, `✓ ${g}`))))));

    // BAND 10: ALL 36 Features Organized into 6 Balanced Pillar Cards
    const dirFx = el('div', { className: 'brh-band-fx brh-fx-dir', 'aria-hidden': 'true' },
      el('span', { className: 'brh-watermark' }, '06 · 36'));
    const band10 = el('section', { id: 'all-features', className: 'brh-band brh-scroll-band' },
      dirFx,
      el('div', { className: 'brh-wrap brh-reveal' },
        el('div', { className: 'brh-sec-head' },
          el('span', { className: 'brh-eyebrow', style: { alignSelf: 'flex-start' } }, 'FULL CAPABILITY MAP'),
          el('h2', { className: 'brh-h2' }, 'Thirty-six capabilities, six focused groups.'),
          el('p', { className: 'brh-lead' }, 'Scan the full platform at a glance and jump straight into any station with a single click.')),
        el('div', { className: 'brh-pillars-grid' },
          ...PILLARS.map((pl) => el('article', { className: 'brh-pillar-card' },
            el('div', { className: 'row-between' }, el('strong', { style: { fontSize: '16.5px' } }, `${pl.ico} ${pl.title}`), el('span', { className: 'stamp stamp-ink' }, `${pl.items.length}`)),
            el('ul', { className: 'brh-pillar-list' }, ...pl.items.map(([t, d]) => el('li', { className: 'brh-pillar-item' }, el('span', { style: { color: 'var(--h-accent)', fontWeight: '900' } }, '▸'), el('div', {}, el('strong', {}, t), el('span', {}, d))))),
            el('div', { className: 'brh-pillar-foot' }, el('a', { className: 'btn btn-sm btn-accent', href: officeHref(`?desk=${pl.desk}`) }, `Try ${pl.title.split(' ')[0]} →`)))))));

    // BAND 11: 18 Languages + FAQ + Integrated Meridian Arcs
    const langFx = el('div', { className: 'brh-band-fx brh-fx-lang', 'aria-hidden': 'true' },
      el('div', { className: 'brh-meridian m-1' }),
      el('div', { className: 'brh-meridian m-2' }));
    const band11 = el('section', { id: 'faq', className: 'brh-band-grid brh-scroll-band' },
      langFx,
      el('div', { className: 'brh-wrap stack brh-reveal', style: { gap: '46px' } },
        el('div', {},
          el('span', { className: 'brh-eyebrow' }, '18 LANGUAGES · INSTANT TRANSLATION'),
          el('h2', { className: 'brh-h2', style: { marginBottom: '14px' } }, 'Preview this entire page in 18 languages.'),
          el('div', { className: 'brh-lang-grid' },
            ...LANGUAGES.map(([c, nat, sub]) => el('button', {
              type: 'button', className: `brh-lang-card ${activeLang === c ? 'is-current' : ''}`, 'data-lang': c,
              onClick: () => translateHome(c)
            }, el('strong', { style: { fontSize: '14.5px' } }, nat), el('span', { className: 'mono-copy', style: { fontSize: '10.5px' } }, sub))))),
        el('div', { className: 'brh-faq-split' },
          el('div', { className: 'stack', style: { gap: '8px' } },
            el('span', { className: 'brh-eyebrow', style: { alignSelf: 'flex-start' } }, 'FAQ'),
            el('h2', { className: 'brh-h2' }, 'Straight answers.')),
          el('div', { className: 'brh-faq-list' }, ...FAQ_DATA.map(([q, a]) => {
            const sumEl = el('summary', { 'aria-expanded': 'false' }, q);
            const detEl = el('details', { className: 'brh-faq-item' }, sumEl, el('div', { className: 'brh-faq-body' }, a));
            detEl.addEventListener('toggle', () => sumEl.setAttribute('aria-expanded', String(detEl.open)));
            return detEl;
          })))));

    // BAND 12: Finale + Footer
    const finalFx = el('div', { className: 'brh-band-fx brh-fx-final', 'aria-hidden': 'true' },
      el('div', { className: 'brh-final-floor' }),
      el('div', { className: 'brh-final-spot' }));
    const band12 = el('section', { className: 'brh-final brh-scroll-band' },
      finalFx,
      el('span', { className: 'brh-eyebrow', style: { color: '#FF8A65', borderColor: '#FF8A65', background: 'rgba(255,85,51,0.14)', position: 'relative', zIndex: 2 } }, 'START SCOPING'),
      el('h2', { className: 'brh-h2', style: { color: '#FFFFFF', maxWidth: '720px', position: 'relative', zIndex: 2 } }, 'Send clearer questions. Ship what you quoted.'),
      el('p', { style: { maxWidth: '580px', color: '#CBD5E1', fontSize: '15.5px', lineHeight: '1.6', position: 'relative', zIndex: 2 } }, 'Guest mode opens directly. Optional Demo Builder (builder@briefready.demo / Demo@1234) & Demo Client (client@briefready.demo / Demo@1234).'),
      el('div', { className: 'btn-group justify-center', style: { position: 'relative', zIndex: 2 } },
        el('a', { className: 'brh-key-btn is-white', href: officeHref() }, 'Launch Office →'),
        el('a', { className: 'btn btn-emerald', href: officeHref('?demo_auth=builder') }, '⚡ Demo Builder'),
        el('a', { className: 'btn btn-sky', href: officeHref('?demo_auth=client') }, '⚡ Demo Client')));

    const footer = el('footer', { className: 'brh-footer' },
      el('div', { className: 'brh-footer-inner' },
        el('a', { className: 'brh-footer-brand', href: HOME_URL, 'aria-label': 'BriefReady Home' }, makeBrandLogo('brh-footer-logo')),
        el('span', {}, '© 2026 BriefReady · AI-assisted requirement workspace · Human verification required'),
        el('div', { className: 'brh-footer-links' },
          el('button', { type: 'button', className: 'brh-footer-btn', onClick: () => scrollToSection('office-tour') }, 'Stations'),
          el('button', { type: 'button', className: 'brh-footer-btn', onClick: () => scrollToSection('multitask') }, 'Workspaces'),
          el('button', { type: 'button', className: 'brh-footer-btn', onClick: () => scrollToSection('all-features') }, 'Features'),
          el('button', { type: 'button', className: 'brh-footer-btn', onClick: () => scrollToSection('privacy') }, 'Privacy'),
          el('a', { href: officeHref() }, 'Launch Office →'))));

    root.replaceChildren(rail, navShell, heroBand, band2, band3, band4, band5, band6, band7, band8, band9, band10, band11, band12, footer);

    // If someone arrived via a legacy #section hash, scroll cleanly & strip the hash from the URL bar
    try {
      const h = window.location.hash;
      if (h && h.length > 1 && !h.startsWith('#brief=')) {
        const target = document.getElementById(decodeURIComponent(h.slice(1)));
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        if (target) setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
      }
    } catch { /* ignore */ }

    // Mount interactive 6-desk office walkthrough inside Band 3
    studio3D = mountInteractive3D(
      c3d,
      (pickedIdx) => { stopAutoTour(); select3D(pickedIdx); },
      () => { stopAutoTour(); }
    );

    // Unified scroll progress engine driving integrated per-band spatial depth (--sp & --exp)
    const scrollBands = Array.from(root.querySelectorAll('.brh-scroll-band'));
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const onScroll = () => {
      raf = 0;
      const y = window.scrollY || 0;
      const vh = window.innerHeight || 800;
      const maxS = Math.max(1, document.documentElement.scrollHeight - vh);
      const p = Math.max(0, Math.min(1, y / maxS));
      progressFill.style.transform = `scaleX(${p.toFixed(4)})`;
      if (reduced) return;
      for (const band of scrollBands) {
        const rect = band.getBoundingClientRect();
        if (rect.bottom < -vh * 0.6 || rect.top > vh * 1.6) continue;
        const center = rect.top + rect.height * 0.5;
        const norm = Math.max(-1.2, Math.min(1.2, (center - vh * 0.5) / vh));
        const exp = Math.max(0, Math.min(1, 1 - Math.abs(norm) * 0.95));
        band.style.setProperty('--sp', norm.toFixed(4));
        band.style.setProperty('--exp', exp.toFixed(4));
      }
    };
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(onScroll); }, { passive: true });
    window.addEventListener('resize', () => { if (!raf) raf = requestAnimationFrame(onScroll); }, { passive: true });
    onScroll();

    if (typeof IntersectionObserver !== 'undefined') {
      const obs = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) en.target.classList.add('is-in'); }), { threshold: 0.1 });
      root.querySelectorAll('.brh-reveal').forEach((n) => obs.observe(n));
    } else {
      root.querySelectorAll('.brh-reveal').forEach((n) => n.classList.add('is-in'));
    }

    if (activeLang !== 'en') setTimeout(() => translateHome(activeLang), 120);
  }

  window.addEventListener('DOMContentLoaded', boot);
})();
