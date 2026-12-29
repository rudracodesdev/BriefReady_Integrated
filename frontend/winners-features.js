/* BriefReady Winner Synthesis Suite — Oasis (1st) + SoloByte (2nd) + Extended Languages + Live Call
 * Strict DOM construction (zero innerHTML), strict CSP compliant, 100% free & offline-capable.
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
  // 1. Extended 18-Language UI Pack (Odia ଓଡ଼ିଆ + 13 Indian + 4 Global!)
  // -------------------------------------------------------------------------
  const UI_I18N = {
    en: { iso: 'en', bcp: 'en-IN', langName: 'English', docks: ['INTAKE', 'EVIDENCE AUDIT', 'RISKS & GRAPH', 'PROJECT BRIEF', 'MCQS & SHIELD', 'LIVE CALL'], analyze: 'Analyze Now →', clear: 'Clear', tour: '▶ Optional Tour', examples: '🧪 Examples', heroDesc: 'Turn messy client emails & chats into clear, evidence-backed project briefs—spot missing decisions before you quote or build.' },
    or: { iso: 'or', bcp: 'or-IN', langName: 'Odia', docks: ['ଇନପୁଟ୍', 'ଯାଞ୍ଚ (AUDIT)', 'ବିପଦ ଓ ଗ୍ରାଫ୍', 'ବ୍ରିଫ୍', 'MCQS ଓ ସୁରକ୍ଷା', 'ଲାଇଭ୍ କଲ୍'], analyze: 'ଏବେ ବିଶ୍ଳେଷଣ →', clear: 'ସଫା କରନ୍ତୁ', tour: '▶ ଟୁର୍', examples: '🧪 ଉଦାହରଣ', heroDesc: 'କ୍ଲାଏଣ୍ଟଙ୍କ ଅସ୍ପଷ୍ଟ ଇମେଲ୍ ଓ ହ୍ଵାଟସଆପ୍ ଚାଟ୍‌କୁ ସ୍ପଷ୍ଟ, ପ୍ରମାଣ-ଆଧାରିତ ପ୍ରୋଜେକ୍ଟ ବ୍ରିଫ୍‌ରେ ପରିଣତ କରନ୍ତୁ — କୋଟ୍ ଦେବା ପୂର୍ବରୁ ସବୁ କମି ଧରନ୍ତୁ।' },
    odlish: { iso: 'or', bcp: 'en-IN', langName: 'Odlish', docks: ['INTAKE', 'CHECK QUOTES', 'RISK & GRAPH', 'BRIEF', 'MCQS & SHIELD', 'LIVE CALL'], analyze: 'Analyze Karo →', clear: 'Clear', tour: '▶ Tour', examples: '🧪 Examples', heroDesc: 'Client ra WhatsApp o email chat ku clear, verified project brief banantu — bina guess re quote o build karantu.' },
    hi: { iso: 'hi', bcp: 'hi-IN', langName: 'Hindi', docks: ['इनपुट', 'जाँच (AUDIT)', 'जोखिम व ग्राफ़', 'ब्रीफ़', 'MCQS व सुरक्षा', 'लाइव कॉल'], analyze: 'अभी जाँचें →', clear: 'साफ़ करें', tour: '▶ टूर', examples: '🧪 उदाहरण', heroDesc: 'क्लाइंट के अस्पष्ट ईमेल और व्हाट्सऐप चैट को साफ़, सबूत-आधारित प्रोजेक्ट ब्रीफ़ में बदलें — कोट करने से पहले हर कमी पकड़ें।' },
    hinglish: { iso: 'hi', bcp: 'en-IN', langName: 'Hinglish', docks: ['INTAKE', 'CHECK QUOTES', 'RISK & GRAPH', 'BRIEF', 'MCQS & SHIELD', 'LIVE CALL'], analyze: 'Analyze Karo →', clear: 'Clear', tour: '▶ Tour', examples: '🧪 Examples', heroDesc: 'Messy WhatsApp aur client emails ko crystal-clear project brief banao — bina guess kiye quote aur build karo.' },
    bn: { iso: 'bn', bcp: 'bn-IN', langName: 'Bengali', docks: ['ইনপুট', 'যাচাই (AUDIT)', 'ঝুঁকি ও গ্রাফ', 'ব্রিফ', 'MCQS ও সুরক্ষা', 'লাইভ কল'], analyze: 'বিশ্লেষণ করুন →', clear: 'মুছুন', tour: '▶ ট্যুর', examples: '🧪 উদাহরণ', heroDesc: 'ক্লায়েন্টের অস্পষ্ট ইমেইল ও চ্যাটকে প্রমাণ-ভিত্তিক প্রজেক্ট ব্রিফে রূপান্তর করুন — কোট করার আগেই সব ফাঁক ধরুন।' },
    as: { iso: 'as', bcp: 'as-IN', langName: 'Assamese', docks: ['ইনপুট', 'পৰীক্ষা', 'বিপদ ও গ্ৰাফ', 'ব্ৰিফ', 'MCQS ও সুৰক্ষা', 'লাইভ কল'], analyze: 'বিশ্লেষণ কৰক →', clear: 'মচক', tour: '▶ ট্যুৰ', examples: '🧪 উদাহৰণ', heroDesc: 'ক্লায়েণ্টৰ অস্পষ্ট বাৰ্তাক স্পষ্ট, প্ৰমাণ-আধাৰিত প্ৰজেক্ট ব্ৰিফলৈ ৰূপান্তৰ কৰক।' },
    te: { iso: 'te', bcp: 'te-IN', langName: 'Telugu', docks: ['ఇన్‌పుట్', 'తనిఖీ', 'రిస్క్ & గ్రాఫ్', 'బ్రీఫ్', 'MCQS & రక్షణ', 'లైవ్ కాల్'], analyze: 'విశ్లేషించండి →', clear: 'క్లియర్', tour: '▶ టూర్', examples: '🧪 ఉదాహరణలు', heroDesc: 'క్లయింట్ మెసేజ్‌లను స్పష్టమైన, ఆధారాలతో కూడిన ప్రాజెక్ట్ బ్రీఫ్‌లుగా మార్చండి — కోట్ ఇవ్వకముందే లోపాలను గుర్తించండి.' },
    ta: { iso: 'ta', bcp: 'ta-IN', langName: 'Tamil', docks: ['உள்ளீடு', 'ஆய்வு', 'ஆபத்து & வரைபடம்', 'சுருக்கம்', 'MCQS & பாதுகாப்பு', 'நேரடி அழைப்பு'], analyze: 'ஆய்வு செய் →', clear: 'அழி', tour: '▶ சுற்றுலா', examples: '🧪 உதாரணம்', heroDesc: 'தெளிவற்ற வாடிக்கையாளர் செய்திகளை ஆதாரப்பூர்வமான திட்ட சுருக்கங்களாக மாற்றுங்கள்.' },
    mr: { iso: 'mr', bcp: 'mr-IN', langName: 'Marathi', docks: ['इनपुट', 'तपासणी', 'जोखीम व ग्राफ', 'ब्रीफ', 'MCQS व सुरक्षा', 'लाईव्ह कॉल'], analyze: 'तपासा →', clear: 'साफ करा', tour: '▶ टूर', examples: '🧪 उदाहरणे', heroDesc: 'क्लायंटचे अस्पष्ट ईमेल आणि चॅट्स पुराव्यावर आधारित प्रोजेक्ट ब्रीफमध्ये बदला.' },
    gu: { iso: 'gu', bcp: 'gu-IN', langName: 'Gujarati', docks: ['ઇનપુટ', 'તપાસ', 'જોખમ & ગ્રાફ', 'બ્રીફ', 'MCQS & સુરક્ષા', 'લાઇવ કોલ'], analyze: 'વિશ્લેષણ →', clear: 'સાફ કરો', tour: '▶ ટૂર', examples: '🧪 ઉદાહરણ', heroDesc: 'ક્લાયન્ટના અસ્પષ્ટ સંદેશાઓને સ્પષ્ટ, પુરાવા-આધારિત પ્રોજેક્ટ બ્રીફમાં ફેરવો.' },
    kn: { iso: 'kn', bcp: 'kn-IN', langName: 'Kannada', docks: ['ಇನ್‌ಪುಟ್', 'ಪರಿಶೀಲನೆ', 'ಅಪಾಯ & ಗ್ರಾಫ್', 'ಬ್ರೀಫ್', 'MCQS & ರಕ್ಷಣೆ', 'ಲೈವ್ ಕಾಲ್'], analyze: 'ವಿಶ್ಲೇಷಿಸಿ →', clear: 'ತೆರವುಗೊಳಿಸಿ', tour: '▶ ಟೂರ್', examples: '🧪 ಉದಾಹರಣೆ', heroDesc: 'ಕ್ಲೈಂಟ್ ಸಂದೇಶಗಳನ್ನು ಸ್ಪಷ್ಟ, ಆಧಾರಿತ ಪ್ರಾಜೆಕ್ಟ್ ಬ್ರೀಫ್‌ಗಳಾಗಿ ಪರಿವರ್ತಿಸಿ.' },
    ml: { iso: 'ml', bcp: 'ml-IN', langName: 'Malayalam', docks: ['ഇൻപുട്ട്', 'പരിശോധന', 'അപകടം & ഗ്രാഫ്', 'ബ്രീഫ്', 'MCQS & സുരക്ഷ', 'ലൈവ് കോൾ'], analyze: 'വിശകലനം →', clear: 'മായ്ക്കുക', tour: '▶ ടൂർ', examples: '🧪 ഉദാഹരണം', heroDesc: 'ക്ലയന്റ് സന്ദേശങ്ങളെ തെളിവാധിഷ്ഠിത പ്രോജക്റ്റ് ബ്രീഫുകളാക്കി മാറ്റൂ.' },
    pa: { iso: 'pa', bcp: 'pa-IN', langName: 'Punjabi', docks: ['ਇਨਪੁੱਟ', 'ਜਾਂਚ', 'ਜੋਖ਼ਮ & ਗ੍ਰਾਫ਼', 'ਬ੍ਰੀਫ਼', 'MCQS & ਸੁਰੱਖਿਆ', 'ਲਾਈਵ ਕਾਲ'], analyze: 'ਜਾਂਚ ਕਰੋ →', clear: 'ਸਾਫ਼ ਕਰੋ', tour: '▶ ਟੂਰ', examples: '🧪 ਉਦਾਹਰਣ', heroDesc: 'ਕਲਾਇੰਟ ਦੇ ਅਸਪਸ਼ਟ ਸੁਨੇਹਿਆਂ ਨੂੰ ਸਾਫ਼, ਸਬੂਤ-ਆਧਾਰਿਤ ਪ੍ਰੋਜੈਕਟ ਬ੍ਰੀਫ਼ ਵਿੱਚ ਬਦਲੋ।' },
    ur: { iso: 'ur', bcp: 'ur-IN', langName: 'Urdu', rtl: true, docks: ['ان پٹ', 'جانچ', 'خطرات و گراف', 'بریف', 'MCQS و تحفظ', 'لائیو کال'], analyze: 'تجزیہ کریں ←', clear: 'صاف کریں', tour: '▶ ٹور', examples: '🧪 مثالیں', heroDesc: 'کلائنٹ کے غیر واضح پیغامات کو واضح اور مصدقہ پروجیکٹ بریف میں تبدیل کریں۔' },
    es: { iso: 'es', bcp: 'es-ES', langName: 'Spanish', docks: ['ENTRADA', 'AUDITORÍA', 'RIESGOS Y GRAFO', 'BRIEF', 'MCQS Y ESCUDO', 'LLAMADA'], analyze: 'Analizar →', clear: 'Limpiar', tour: '▶ Guía', examples: '🧪 Ejemplos', heroDesc: 'Convierte correos y chats confusos en briefs claros con citas verificadas antes de cotizar o construir.' },
    fr: { iso: 'fr', bcp: 'fr-FR', langName: 'French', docks: ['ENTRÉE', 'AUDIT', 'RISQUES', 'BRIEF', 'MCQS & BOUCLIER', 'APPEL'], analyze: 'Analyser →', clear: 'Effacer', tour: '▶ Visite', examples: '🧪 Exemples', heroDesc: 'Transformez les messages clients flous en briefs structurés et vérifiés avant de chiffrer ou développer.' },
    de: { iso: 'de', bcp: 'de-DE', langName: 'German', docks: ['EINGABE', 'PRÜFUNG', 'RISIKEN', 'BRIEF', 'MCQS & SCHUTZ', 'ANRUF'], analyze: 'Analysieren →', clear: 'Leeren', tour: '▶ Tour', examples: '🧪 Beispiele', heroDesc: 'Verwandle unklare Kundenanfragen in klare, zitierbare Projektbriefings — bevor du anbietest oder baust.' }
  };

  let currentLang = localStorage.getItem('briefready_ui_lang') || 'en';
  let currentRole = 'freelancer';
  let selectedGraphNodeId = 'act_build';
  let callRec = null;
  let callTranscript = '';
  let callConsent = false;
  let selectedCallLang = 'en-IN';
  let lastReplyCheck = null;

  function renderClientSelfCheckReport(proj) {
    const box = $('client-selfcheck-report');
    if (!box) return;
    if (currentRole !== 'client' || !proj || !(proj.items || []).length) {
      box.classList.add('is-hidden');
      box.replaceChildren();
      return;
    }
    const conf = (proj.items || []).filter((i) => i.status === 'confirmed');
    const need = (proj.items || []).filter((i) => i.status !== 'confirmed');
    const pct = Math.round((conf.length / Math.max(1, (proj.items || []).length)) * 100);
    const compiledForTeam = [
      `Project: ${proj.name}`,
      '',
      'Confirmed Details Provided:',
      ...(conf.length ? conf.map((i) => `- ${i.label}: ${i.quote || 'Confirmed'}`) : ['- None yet']),
      '',
      need.length ? 'Still Pending (to clarify with team):' : 'All key details are covered!',
      ...need.map((i) => `- ${i.label}`)
    ].join('\n');

    box.classList.remove('is-hidden');
    box.style.borderColor = need.length ? 'var(--unc)' : 'var(--conf)';
    box.replaceChildren(
      el('div', { className: 'row-between' },
        el('div', {},
          el('div', { className: 'mono-label accent-text' }, '👤 CLIENT SELF-CHECK REPORT (ZERO LOGIN)'),
          el('div', { style: { fontSize: '16px', fontWeight: '800' } },
            need.length
              ? `Your brief is ${pct}% complete — please share ${need.length} more detail(s) with the team`
              : `100% Complete — Your message has everything the team needs!`)),
        el('span', { className: `stamp ${need.length ? 'stamp-unc' : 'stamp-conf'}` }, need.length ? `${need.length} MISSING` : '✓ READY TO SEND')),
      el('div', { className: 'grid-2' },
        el('div', { className: 'card-sub stack' },
          el('div', { className: 'mono-label conf-text' }, `✓ WHAT YOU ALREADY GAVE (${conf.length})`),
          ...(conf.length
            ? conf.map((i) => el('div', { className: 'mono-copy' }, `✓ ${i.label}${i.quote ? `: "${i.quote}"` : ''}`))
            : [el('div', { className: 'mono-copy' }, 'No confirmed items detected yet.')])),
        el('div', { className: 'card-sub stack' },
          el('div', { className: 'mono-label', style: { color: 'var(--miss)' } }, `✕ WHAT THE TEAM STILL NEEDS (${need.length})`),
          ...(need.length
            ? need.map((i) => el('div', { className: 'mono-copy' }, `• ${i.label} — ${i.note || 'Please clarify'}`))
            : [el('div', { className: 'mono-copy' }, 'Nothing missing! Ready to quote.')]))),
      el('div', { className: 'btn-group' },
        need.length ? el('button', {
          type: 'button',
          className: 'btn btn-sm btn-accent',
          onClick: () => studio()?.openDesk5Mcqs?.()
        }, 'Answer Quick Questions (MCQs) →') : null,
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-emerald',
          onClick: () => studio()?.copyText(compiledForTeam, 'COMPLETE MESSAGE FOR TEAM COPIED')
        }, '📋 Copy Complete Summary for Team'))
    );
  }

  function applyLanguage(code) {
    const pack = UI_I18N[code] || UI_I18N.en;
    currentLang = UI_I18N[code] ? code : 'en';
    document.documentElement.dir = pack.rtl ? 'rtl' : 'ltr';
    document.documentElement.lang = pack.iso || 'en';
    try { localStorage.setItem('briefready_ui_lang', currentLang); } catch { /* ignore */ }
    document.querySelectorAll('.dock-btn[data-st]').forEach((btn) => {
      const span = btn.querySelector('span:first-child');
      const stIdx = Number(btn.dataset.st);
      if (span && Number.isInteger(stIdx) && pack.docks[stIdx]) {
        span.textContent = pack.docks[stIdx];
        span.setAttribute('data-no-translate', '1');
      }
    });
    const ab = $('analyze-btn'); if (ab) { ab.textContent = pack.analyze; ab.setAttribute('data-no-translate', '1'); }
    const cb = $('clear-draft-btn'); if (cb) { cb.setAttribute('title', pack.clear); cb.setAttribute('data-tip', pack.clear); cb.setAttribute('aria-label', pack.clear); }
    const tb = $('tour-start-btn'); if (tb) { tb.textContent = pack.tour; tb.setAttribute('data-no-translate', '1'); }
    const jb = $('judge-mode-btn'); if (jb) { jb.textContent = pack.examples; jb.setAttribute('data-no-translate', '1'); }
    const hd = document.querySelector('.hero-desc'); if (hd) { hd.textContent = pack.heroDesc; hd.setAttribute('data-no-translate', '1'); }
    const bl = $('round3-builder-language'); if (bl) bl.value = pack.langName;
    const clSel = $('ui-lang-select'); if (clSel) clSel.value = currentLang;
  }

  // -------------------------------------------------------------------------
  // 2. Optional 20-Scenario Examples Library (zero real PII)
  // -------------------------------------------------------------------------
  const OPTIONAL_EXAMPLES = [
    { id: 'odia_website', label: '🇮🇳 ଓଡ଼ିଆ (Odia): E-Commerce + Ratha Yatra', cat: 'ecommerce', text: 'ନମସ୍କାର! ମୋତେ ଗୋଟିଏ ଭଲ ଅନଲାଇନ୍ ଷ୍ଟୋର୍ ୱେବସାଇଟ୍ ଦରକାର login ଏବଂ Razorpay payment ସହିତ। Ratha Yatra ପୂର୍ବରୁ launch କରିବାକୁ ହେବ! Budget reasonable ରଖିବେ, Email: demo@kalingashop.invalid +1-555-0123.' },
    { id: 'odlish_chat', label: '🇮🇳 Odlish (Odia+EN): Website + Excel Sync', cat: 'webapp', text: 'Bhai mote gote modern 5-page website darkar login au admin dashboard sahita. Excel sync bi chahuchi, budget 25000 tanka. Ratha Yatra purbaru jaldi banei dia!' },
    { id: 'bengali_puja', label: '🇮🇳 বাংলা (Bengali): Store + Durga Puja', cat: 'ecommerce', text: 'আমার একটি অনলাইন শাড়ি স্টোর দরকার cart ও payment gateway সহ। Durga Puja-র আগে live করতে হবে! বাজেট ₹45,000।' },
    { id: 'tamil_pongal', label: '🇮🇳 தமிழ் (Tamil): Booking App + Pongal', cat: 'mobile', text: 'எங்களுக்கு ஒரு booking mobile app வேண்டும், login மற்றும் payment உடன். Pongal-க்கு முன் launch செய்யணும். Budget flexible.' },
    { id: 'diwali_cultfit', label: '🇮🇳 Festival Deadline (Diwali) + "Like Cult.fit"', cat: 'mobile', text: 'Hi, we want an ekdum premium fitness app like Cult.fit with login, class booking, and Razorpay checkout. Make it live before Diwali! Budget is reasonable. We may add AI trainer later.' },
    { id: 'travel_deps', label: '✈️ Travel Enquiry Dependencies (₹40,000)', cat: 'webapp', text: 'Need a travel booking website with Home, Packages, About, Contact, and inquiry form. Budget ₹40,000. We need destination photos and hotel sync. Launch in 2 months. Our team will share package text.' },
    { id: 'hinglish_bakery', label: '🥐 Hinglish Bakery Chat + Fake PII', cat: 'ecommerce', text: 'Bhai mujhe bakery ke liye online store chahiye, cake catalog, cart aur Razorpay payment ke saath. Email sample@sweetcrumb.invalid ya +1-555-0148. Design modern aur clean rakho, launch jaldi!' },
    { id: 'wa_contradict', label: '💬 WhatsApp Contradictions (5 pages vs 1 page)', cat: 'website', text: '[12/10/2026, 2:10 pm] Client: Need a 5-page website, budget 15k.\n[12/10/2026, 2:12 pm] Freelancer: Sure, will include Home, About, Services, Pricing, Contact.\n[12/10/2026, 2:15 pm] Client: Actually just make it 1 page and keep budget 10k, unlimited revisions ok?' },
    { id: 'excluded_scope', label: '🚫 Excluded Website Scope + Phase 2', cat: 'website', text: 'Build a five-page website with login functionality and contact form. Target deadline is 20 June 2027. Defer payments and mobile app to Phase 2. Client will supply all copy and brand assets.' },
    { id: 'make_app', label: '⚡ Ultra-Short Ambiguous ("make app")', cat: 'mobile', text: 'Hey make app for my shop fast, low budget, like Amazon. Should be simple and go viral.' },
    { id: 'ecommerce_full', label: '🛒 E-Commerce Store + Excel Sync', cat: 'ecommerce', text: 'We need a full e-commerce store with catalog, cart, Razorpay checkout, inventory sync with Excel, and admin dashboard. Launch ASAP on a tight budget. Pay after launch.' },
    { id: 'ai_agent', label: '🤖 AI / RAG Automation Pipeline', cat: 'ai_automation', text: 'Build an AI chatbot using RAG to answer support emails and log leads to Google Sheets via n8n. Needs to be scalable, secure, and accurate. Add auto-reply if possible.' },
    { id: 'video_edit', label: '🎬 Video Editing (Reels + YouTube)', cat: 'video_editing', text: 'Need weekly video editing for 4 YouTube videos and 12 Instagram reels from raw footage. Add captions, color grading, and trending music. Unlimited revisions, fast turnaround.' },
    { id: 'uiux_figma', label: '🎨 UI/UX Design System (Figma)', cat: 'ui_ux', text: 'Design a sleek SaaS dashboard in Figma with wireframes, clickable prototype, and dark/light design system. Modern and intuitive. Deadline end of month.' },
    { id: 'healthcare_clinic', label: '🏥 Clinic Booking & Patient Portal', cat: 'webapp', text: 'We run a 3-doctor dental clinic and need an online appointment portal with WhatsApp reminders, doctor availability slots, and patient intake forms. Budget around ₹65,000. Must feel trustworthy and simple. Reach desk@exampleclinic.invalid or +1-555-0162. Launch before next quarter.' },
    { id: 'restaurant_qr', label: '🍽 Restaurant QR Ordering + POS Sync', cat: 'ecommerce', text: '[04/11/2026, 6:12 pm] Owner: Hey need QR code table ordering like Zomato Dine-in for our café.\n[04/11/2026, 6:14 pm] Owner: Connect directly with our kitchen POS and allow splitting bills by seat.\n[04/11/2026, 6:15 pm] Owner: Keep it super simple, menu photos we will send later, maybe launch by next Friday!' },
    { id: 'edtech_lms', label: '🎓 EdTech Cohort LMS & Certificates', cat: 'webapp', text: 'Need a learning platform for our 8-week coding bootcamp: recorded video lessons, weekly quizzes, student forum, auto PDF certificates, and Razorpay EMI payments. Defer mobile app to Phase 2. Budget is ₹1,50,000. No exact date yet — review whenever our founder is free.' },
    { id: 'realestate_funnel', label: '🏠 Real Estate Lead Funnel + CRM Sync', cat: 'website', text: 'Build a high-converting property launch landing site with brochure PDF download, site-visit booking, EMI calculator, and automatic sync to HubSpot + WhatsApp follow-up. Should look premium and bring lots of leads. Budget flexible depending on quality.' },
    { id: 'saas_mvp_pitch', label: '🚀 Startup SaaS MVP (Investor Demo Rush)', cat: 'webapp', text: 'Our pitch day is in 2 weeks! Build a multi-tenant HR SaaS MVP with org signup, role-based access, leave tracker, Slack notifications, and Stripe subscriptions. Keep cost super low ($1,200) and we can add payroll right after if investors love it.' },
    { id: 'wp_nextjs_migration', label: '🔁 WordPress → Next.js Migration + SEO', cat: 'website', text: 'Please migrate our existing WordPress marketing site and blog to Next.js without losing Google rankings. Preserve all URLs, add CMS for our writers, and make it blazing fast (95+ Lighthouse). Hosting is currently unknown. Target launch 30 August 2027. Client owns brand copy and imagery.' }
  ];

  // -------------------------------------------------------------------------
  // 3. Local Engines (Festival Dates, 4-Reader Simulator, Like-X, Reply Check, Sitemap, Graph)
  // -------------------------------------------------------------------------
  function resolveDatesLocal(text) {
    const low = String(text || '').toLowerCase();
    const out = [];
    const fests = [
      ['diwali', '2027-10-29', 'Diwali 2027 (approx.)'],
      ['ratha yatra', '2027-07-05', 'Ratha Yatra 2027 (Odisha, approx.)'],
      ['rath yatra', '2027-07-05', 'Ratha Yatra 2027 (Odisha, approx.)'],
      ['raja', '2027-06-15', 'Raja Parba 2027 (Odisha, approx.)'],
      ['durga puja', '2027-10-06', 'Durga Puja 2027 (approx.)'],
      ['pongal', '2027-01-15', 'Pongal 2027 (approx.)'],
      ['onam', '2027-09-12', 'Onam 2027 (approx.)'],
      ['holi', '2027-03-22', 'Holi 2027 (approx.)'],
      ['christmas', '2027-12-25', 'Christmas 2027'],
      ['new year', '2028-01-01', 'New Year 2028'],
      ['eid', '2027-03-10', 'Eid 2027 (approx.)'],
      ['navratri', '2027-10-01', 'Navratri 2027 (approx.)'],
      ['black friday', '2027-11-26', 'Black Friday 2027']
    ];
    for (const [k, iso, note] of fests) {
      if (low.includes(k)) out.push({ phrase: k[0].toUpperCase() + k.slice(1), iso, note });
    }
    const mr = low.match(/\bin\s+(\d{1,2})\s+(day|days|week|weeks|month|months)\b/);
    if (mr) {
      const n = Number(mr[1]);
      const d = new Date();
      const mult = mr[2].startsWith('day') ? 1 : (mr[2].startsWith('week') ? 7 : 30);
      d.setDate(d.getDate() + n * mult);
      out.push({ phrase: mr[0], iso: d.toISOString().slice(0, 10), note: 'Relative date computed from today' });
    }
    if (low.includes('by friday') || low.includes('next friday')) {
      const d = new Date();
      let add = (5 - d.getDay() + 7) % 7;
      if (add === 0 || low.includes('next friday')) add += 7;
      d.setDate(d.getDate() + add);
      out.push({ phrase: low.includes('next friday') ? 'Next Friday' : 'By Friday', iso: d.toISOString().slice(0, 10), note: 'Confirm exact calendar date' });
    }
    if (low.includes('end of month') || low.includes('end of the month')) {
      const d = new Date();
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      out.push({ phrase: 'End of month', iso: end.toISOString().slice(0, 10), note: 'Last day of current month' });
    }
    return out;
  }

  function simulateFourReadersLocal(phrase) {
    const low = String(phrase || '').toLowerCase();
    if (/modern|clean|sleek|premium|ekdum|aesthetic/.test(low)) {
      return {
        split: '4-way split (Unclear)',
        readings: [
          ['Optimistic Client', 'Custom-animated, luxury editorial UI with bespoke graphics.'],
          ['Pragmatic Builder', 'Clean responsive layout with brand colors & standard components.'],
          ['Budget Stakeholder', 'Minimal template reusing existing assets — zero custom artwork.'],
          ['Literal Reviewer', 'Subjective term — cannot be objectively pass/fail tested.']
        ]
      };
    }
    if (/simple|basic|easy|quick/.test(low)) {
      return {
        split: '4-way split (High Creep Risk)',
        readings: [
          ['Optimistic Client', 'Easy to *use* — still includes login, dashboard & integrations.'],
          ['Pragmatic Builder', '1–3 static pages with a single inquiry form.'],
          ['Budget Stakeholder', 'Low-hour MVP strictly capped in cost.'],
          ['Literal Reviewer', 'Undefined scope — page count & role limits missing.']
        ]
      };
    }
    return {
      split: '3–1 split (Confirm)',
      readings: [
        ['Optimistic Client', `Full turnkey "${phrase}" including setup & polish.`],
        ['Pragmatic Builder', `Standard baseline "${phrase}" pending exact details.`],
        ['Budget Stakeholder', `Leanest version of "${phrase}" with no paid add-ons.`],
        ['Literal Reviewer', `Acceptance criteria for "${phrase}" are unstated.`]
      ]
    };
  }

  function deconstructLikeX(text) {
    const hits = [];
    const rx = /\b(?:like|similar\s+to|inspired\s+by)\s+([A-Za-z0-9.\-]{2,24})/gi;
    const stop = new Set(['this', 'that', 'it', 'the', 'a', 'an', 'to', 'you', 'we', 'me', 'my', 'our', 'above', 'before', 'later', 'possible', 'more', 'fast', 'good', 'great', 'better', 'best', 'new', 'big', 'small', 'simple', 'clean', 'modern', 'easy', 'nice', 'some', 'any', 'very', 'really', 'also']);
    let m;
    while ((m = rx.exec(String(text || ''))) !== null) {
      const ref = m[1].replace(/[.,;:!?]+$/, '');
      if (stop.has(ref.toLowerCase())) continue;
      hits.push({
        phrase: m[0],
        ref,
        dims: [
          ['Look & Feel', 'Visual vibe, colors & layout only'],
          ['Core Features', 'Specific flows (booking, cart, feed, login)'],
          ['Workflow', 'User steps, roles & navigation'],
          ['Scale & Infra', 'Real-time sync, speed & mobile apps'],
          ['Business Model', 'Subscriptions, payouts or marketplace']
        ]
      });
    }
    return hits;
  }

  function buildSitemap(text, cat) {
    const low = String(text || '').toLowerCase();
    const sets = {
      ecommerce: ['Home', 'Catalog / Shop', 'Product Detail', 'Cart', 'Checkout', 'Orders', 'Refund Policy'],
      webapp: ['Landing / Home', 'Login / Auth', 'Main Workspace', 'Dashboard', 'Settings', 'Admin Panel'],
      mobile: ['Onboarding', 'Login', 'Home Feed', 'Core Action', 'Profile', 'Notifications', 'App Store Listing']
    };
    const pages = sets[cat] || ['Home', 'About', 'Services / Features', 'Pricing', 'Contact', 'Privacy & Terms'];
    const map = { 'Catalog / Shop': ['catalog', 'shop', 'cake', 'menu', 'product'], 'Services / Features': ['service', 'feature'], 'Privacy & Terms': ['privacy', 'terms', 'legal'], 'Login / Auth': ['login', 'auth'], 'Landing / Home': ['home', 'landing'] };
    return pages.map((p) => {
      const kws = map[p] || [p.split(/[\s/]+/)[0].toLowerCase()];
      return { page: p, confirmed: kws.some((k) => low.includes(k)) };
    });
  }

  function buildDependencyGraph(proj) {
    const items = proj?.items || [];
    const hasConf = (cat) => items.some((i) => i.cat === cat && i.status === 'confirmed');
    const nodes = [
      { id: 'dec_scope', label: 'Confirmed Deliverables', status: hasConf('DELIVERABLE') ? 'ready' : 'blocked', type: 'Decision', prev: [], next: ['act_design', 'act_build'], why: 'Defines what gets built in Phase 1.' },
      { id: 'dec_assets', label: 'Content & Brand Assets', status: hasConf('CONTENT_OWNER') ? 'ready' : 'blocked', type: 'Decision', prev: [], next: ['act_design'], why: 'Copy & images must arrive before final UI polish.' },
      { id: 'dec_date', label: 'Target Launch Date', status: hasConf('DEADLINE') ? 'ready' : 'blocked', type: 'Decision', prev: [], next: ['act_qa'], why: 'Exact calendar date anchors sprint schedule.' },
      { id: 'dec_budget', label: 'Budget / Commercial Terms', status: hasConf('BUDGET') ? 'ready' : 'blocked', type: 'Decision', prev: [], next: ['act_build'], why: 'Controls scope trade-offs & payment milestones.' },
      { id: 'act_design', label: 'UI Design & Wireframes', status: (hasConf('DELIVERABLE') && hasConf('CONTENT_OWNER')) ? 'ready' : 'blocked', type: 'Activity', prev: ['dec_scope', 'dec_assets'], next: ['act_build'], why: 'Avoids rework from late copy or layout changes.' },
      { id: 'act_build', label: 'Core Development Build', status: (hasConf('DELIVERABLE') && hasConf('BUDGET')) ? 'ready' : 'blocked', type: 'Activity', prev: ['dec_scope', 'dec_budget', 'act_design'], next: ['act_qa'], why: 'Engineering starts once scope & commercial terms lock.' },
      { id: 'act_qa', label: 'QA, DoD & Launch', status: (hasConf('DEADLINE') && hasConf('DEFINITION_OF_DONE')) ? 'ready' : 'blocked', type: 'Activity', prev: ['act_build', 'dec_date'], next: [], why: 'Verifies pass/fail handover criteria against deadline.' }
    ];
    return nodes;
  }

  function checkOutgoingLocal(draft, proj) {
    const warnings = [];
    const rules = [
      [/\b(?:should be easy|no problem|very easy|quick job|done in no time)\b/i, 'Unanchored effort promise before checking hidden complexity.'],
      [/\b(?:we(?:'ll|\s+will)\s+handle\s+everything|all included|don't worry about anything)\b/i, 'Blanket scope promise invites unlimited unquoted extras.'],
      [/\b(?:around\s+\d+\s+weeks?|maybe\s+next\s+week|roughly|approx)\b/i, 'Loose estimate — anchor exact assumptions & client gates.'],
      [/\b(?:unlimited|free\s+revisions?)\b/i, 'Missing revision cap (recommend 2 consolidated rounds).']
    ];
    for (const [rx, msg] of rules) {
      const m = String(draft || '').match(rx);
      if (m) warnings.push({ phrase: m[0], msg });
    }
    const low = String(draft || '').toLowerCase();
    const missed = (proj?.items || [])
      .filter((i) => i.status === 'missing')
      .filter((i) => !i.label.toLowerCase().split(/\s+/).some((w) => w.length > 4 && low.includes(w)))
      .slice(0, 4)
      .map((i) => i.label);
    return {
      safe: !warnings.length && !missed.length,
      score: Math.max(0, 100 - warnings.length * 20 - missed.length * 10),
      warnings,
      missed
    };
  }

  // -------------------------------------------------------------------------
  // 4. Renderers
  // -------------------------------------------------------------------------
  function updateCharCounter() {
    const c = $('intake-char-counter');
    const ta = $('source-input');
    if (c && ta) c.textContent = `${ta.value.length.toLocaleString()} / 15,000`;
  }

  function renderChatBubbles() {
    const box = $('audit-chat-bubbles');
    const proj = activeProj();
    if (!box || !proj) return;
    const lines = (proj.sourceText || '').split('\n').filter((l) => l.trim());
    if (!lines.length) {
      box.replaceChildren(el('div', { className: 'mono-copy' }, 'No message loaded yet.'));
      return;
    }
    const decorate = (txt) => {
      const parts = txt.split(/(\$[\d,]+|₹[\d,]+|€[\d,]+|£[\d,]+|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b(?:modern|clean|simple|soon|asap|jaldi|ekdum|premium|reasonable|professional|user-friendly|quickly)\b|\b(?:unlimited revisions?|pay after launch|quick favor|diwali|holi)\b)/gi);
      return parts.map((p) => {
        if (!p) return '';
        if (/^[$₹€£\d]/.test(p)) return el('span', { className: 'br-tok-num', title: 'Amount / Date' }, p);
        if (/unlimited|pay after|quick favor|diwali|holi/i.test(p)) return el('span', { className: 'br-tok-risk', title: 'Risk / Festival Deadline', style: { cursor: 'pointer' }, onClick: () => { window.__BR_ACTIVE_READER_PHRASE = p; renderDesk2Extras(); } }, p);
        if (/modern|clean|simple|soon|asap|jaldi|ekdum|premium|reasonable|professional|user-friendly|quickly/i.test(p)) return el('span', { className: 'br-tok-unc', title: 'Click to inspect in 4-Reader Simulator', style: { cursor: 'pointer' }, onClick: () => { window.__BR_ACTIVE_READER_PHRASE = p; renderDesk2Extras(); } }, p);
        return p;
      });
    };
    box.replaceChildren(...lines.map((line) => {
      const m = line.match(/^(?:\[[^\]]+\]\s*)?([^:\n]{1,28}):\s*(.*)$/);
      const speaker = m ? m[1].trim() : 'Client';
      const body = m ? m[2].trim() : line.trim();
      const isMe = /freelancer|builder|me|you|dev/i.test(speaker);
      return el('div', { className: `br-bubble-row ${isMe ? 'br-bubble-me' : 'br-bubble-client'}` },
        el('div', { className: 'br-bubble-speaker' }, speaker),
        el('div', { className: 'br-bubble-body' }, ...decorate(body)));
    }));
  }

  function renderDesk2Extras() {
    const proj = activeProj();
    if (!proj) return;
    renderChatBubbles();
    renderClientSelfCheckReport(proj);

    // Festival & Relative Dates Panel
    const datesEl = $('desk2-dates-panel');
    if (datesEl) {
      const dates = resolveDatesLocal(proj.sourceText || '');
      if (!dates.length) { datesEl.classList.add('is-hidden'); }
      else {
        datesEl.classList.remove('is-hidden');
        datesEl.replaceChildren(
          el('div', { className: 'mono-label', style: { color: '#0284C7' } }, `📅 FESTIVAL & RELATIVE DATE RESOLVER (${dates.length})`),
          ...dates.map((d) => el('div', { className: 'br-src-row' },
            el('strong', {}, `"${d.phrase}" → ${d.iso}`),
            el('span', { className: 'stamp stamp-unc' }, d.note))));
      }
    }

    // 4-Reader Gap Simulator (Oasis flagship!)
    const readersEl = $('desk2-readers-panel');
    if (readersEl) {
      const vague = (proj.items || []).filter((i) => i.status === 'unclear' && i.quote);
      const allQuoted = (proj.items || []).filter((i) => i.quote);
      const pickedPhrase = window.__BR_ACTIVE_READER_PHRASE;
      const validPicked = pickedPhrase && (allQuoted.some((v) => v.quote === pickedPhrase) || /\b(modern|simple|premium|clean|asap|jaldi|soon|professional|user-friendly|quickly|unlimited|reasonable)\b/i.test(pickedPhrase)) ? pickedPhrase : '';
      const target = validPicked || vague[0]?.quote || ((proj.sourceText || '').match(/\b(modern|simple|premium|clean|asap|jaldi|soon)\b/i)?.[0] || '');
      if (!target) { readersEl.classList.add('is-hidden'); }
      else {
        readersEl.classList.remove('is-hidden');
        const sim = simulateFourReadersLocal(target);
        readersEl.replaceChildren(
          el('div', { className: 'row-between' },
            el('span', { className: 'mono-label unc-text' }, `👥 4-READER GAP SIMULATOR: "${target}"`),
            el('span', { className: 'stamp stamp-miss' }, sim.split)),
          el('div', { className: 'br-readers-grid' },
            ...sim.readings.map(([role, text], idx) => el('div', { className: 'br-reader-card' },
              el('strong', { style: { fontSize: '11.5px' } }, `${String.fromCharCode(65 + idx)}) ${role}`),
              el('span', { className: 'muted-copy', style: { fontSize: '11.5px' } }, text)))),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-emerald',
            style: { alignSelf: 'flex-start' },
            onClick: () => studio()?.copyText(
              `Quick check — when you wrote "${target}", which did you mean?\n` + sim.readings.map(([r, t], i) => `${String.fromCharCode(65 + i)}) ${t}`).join('\n'),
              'COPIED 4-READER QUESTION OPTIONS'
            )
          }, 'Copy A/B/C/D Question'));
      }
    }

    applyFindingsFilter();
  }

  function applyFindingsFilter() {
    const q = ($('audit-search-input')?.value || '').trim().toLowerCase();
    const cat = $('audit-cat-filter')?.value || 'all';
    const proj = activeProj();
    if (!proj) return;
    for (const item of (proj.items || [])) {
      const card = $(`finding-card-${item.id}`);
      if (!card) continue;
      const matchQ = !q || `${item.label} ${item.quote || ''} ${item.note || ''}`.toLowerCase().includes(q);
      const matchC = cat === 'all' || item.cat === cat;
      card.style.display = (matchQ && matchC) ? '' : 'none';
    }
  }

  function renderDesk3GraphAndLikeX() {
    const proj = activeProj();
    if (!proj) return;

    // Interactive 3-Column Dependency Graph (SoloByte flagship!)
    const gBox = $('desk3-dep-graph');
    if (gBox) {
      const nodes = buildDependencyGraph(proj);
      const current = nodes.find((n) => n.id === selectedGraphNodeId) || nodes[5];
      const prevNodes = nodes.filter((n) => current.prev.includes(n.id));
      const nextNodes = nodes.filter((n) => current.next.includes(n.id));
      const readyCount = nodes.filter((n) => n.status === 'ready').length;
      const blockedCount = nodes.length - readyCount;

      const sel = el('select', {
        className: 'br-inline-select',
        'aria-label': 'Jump to dependency node',
        onChange: (e) => { selectedGraphNodeId = e.target.value; renderDesk3GraphAndLikeX(); }
      }, ...nodes.map((n) => el('option', { value: n.id, selected: n.id === current.id }, `${n.status === 'ready' ? '✓' : '⛔'} ${n.label}`)));

      const makeNodeBtn = (n) => el('button', {
        type: 'button',
        className: `br-dep-node br-dep-${n.status}`,
        onClick: () => { selectedGraphNodeId = n.id; renderDesk3GraphAndLikeX(); }
      },
      el('span', {}, n.label),
      el('span', { className: `stamp ${n.status === 'ready' ? 'stamp-conf' : 'stamp-miss'}` }, n.status.toUpperCase()));

      gBox.replaceChildren(
        el('div', { className: 'row-between' },
          el('div', {},
            el('div', { className: 'mono-label accent-text' }, '🕸 INTERACTIVE DEPENDENCY GRAPH'),
            el('div', { className: 'mono-copy' }, `${readyCount} Ready · ${blockedCount} Blocked — click any node to trace impact`)),
          sel),
        el('div', { className: 'br-dep-flow' },
          el('div', { className: 'br-dep-col' },
            el('div', { className: 'mono-label' }, 'WHAT COMES FIRST'),
            ...(prevNodes.length ? prevNodes.map(makeNodeBtn) : [el('div', { className: 'mono-copy' }, 'Root decision (no prerequisite)')])),
          el('div', { className: 'br-dep-arrow', 'aria-hidden': 'true' }, '→'),
          el('div', { className: 'br-dep-col br-dep-center' },
            el('div', { className: 'mono-label accent-text' }, `YOU'RE VIEWING (${current.type.toUpperCase()})`),
            el('strong', { style: { fontSize: '15px' } }, current.label),
            el('span', { className: `stamp ${current.status === 'ready' ? 'stamp-conf' : 'stamp-miss'}`, style: { alignSelf: 'flex-start' } }, current.status.toUpperCase()),
            el('div', { className: 'muted-copy', style: { fontSize: '12px' } }, current.why),
            el('div', { className: 'mono-copy' }, `Unblocks ${current.next.length} downstream step(s).`)),
          el('div', { className: 'br-dep-arrow', 'aria-hidden': 'true' }, '→'),
          el('div', { className: 'br-dep-col' },
            el('div', { className: 'mono-label' }, 'DEPENDS ON THIS'),
            ...(nextNodes.length ? nextNodes.map(makeNodeBtn) : [el('div', { className: 'mono-copy' }, 'Final handover stage')]))));
    }

    // "Like X" Reference Deconstructor (Oasis flagship!)
    const lxBox = $('desk3-like-x-box');
    if (lxBox) {
      const refs = deconstructLikeX(proj.sourceText || '');
      lxBox.replaceChildren(...refs.map((r) => el('div', { className: 'br-iceberg-card stack' },
        el('div', { className: 'row-between' },
          el('strong', {}, `🧩 "LIKE X" DECONSTRUCTOR: "${r.phrase}"`),
          el('button', {
            type: 'button',
            className: 'btn btn-sm btn-emerald',
            onClick: () => studio()?.copyText(`When you say "${r.phrase}", which layers do you need?\n` + r.dims.map(([k, v], i) => `${i + 1}) ${k}: ${v}`).join('\n'), 'COPIED LIKE-X QUESTION')
          }, 'Copy 5-Layer Question')),
        el('div', { className: 'br-readers-grid' },
          ...r.dims.map(([k, v]) => el('div', { className: 'br-reader-card' }, el('strong', {}, k), el('span', { className: 'muted-copy', style: { fontSize: '11.5px' } }, v)))))));
    }
  }

  // Free keyless FX API cache (open.er-api.com) for live INR/USD/EUR/GBP/AED/SGD conversions!
  let fxRates = null;
  let fxSource = 'offline estimate';
  async function loadFxRates() {
    if (fxRates) return fxRates;
    const fallback = { USD: 1, INR: 84.5, EUR: 0.92, GBP: 0.79, AED: 3.67, SGD: 1.34 };
    try {
      const cached = JSON.parse(localStorage.getItem('br_fx_cache_v1') || 'null');
      if (cached && cached.ts && (Date.now() - cached.ts) < 6 * 3600 * 1000 && cached.rates?.INR) {
        fxRates = cached.rates;
        fxSource = 'open.er-api.com (cached)';
        return fxRates;
      }
    } catch { /* ignore */ }
    try {
      const resp = await fetch('https://open.er-api.com/v6/latest/USD');
      if (resp.ok) {
        const j = await resp.json();
        if (j?.rates?.INR) {
          fxRates = { USD: 1, INR: j.rates.INR, EUR: j.rates.EUR, GBP: j.rates.GBP, AED: j.rates.AED, SGD: j.rates.SGD };
          fxSource = 'open.er-api.com (live, free)';
          try { localStorage.setItem('br_fx_cache_v1', JSON.stringify({ ts: Date.now(), rates: fxRates })); } catch { /* ignore */ }
          return fxRates;
        }
      }
    } catch { /* offline fallback */ }
    fxRates = fallback;
    return fxRates;
  }

  async function renderDesk4FxBar() {
    const bar = $('desk4-fx-bar');
    const proj = activeProj();
    if (!bar || !proj) return;
    const rawBud = (proj.brief?.budget?.value || '') + ' ' + (proj.sourceText || '');
    const m = rawBud.match(/(?:([$₹€£])\s?([\d,]+(?:\.\d+)?)\s*(k|lakh|lakhs|cr|crore)?|\b(USD|INR|EUR|GBP|AED|SGD|Rs\.?|tanka)\s?([\d,]+(?:\.\d+)?)\s*(k|lakh|lakhs|cr|crore)?|([\d,]+(?:\.\d+)?)\s*(k|lakh|lakhs|cr|crore)?\s*(?:tanka|rupees|inr|usd|eur|gbp|aed|sgd))/i);
    if (!m) { bar.classList.add('is-hidden'); return; }
    const sym = (m[1] || m[4] || (m[0].match(/\b(USD|INR|EUR|GBP|AED|SGD|tanka|rupees)\b/i)?.[1]) || 'INR').toUpperCase();
    let num = Number((m[2] || m[5] || m[7] || '0').replace(/,/g, ''));
    const mult = (m[3] || m[6] || m[8] || '').toLowerCase();
    if (mult === 'k') num *= 1000;
    else if (mult === 'lakh' || mult === 'lakhs') num *= 100000;
    else if (mult === 'cr' || mult === 'crore') num *= 10000000;
    if (!Number.isFinite(num) || num <= 0) { bar.classList.add('is-hidden'); return; }
    const cur = { '$': 'USD', '₹': 'INR', '€': 'EUR', '£': 'GBP', 'RS': 'INR', 'RS.': 'INR', 'TANKA': 'INR', 'RUPEES': 'INR' }[sym] || (['USD', 'INR', 'EUR', 'GBP', 'AED', 'SGD'].includes(sym) ? sym : 'INR');
    const rates = await loadFxRates();
    const usd = num / (rates[cur] || 1);
    const fmt = (c, v) => `${c} ${Math.round(v).toLocaleString()}`;
    bar.classList.remove('is-hidden');
    bar.replaceChildren(
      el('span', { className: 'stamp stamp-ink' }, 'LIVE FX BUDGET'),
      el('strong', {}, `${cur} ${num.toLocaleString()}`),
      el('span', {}, `≈ ${fmt('INR ₹', usd * rates.INR)} · ${fmt('USD $', usd)} · ${fmt('EUR €', usd * rates.EUR)} · ${fmt('GBP £', usd * rates.GBP)}`),
      el('span', { className: 'mono-copy', style: { marginLeft: 'auto' } }, fxSource));
  }

  function renderDesk4SitemapAndClientView() {
    renderDesk4FxBar();
    const proj = activeProj();
    if (!proj) return;

    const smEl = $('desk4-sitemap-panel');
    if (smEl) {
      const pages = buildSitemap(proj.sourceText || '', proj.category);
      smEl.replaceChildren(
        el('div', { className: 'row-between' },
          el('span', { className: 'mono-label accent-text' }, '🗺 DRAFT SITEMAP (SOLID = CONFIRMED · DASHED = CONFIRM?)'),
          el('span', { className: 'mono-copy' }, `${pages.filter((p) => p.confirmed).length}/${pages.length} confirmed`)),
        el('div', { className: 'br-sitemap-grid' },
          ...pages.map((p) => el('div', { className: `br-page-card ${p.confirmed ? 'br-page-confirmed' : 'br-page-unmentioned'}` },
            el('span', {}, p.page),
            el('span', { className: 'mono-label', style: { fontSize: '10px' } }, p.confirmed ? '✓ MENTIONED' : '? CONFIRM')))));
    }

    const cvEl = $('desk4-client-preview');
    if (cvEl && !cvEl.classList.contains('is-hidden')) {
      const conf = (proj.items || []).filter((i) => i.status === 'confirmed');
      const open = (proj.items || []).filter((i) => i.status !== 'confirmed');
      cvEl.replaceChildren(
        el('div', { className: 'mono-label conf-text' }, 'CLIENT-SAFE VIEW (INTERNAL SCORES, RED FLAGS & AI NOTES STRIPPED)'),
        el('h3', { style: { fontSize: '18px', fontWeight: '800' } }, proj.name),
        el('div', { className: 'grid-2' },
          el('div', { className: 'card-sub stack' },
            el('strong', {}, 'What We Agreed (Confirmed)'),
            ...(conf.length ? conf.map((i) => window.BriefReadyMD ? window.BriefReadyMD.inlineEl('div', `✓ ${i.label}`, 'mono-copy') : el('div', { className: 'mono-copy' }, `✓ ${i.label}`)) : [el('div', { className: 'mono-copy' }, 'Pending confirmation')])),
          el('div', { className: 'card-sub stack' },
            el('strong', {}, 'Before I Can Quote (Pending)'),
            ...(open.length ? open.slice(0, 7).map((i) => window.BriefReadyMD ? window.BriefReadyMD.inlineEl('div', `• ${i.label}`, 'mono-copy') : el('div', { className: 'mono-copy' }, `• ${i.label}`)) : [el('div', { className: 'mono-copy' }, 'Ready to quote!')]))));
    }
  }

  function renderDesk5ReplyCheck() {
    const proj = activeProj();
    const box = $('reply-check-panel');
    if (!box || !proj) return;
    const prev = $('outgoing-draft-inp')?.value || '';
    const ta = el('textarea', { id: 'outgoing-draft-inp', rows: '2', placeholder: 'Paste YOUR draft reply before sending — catches loose promises & missed P1 questions...' });
    if (prev) ta.value = prev;
    const resEl = el('div', { className: 'stack', style: { gap: '4px' } });
    if (lastReplyCheck) {
      resEl.replaceChildren(
        el('span', { className: `stamp ${lastReplyCheck.safe ? 'stamp-conf' : 'stamp-miss'}`, style: { alignSelf: 'flex-start' } },
          lastReplyCheck.safe ? `✓ SAFE TO SEND (${lastReplyCheck.score}%)` : `⚠ SAFETY SCORE ${lastReplyCheck.score}%`),
        ...lastReplyCheck.warnings.map((w) => window.BriefReadyMD ? window.BriefReadyMD.inlineEl('div', `• "${w.phrase}": ${w.msg}`, 'mono-copy') : el('div', { className: 'mono-copy', style: { color: 'var(--miss)' } }, `• "${w.phrase}": ${w.msg}`)),
        ...lastReplyCheck.missed.map((m) => window.BriefReadyMD ? window.BriefReadyMD.inlineEl('div', `• Missed open P1 item: ${m}`, 'mono-copy') : el('div', { className: 'mono-copy' }, `• Missed open P1 item: ${m}`)));
    }
    box.replaceChildren(
      el('div', { className: 'row-between' },
        el('span', { className: 'mono-label', style: { color: '#7C3AED' } }, '🛡 OUTGOING REPLY CHECK (BEFORE YOU HIT SEND)'),
        el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => { ta.value = 'No problem, should be easy! We will handle everything in around 2 weeks with unlimited revisions.'; } }, 'Test Risky Draft')),
      ta,
      el('button', {
        type: 'button',
        className: 'btn btn-sm btn-violet',
        style: { alignSelf: 'flex-start' },
        onClick: () => {
          lastReplyCheck = checkOutgoingLocal(ta.value, proj);
          renderDesk5ReplyCheck();
        }
      }, 'Audit My Draft Reply →'),
      resEl);
  }

  function renderLiveCallDesk() {
    const panel = $('live-call-panel');
    if (!panel) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const langSel = el('select', {
      id: 'call-lang-sel',
      className: 'br-inline-select',
      onChange: (e) => { selectedCallLang = e.target.value; }
    },
      el('option', { value: 'or-IN' }, 'ଓଡ଼ିଆ (Odia - India)'),
      el('option', { value: 'en-IN' }, 'English (India)'),
      el('option', { value: 'hi-IN' }, 'हिन्दी (Hindi - India)'),
      el('option', { value: 'bn-IN' }, 'বাংলা (Bengali - India)'),
      el('option', { value: 'te-IN' }, 'తెలుగు (Telugu - India)'),
      el('option', { value: 'ta-IN' }, 'தமிழ் (Tamil - India)'),
      el('option', { value: 'mr-IN' }, 'मराठी (Marathi - India)'),
      el('option', { value: 'gu-IN' }, 'ગુજરાતી (Gujarati - India)'),
      el('option', { value: 'kn-IN' }, 'ಕನ್ನಡ (Kannada - India)'),
      el('option', { value: 'ml-IN' }, 'മലയാളം (Malayalam - India)'),
      el('option', { value: 'pa-IN' }, 'ਪੰਜਾਬੀ (Punjabi - India)'),
      el('option', { value: 'ur-IN' }, 'اردو (Urdu - India)'),
      el('option', { value: 'en-US' }, 'English (US)'),
      el('option', { value: 'es-ES' }, 'Español'),
      el('option', { value: 'fr-FR' }, 'Français'),
      el('option', { value: 'de-DE' }, 'Deutsch'));
    langSel.value = selectedCallLang;
    const txArea = el('textarea', { id: 'live-call-transcript', rows: '6', placeholder: 'Live call transcript appears here (or type live notes)...' });
    txArea.value = callTranscript;
    txArea.addEventListener('input', () => { callTranscript = txArea.value; });

    const dates = resolveDatesLocal(callTranscript);
    const hasRedFlag = /unlimited|free|pay after|quick favor|asap|diwali|holi/i.test(callTranscript);
    const txLow = callTranscript.toLowerCase();
    const openDecisions = [
      ['Exact deadline', /\b(?:deadline|launch\s+by|due\s+on|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/.test(txLow)],
      ['Budget range', /\b(?:budget|\$|₹|€|£|inr|usd|rupees|lakh)\b/.test(txLow)],
      ['Content owner', /\b(?:will\s+provide|content\s+owner|supply\s+(?:copy|assets|images)|client\s+writes)\b/.test(txLow)],
      ['Revision cap', /\b(?:revision|rounds?\s+of\s+edits|changes?\s+included)\b/.test(txLow)]
    ].filter(([, done]) => !done).map(([label]) => label);

    panel.replaceChildren(
      el('div', { className: 'row-between' },
        el('div', { className: 'btn-group' },
          callRec ? el('span', { className: 'br-call-live-dot' }) : null,
          el('h2', { className: 'sub-title', style: { marginBottom: '0' } }, 'Live Call Companion — Real-Time Capture')),
        langSel),
      el('label', { className: 'card-sub', style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12.5px' } },
        el('input', { type: 'checkbox', checked: callConsent, onChange: (e) => { callConsent = e.target.checked; renderLiveCallDesk(); } }),
        'Participant consent confirmed — I have permission to transcribe notes from this call locally in my browser.'),
      el('div', { className: 'btn-group' },
        el('button', {
          type: 'button',
          className: `btn ${callRec ? 'btn-danger' : 'btn-emerald'}`,
          disabled: !callConsent || !SpeechRec,
          onClick: () => {
            if (callRec) { callRec.stop(); callRec = null; renderLiveCallDesk(); return; }
            const rec = new SpeechRec();
            rec.continuous = true; rec.interimResults = false; rec.lang = langSel.value || 'en-IN';
            rec.onresult = (ev) => {
              const chunk = Array.from(ev.results).slice(ev.resultIndex).map((r) => r[0].transcript).join(' ');
              const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
              callTranscript = `${callTranscript}\n[${ts}] ${chunk}`.trim();
              renderLiveCallDesk();
            };
            rec.onend = () => { callRec = null; renderLiveCallDesk(); };
            rec.onerror = () => { callRec = null; renderLiveCallDesk(); studio()?.toast('MIC UNAVAILABLE OR DENIED'); };
            callRec = rec;
            rec.start();
            renderLiveCallDesk();
          }
        }, callRec ? '⏹ Stop Live Call Mic' : (SpeechRec ? '🎙 Start Live Transcription' : 'Mic Requires Chrome/Edge')),
        el('button', {
          type: 'button',
          className: 'btn btn-accent',
          disabled: !callTranscript.trim(),
          onClick: () => {
            const p = activeProj();
            if (!p) return;
            studio().setSourceText(`${p.sourceText ? p.sourceText + '\n\n' : ''}[LIVE CALL NOTES]\n${callTranscript}`);
            studio().runAnalysis();
            studio().selectDesk(1);
            studio().toast('CALL NOTES SENT TO INTAKE & ANALYZED', true);
          }
        }, 'Send Call Notes to Intake →')),
      txArea,
      el('div', { className: 'grid-2' },
        el('div', { className: 'card-sub stack' },
          el('div', { className: 'mono-label' }, `OPEN DECISIONS LEFT (${openDecisions.length}/4)`),
          ...openDecisions.map((d) => el('span', { className: 'stamp stamp-miss', style: { alignSelf: 'flex-start' } }, `Ask: ${d}`))),
        el('div', { className: 'card-sub stack' },
          el('div', { className: 'mono-label' }, 'REAL-TIME FLAGS'),
          hasRedFlag ? el('span', { className: 'stamp stamp-unc' }, '⚠ Risk / Scope phrase heard!') : el('span', { className: 'mono-copy' }, 'Listening for red flags & dates...'),
          ...dates.map((d) => el('span', { className: 'stamp stamp-conf' }, `📅 ${d.phrase} → ${d.iso}`)))));
  }

  function renderAllWinners() {
    updateCharCounter();
    renderDesk2Extras();
    renderDesk3GraphAndLikeX();
    renderDesk4SitemapAndClientView();
    renderDesk5ReplyCheck();
    renderLiveCallDesk();
  }

  function wireWinners() {
    // Clean Tools ▾ popover dropdown menu
    const tBtn = $('tools-menu-btn');
    const tPop = $('tools-menu-pop');
    if (tBtn && tPop) {
      tBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = tPop.classList.toggle('is-hidden');
        tBtn.setAttribute('aria-expanded', String(!open));
      });
      tPop.querySelectorAll('button, a').forEach((b) => b.addEventListener('click', () => {
        tPop.classList.add('is-hidden');
        tBtn.setAttribute('aria-expanded', 'false');
      }));
      document.addEventListener('click', (e) => {
        if (!tPop.contains(e.target) && e.target !== tBtn) {
          tPop.classList.add('is-hidden');
          tBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }

    // Free browser TTS Read-Aloud on Desk 5 client questions
    $('listen-questions-btn')?.addEventListener('click', () => {
      if (!('speechSynthesis' in window)) {
        studio()?.toast('VOICE READ-ALOUD NOT SUPPORTED IN THIS BROWSER');
        return;
      }
      if (window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
        $('listen-questions-btn').textContent = '🔊 Listen';
        return;
      }
      const qEl = $('questions-pre');
      const txt = qEl?.dataset?.brRawCopy || qEl?.textContent || '';
      if (!txt.trim()) return;
      const utt = new SpeechSynthesisUtterance(txt.slice(0, 1200));
      utt.lang = (UI_I18N[currentLang] || UI_I18N.en).bcp || 'en-IN';
      utt.onend = () => { if ($('listen-questions-btn')) $('listen-questions-btn').textContent = '🔊 Listen'; };
      $('listen-questions-btn').textContent = '⏹ Stop';
      window.speechSynthesis.speak(utt);
    });

    // Populate optional examples dropdown
    const dd = $('examples-dropdown');
    if (dd) {
      dd.replaceChildren(
        el('option', { value: '' }, `Choose an optional example (${OPTIONAL_EXAMPLES.length} scenarios)...`),
        ...OPTIONAL_EXAMPLES.map((ex) => el('option', { value: ex.id }, ex.label)));
    }
    $('examples-load-btn')?.addEventListener('click', () => {
      const id = $('examples-dropdown')?.value;
      const ex = OPTIONAL_EXAMPLES.find((x) => x.id === id);
      if (!ex) { studio()?.toast('PICK AN EXAMPLE FROM THE DROPDOWN FIRST'); return; }
      const p = studio().createProject(`Example: ${ex.label.replace(/^[^\w]+/, '').slice(0, 32)}`, ex.text, ex.cat);
      studio().setCategory(ex.cat);
      studio().runAnalysis();
      studio().toast(`LOADED OPTIONAL EXAMPLE`, true);
    });

    // Language switcher
    $('ui-lang-select')?.addEventListener('change', (e) => {
      applyLanguage(e.target.value);
      studio()?.toast(`LANGUAGE: ${(UI_I18N[e.target.value] || UI_I18N.en).langName.toUpperCase()}`, true);
    });
    applyLanguage(currentLang);

    // Role mode switcher (Freelancer vs Client Self-Check — zero login!)
    const setRoleMode = (role) => {
      currentRole = role === 'client' ? 'client' : 'freelancer';
      document.body.dataset.brRole = currentRole;
      document.querySelectorAll('.role-btn').forEach((b) => {
        const on = b.dataset.role === currentRole;
        b.setAttribute('aria-pressed', String(on));
        b.className = `btn btn-sm role-btn ${on ? 'btn-accent' : 'btn-subtle'}`;
      });
      const hint = $('drawer-hint-bar');
      if (hint) hint.textContent = currentRole === 'client'
        ? 'Client Self-Check: Paste your project message to see what you already gave the team and answer quick questions for anything missing.'
        : 'Agency / Team Mode: Paste any email/chat, clean noise, verify 100% Grounded quotes, and protect scope.';
      const ab = $('analyze-btn');
      if (ab && currentRole === 'client') ab.textContent = 'Check My Info →';
      else if (ab) applyLanguage(currentLang);
      renderClientSelfCheckReport(activeProj());
      studio()?.renderAll?.();
    };
    document.body.dataset.brRole = currentRole;
    document.querySelectorAll('.role-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setRoleMode(btn.dataset.role);
        try { window.dispatchEvent(new CustomEvent('briefready:role-change', { detail: { role: currentRole, fromAuth: false } })); } catch { /* ignore */ }
        studio()?.toast(currentRole === 'client' ? 'MODE: CLIENT SELF-CHECK (NO LOGIN)' : 'MODE: AGENCY / TEAM REVIEW');
      });
    });
    $('hero-client-btn')?.addEventListener('click', () => {
      setRoleMode('client');
      studio()?.selectDesk(0);
      setTimeout(() => $('source-input')?.focus(), 140);
      studio()?.toast('CLIENT SELF-CHECK READY — PASTE YOUR MESSAGE', true);
    });
    window.addEventListener('briefready:role-change', (ev) => {
      if (ev?.detail?.role) setRoleMode(ev.detail.role);
    });

    // Project type dropdown sync
    $('intake-project-type')?.addEventListener('change', (e) => {
      if (e.target.value !== 'auto') studio()?.setCategory(e.target.value);
    });

    // Clipboard Paste + Live Char Counter
    $('paste-clip-btn')?.addEventListener('click', async () => {
      try {
        const txt = await navigator.clipboard.readText();
        const ta = $('source-input');
        if (ta && txt) {
          ta.value = txt.slice(0, 15000);
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          updateCharCounter();
          studio()?.toast('PASTED FROM CLIPBOARD', true);
        }
      } catch {
        studio()?.toast('USE CTRL+V TO PASTE (CLIPBOARD PERMISSION BLOCKED)');
      }
    });
    $('source-input')?.addEventListener('input', updateCharCounter);

    // Desk 2: Raw Highlight vs WhatsApp Chat Bubbles toggle
    const rawBtn = $('view-raw-btn');
    const bubBtn = $('view-bubbles-btn');
    rawBtn?.addEventListener('click', () => {
      $('audit-source-hl')?.classList.remove('is-hidden');
      $('audit-chat-bubbles')?.classList.add('is-hidden');
      rawBtn.className = 'btn btn-sm btn-accent';
      rawBtn.setAttribute('aria-pressed', 'true');
      if (bubBtn) { bubBtn.className = 'btn btn-sm btn-subtle'; bubBtn.setAttribute('aria-pressed', 'false'); }
    });
    bubBtn?.addEventListener('click', () => {
      $('audit-source-hl')?.classList.add('is-hidden');
      $('audit-chat-bubbles')?.classList.remove('is-hidden');
      bubBtn.className = 'btn btn-sm btn-accent';
      bubBtn.setAttribute('aria-pressed', 'true');
      if (rawBtn) { rawBtn.className = 'btn btn-sm btn-subtle'; rawBtn.setAttribute('aria-pressed', 'false'); }
      renderChatBubbles();
      renderClientSelfCheckReport(activeProj());
    });

    // Desk 2: Search & Category filters
    $('audit-search-input')?.addEventListener('input', applyFindingsFilter);
    $('audit-cat-filter')?.addEventListener('change', applyFindingsFilter);

    // Desk 4: Internal Edit vs Client View toggle
    const intBtn = $('brief-internal-btn');
    const cliBtn = $('brief-client-btn');
    intBtn?.addEventListener('click', () => {
      $('desk4-client-preview')?.classList.add('is-hidden');
      intBtn.className = 'btn btn-sm btn-accent';
      intBtn.setAttribute('aria-pressed', 'true');
      if (cliBtn) { cliBtn.className = 'btn btn-sm btn-subtle'; cliBtn.setAttribute('aria-pressed', 'false'); }
    });
    cliBtn?.addEventListener('click', () => {
      $('desk4-client-preview')?.classList.remove('is-hidden');
      cliBtn.className = 'btn btn-sm btn-accent';
      cliBtn.setAttribute('aria-pressed', 'true');
      if (intBtn) { intBtn.className = 'btn btn-sm btn-subtle'; intBtn.setAttribute('aria-pressed', 'false'); }
      renderDesk4SitemapAndClientView();
    });

    // Keyboard shortcut '1'–'6' is handled centrally in award-features.js (workflow order [0,5,1,2,3,4]).
  }

  window.addEventListener('briefready:ready', () => {
    wireWinners();
    renderAllWinners();
  });
  window.addEventListener('briefready:rendered', renderAllWinners);
})();
