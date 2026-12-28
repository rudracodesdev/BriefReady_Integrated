/* BriefReady Basic Auth, Role Persistence & Per-User Project Restore
 * - Organizer-compliant: Guest mode open, demo creds visible, 1-click Demo Builder & Client, zero OTP/T&C
 * - Stores user role ('builder' = Agency/Team | 'client' = Client) in TiDB/SQLite & localStorage
 * - Automatically saves & restores each user's projects across sign-in/switch/logout & reloads
 * - Zero innerHTML, zero inline styles, strict CSP compliant.
 */
(() => {
  'use strict';

  const TOKEN_KEY = 'briefready_auth_token';
  const USER_KEY = 'briefready_auth_user';
  const LOCAL_USERS_KEY = 'briefready_local_users_v1';
  const WS_PREFIX = 'briefready_user_ws_';

  const DEMO_BUILDER = {
    id: 'demo_builder_local',
    name: 'Demo Builder',
    email: 'builder@briefready.demo',
    password: 'Demo@1234',
    role: 'builder',
    role_label: 'Agency / Team',
    is_demo: true
  };
  const DEMO_CLIENT = {
    id: 'demo_client_local',
    name: 'Demo Client',
    email: 'client@briefready.demo',
    password: 'Demo@1234',
    role: 'client',
    role_label: 'Client',
    is_demo: true
  };

  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'disabled' || k === 'checked' || k === 'selected') node[k] = Boolean(v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return node;
  };
  const studio = () => window.BriefReadyStudio;
  const roleLabelOf = (role) => (role === 'client' ? 'Client' : 'Agency / Team');

  let activeTab = 'signin';
  let currentUser = null;
  let remoteProjectsCache = [];
  try {
    const saved = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    if (saved && saved.email) currentUser = saved;
  } catch { currentUser = null; }

  const wsKeyFor = (user) => `${WS_PREFIX}${user?.id || 'guest'}`;

  function backupWorkspaceFor(user) {
    // Only persist workspaces for signed-in individual profiles (never pollute Guest mode).
    if (!user?.id) return;
    try {
      const snap = studio()?.getWorkspaceSnapshot?.();
      if (snap) localStorage.setItem(wsKeyFor(user), JSON.stringify(snap));
    } catch { /* ignore quota */ }
  }

  function restoreLocalWorkspaceFor(user) {
    if (!user?.id) {
      studio()?.resetToFreshWorkspace?.();
      return true;
    }
    try {
      const raw = localStorage.getItem(wsKeyFor(user));
      if (!raw) {
        studio()?.resetToFreshWorkspace?.();
        return false;
      }
      const snap = JSON.parse(raw);
      return Boolean(studio()?.restoreWorkspaceSnapshot?.(snap));
    } catch {
      studio()?.resetToFreshWorkspace?.();
      return false;
    }
  }

  function saveSession(token, user, prevUser = currentUser) {
    if (prevUser?.id !== user?.id) backupWorkspaceFor(prevUser);
    currentUser = user;
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
      if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
      else localStorage.removeItem(USER_KEY);
    } catch { /* ignore quota */ }
    if (prevUser?.id !== user?.id) restoreLocalWorkspaceFor(user);
    updateAuthUI();
    dispatchRoleForUser(user);
  }

  function dispatchRoleForUser(user) {
    const role = user?.role === 'client' ? 'client' : 'freelancer';
    try {
      window.dispatchEvent(new CustomEvent('briefready:role-change', { detail: { role, fromAuth: true } }));
    } catch { /* ignore */ }
  }

  function getLocalUsers() {
    try {
      const list = JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch { return []; }
  }

  function saveLocalUsers(list) {
    try { localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(list)); } catch { /* ignore */ }
  }

  function setStatus(msg, isErr = false) {
    const box = $('auth-status-msg');
    if (!box) return;
    if (!msg) { box.classList.add('is-hidden'); box.textContent = ''; return; }
    box.classList.remove('is-hidden');
    box.className = `br-auth-status ${isErr ? 'is-err' : 'is-ok'}`;
    box.textContent = msg;
  }

  async function persistRoleChange(nextRole) {
    if (!currentUser) return;
    const normalized = nextRole === 'client' ? 'client' : 'builder';
    currentUser = { ...currentUser, role: normalized, role_label: roleLabelOf(normalized) };
    try { localStorage.setItem(USER_KEY, JSON.stringify(currentUser)); } catch { /* ignore */ }
    // Also update local user registry when offline
    if (!currentUser.is_demo) {
      const list = getLocalUsers();
      const idx = list.findIndex((u) => u.email.toLowerCase() === currentUser.email.toLowerCase());
      if (idx >= 0) { list[idx].role = normalized; saveLocalUsers(list); }
    }
    const cfg = studio()?.getApiConfig?.();
    const token = localStorage.getItem(TOKEN_KEY) || '';
    if (cfg?.online && token && !token.startsWith('local_')) {
      try {
        const res = await studio().apiFetch('/api/v1/auth/role', { method: 'PATCH', body: { role: normalized } });
        if (res?.user) currentUser = res.user;
      } catch { /* keep local role */ }
    }
    updateAuthUI();
    dispatchRoleForUser(currentUser);
    studio()?.toast?.(`SAVED ACCOUNT ROLE: ${roleLabelOf(normalized).toUpperCase()}`, true);
  }

  async function fetchUserSavedProjects() {
    const cfg = studio()?.getApiConfig?.();
    const token = localStorage.getItem(TOKEN_KEY) || '';
    if (currentUser && cfg?.online && token && !token.startsWith('local_')) {
      try {
        const res = await studio().apiFetch('/api/v1/auth/projects');
        remoteProjectsCache = Array.isArray(res?.projects) ? res.projects : [];
        if (res?.user) currentUser = res.user;
      } catch { /* keep cache */ }
    }
    renderSavedProjectsPanel();
  }

  async function saveCurrentProjectToAccount() {
    const proj = studio()?.getActiveProject?.();
    if (!proj || !currentUser) return;
    backupWorkspaceFor(currentUser);
    const cfg = studio()?.getApiConfig?.();
    const token = localStorage.getItem(TOKEN_KEY) || '';
    if (cfg?.online && token && !token.startsWith('local_')) {
      try {
        let backendId = proj.backendId;
        if (!backendId && studio()?.ensureBackendProject) {
          backendId = await studio().ensureBackendProject(proj);
        }
        if (backendId) {
          const res = await studio().apiFetch('/api/v1/auth/projects/claim', { method: 'POST', body: { project_id: backendId } });
          remoteProjectsCache = Array.isArray(res?.projects) ? res.projects : remoteProjectsCache;
          renderSavedProjectsPanel();
          studio()?.toast?.(`SAVED "${proj.name.toUpperCase()}" TO ACCOUNT`, true);
          return;
        }
      } catch (err) {
        studio()?.toast?.(`BACKUP SAVED LOCALLY (${err.message})`);
      }
    }
    renderSavedProjectsPanel();
    studio()?.toast?.(`SAVED "${proj.name.toUpperCase()}" LOCALLY TO ${currentUser.name.toUpperCase()}`, true);
  }

  async function restoreRemoteProject(projectId) {
    try {
      const detail = await studio().apiFetch(`/api/v1/projects/${projectId}/restore`, { method: 'POST' });
      studio()?.upsertBackendProject?.(detail);
      backupWorkspaceFor(currentUser);
      closeAuthModal();
      studio()?.selectDesk?.((detail.findings || []).length ? 1 : 0);
      studio()?.toast?.(`RESTORED: ${detail.name.toUpperCase()}`, true);
    } catch (err) {
      setStatus(`Restore failed: ${err.message}`, true);
    }
  }

  async function deleteRemoteProject(projectId, name) {
    try {
      await studio().apiFetch(`/api/v1/projects/${projectId}`, { method: 'DELETE' });
      remoteProjectsCache = remoteProjectsCache.filter((p) => p.id !== projectId);
      renderSavedProjectsPanel();
      studio()?.toast?.(`DELETED "${name.toUpperCase()}"`);
    } catch (err) {
      setStatus(`Delete failed: ${err.message}`, true);
    }
  }

  function renderSavedProjectsPanel() {
    const box = $('auth-saved-projects-box');
    if (!box) return;
    if (!currentUser) {
      box.classList.add('is-hidden');
      box.replaceChildren();
      return;
    }
    box.classList.remove('is-hidden');
    let localCount = 0;
    try {
      const snap = JSON.parse(localStorage.getItem(wsKeyFor(currentUser)) || 'null');
      localCount = Array.isArray(snap?.projects) ? snap.projects.length : 0;
    } catch { localCount = 0; }

    box.replaceChildren(
      el('div', { className: 'row-between' },
        el('div', { className: 'mono-label accent-text' }, `SAVED PROJECTS (${remoteProjectsCache.length || localCount})`),
        el('div', { className: 'btn-group' },
          el('button', { type: 'button', className: 'btn btn-sm btn-emerald', onClick: saveCurrentProjectToAccount }, 'Save Current'),
          el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: fetchUserSavedProjects }, '↻ Refresh'))),
      ...(remoteProjectsCache.length
        ? remoteProjectsCache.slice(0, 12).map((p) => el('div', { className: 'br-src-row' },
          el('div', { className: 'stack gap-6' },
            el('strong', {}, p.name),
            el('span', { className: 'mono-copy' }, `${p.project_type} · v${p.current_version || 1} · Readiness ${p.readiness_score || 0}%`)),
          el('div', { className: 'btn-group' },
            el('button', { type: 'button', className: 'btn btn-sm btn-sky', onClick: () => restoreRemoteProject(p.id) }, 'Restore'),
            el('button', { type: 'button', className: 'btn btn-sm btn-danger', onClick: () => deleteRemoteProject(p.id, p.name) }, '×'))))
        : [el('div', { className: 'mono-copy' },
          localCount
            ? `${localCount} project(s) auto-saved in your browser for ${currentUser.name}. Click "Save Current" while backend is online to sync to TiDB.`
            : 'No saved projects yet. Click "Save Current" anytime to store and restore your work.')])
    );
  }

  function updateAuthUI() {
    const btn = $('auth-nav-btn');
    if (btn) {
      if (currentUser) {
        const icon = currentUser.role === 'client' ? '👤' : '🛠';
        const tag = currentUser.role === 'client' ? 'Client' : 'Agency';
        btn.textContent = `${icon} ${currentUser.name} · ${tag}`;
        btn.className = `btn btn-sm ${currentUser.role === 'client' ? 'btn-sky' : 'btn-emerald'}`;
        btn.title = `${currentUser.email} (${roleLabelOf(currentUser.role)}) — click for saved projects & switch`;
      } else {
        btn.textContent = '🔑 Sign In / Demo';
        btn.className = 'btn btn-sm btn-accent';
        btn.title = 'Optional sign in or 1-click Demo Builder / Demo Client';
      }
    }
    const signedBox = $('auth-signed-in-box');
    const formWrap = $('auth-forms-wrap');
    if (signedBox && formWrap) {
      formWrap.classList.toggle('is-hidden', Boolean(currentUser));
      if (currentUser) {
        signedBox.classList.remove('is-hidden');
        signedBox.replaceChildren(
          el('div', { className: 'row-between' },
            el('div', {},
              el('div', { className: 'mono-label conf-text' }, `ACTIVE ACCOUNT · ${roleLabelOf(currentUser.role).toUpperCase()}`),
              el('strong', {}, `${currentUser.name} (${currentUser.email})`)),
            el('span', { className: 'stamp stamp-conf' }, currentUser.is_demo ? 'DEMO' : 'SAVED')),
          el('div', { className: 'btn-group' },
            el('button', { type: 'button', className: `btn btn-sm ${currentUser.role !== 'client' ? 'btn-emerald' : 'btn-subtle'}`, onClick: () => persistRoleChange('builder') }, 'Role: Agency / Team'),
            el('button', { type: 'button', className: `btn btn-sm ${currentUser.role === 'client' ? 'btn-sky' : 'btn-subtle'}`, onClick: () => persistRoleChange('client') }, 'Role: Client')),
          el('div', { className: 'btn-group' },
            el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => doDemoLogin('builder') }, 'Demo Builder'),
            el('button', { type: 'button', className: 'btn btn-sm btn-subtle', onClick: () => doDemoLogin('client') }, 'Demo Client'),
            el('button', { type: 'button', className: 'btn btn-sm btn-danger', onClick: doLogout }, 'Sign Out (Guest)')));
      } else {
        signedBox.classList.add('is-hidden');
        signedBox.replaceChildren();
      }
    }
    renderSavedProjectsPanel();
  }

  function openAuthModal(tab = 'signin') {
    activeTab = tab;
    setStatus('');
    renderTabs();
    updateAuthUI();
    if (currentUser) fetchUserSavedProjects();
    $('auth-modal')?.classList.add('is-open');
  }

  function closeAuthModal() {
    $('auth-modal')?.classList.remove('is-open');
  }

  function renderTabs() {
    const tIn = $('auth-tab-signin');
    const tUp = $('auth-tab-signup');
    const fIn = $('auth-signin-form');
    const fUp = $('auth-signup-form');
    if (tIn) tIn.className = `btn btn-sm ${activeTab === 'signin' ? 'btn-accent' : 'btn-subtle'}`;
    if (tUp) tUp.className = `btn btn-sm ${activeTab === 'signup' ? 'btn-accent' : 'btn-subtle'}`;
    if (fIn) fIn.classList.toggle('is-hidden', activeTab !== 'signin');
    if (fUp) fUp.classList.toggle('is-hidden', activeTab !== 'signup');
  }

  async function doDemoLogin(role) {
    setStatus(`Signing in as Demo ${role === 'client' ? 'Client' : 'Builder'}...`);
    const cfg = studio()?.getApiConfig?.();
    let user = null;
    let token = '';
    remoteProjectsCache = [];

    if (cfg?.online) {
      try {
        const res = await studio().apiFetch('/api/v1/auth/demo', { method: 'POST', body: { role } });
        token = res.token || '';
        user = res.user;
        remoteProjectsCache = Array.isArray(res.saved_projects) ? res.saved_projects : [];
      } catch { /* fallback local demo */ }
    }
    if (!user) {
      const spec = role === 'client' ? DEMO_CLIENT : DEMO_BUILDER;
      user = { id: spec.id, name: spec.name, email: spec.email, role: spec.role, role_label: spec.role_label, is_demo: true };
      token = `local_demo_${role}`;
    }
    saveSession(token, user);
    closeAuthModal();
    if (cfg?.online && studio()?.refreshFromBackend) {
      try { await studio().refreshFromBackend(); } catch { /* ignore */ }
    }
    studio()?.selectDesk?.(0);
    studio()?.toast?.(`SIGNED IN: ${user.name.toUpperCase()} (${roleLabelOf(user.role).toUpperCase()})`, true);
  }

  async function doLogin(e) {
    e.preventDefault();
    const email = ($('auth-login-email')?.value || '').trim().toLowerCase();
    const password = $('auth-login-password')?.value || '';
    if (!email || !password) { setStatus('Please enter email and password.', true); return; }

    setStatus('Signing in...');
    const cfg = studio()?.getApiConfig?.();
    if (cfg?.online) {
      try {
        const res = await studio().apiFetch('/api/v1/auth/login', { method: 'POST', body: { email, password } });
        remoteProjectsCache = Array.isArray(res.saved_projects) ? res.saved_projects : [];
        saveSession(res.token, res.user);
        closeAuthModal();
        if (studio()?.refreshFromBackend) { try { await studio().refreshFromBackend(); } catch { /* ignore */ } }
        studio()?.toast?.(`WELCOME BACK, ${res.user.name.toUpperCase()} (${res.saved_projects_count || 0} SAVED)`, true);
        return;
      } catch (err) {
        if (err.status === 401) { setStatus(err.message || 'Invalid email or password.', true); return; }
      }
    }
    const candidates = [DEMO_BUILDER, DEMO_CLIENT, ...getLocalUsers()];
    const hit = candidates.find((u) => u.email.toLowerCase() === email && u.password === password);
    if (!hit) { setStatus('Invalid email or password. Try a 1-click Demo button above.', true); return; }
    saveSession(`local_${Date.now()}`, { id: hit.id, name: hit.name, email: hit.email, role: hit.role, role_label: roleLabelOf(hit.role), is_demo: Boolean(hit.is_demo) });
    closeAuthModal();
    studio()?.toast?.(`SIGNED IN LOCALLY: ${hit.name.toUpperCase()}`, true);
  }

  async function doRegister(e) {
    e.preventDefault();
    const name = ($('auth-reg-name')?.value || '').trim();
    const email = ($('auth-reg-email')?.value || '').trim().toLowerCase();
    const password = $('auth-reg-password')?.value || '';
    const role = $('auth-reg-role')?.value === 'client' ? 'client' : 'builder';
    if (name.length < 2) { setStatus('Please enter your name (at least 2 chars).', true); return; }
    if (!email.includes('@')) { setStatus('Please enter a valid email address.', true); return; }
    if (password.length < 6) { setStatus('Password must be at least 6 characters.', true); return; }

    setStatus('Creating account...');
    const cfg = studio()?.getApiConfig?.();
    if (cfg?.online) {
      try {
        const res = await studio().apiFetch('/api/v1/auth/register', { method: 'POST', body: { name, email, password, role } });
        remoteProjectsCache = Array.isArray(res.saved_projects) ? res.saved_projects : [];
        saveSession(res.token, res.user);
        closeAuthModal();
        if (studio()?.refreshFromBackend) { try { await studio().refreshFromBackend(); } catch { /* ignore */ } }
        studio()?.selectDesk?.(0);
        studio()?.toast?.(`ACCOUNT CREATED: ${res.user.name.toUpperCase()} (${roleLabelOf(role).toUpperCase()})`, true);
        return;
      } catch (err) {
        if (err.status === 409 || err.status === 422) { setStatus(err.message, true); return; }
      }
    }
    const list = getLocalUsers();
    if (list.some((u) => u.email.toLowerCase() === email)) {
      setStatus('An account with this email already exists locally. Please sign in.', true);
      return;
    }
    const user = { id: `local_u_${Date.now()}`, name, email, password, role, role_label: roleLabelOf(role), is_demo: false };
    list.push(user);
    saveLocalUsers(list);
    saveSession(`local_${Date.now()}`, { id: user.id, name, email, role, role_label: roleLabelOf(role), is_demo: false });
    closeAuthModal();
    studio()?.selectDesk?.(0);
    studio()?.toast?.(`ACCOUNT READY: ${name.toUpperCase()} (${roleLabelOf(role).toUpperCase()})`, true);
  }

  async function doLogout() {
    backupWorkspaceFor(currentUser);
    const cfg = studio()?.getApiConfig?.();
    const token = localStorage.getItem(TOKEN_KEY) || '';
    if (cfg?.online && token && !token.startsWith('local_')) {
      try { await studio().apiFetch('/api/v1/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    }
    remoteProjectsCache = [];
    saveSession('', null);
    studio()?.resetToFreshWorkspace?.();
    closeAuthModal();
    studio()?.toast?.('SIGNED OUT — FRESH GUEST WORKSPACE');
  }

  async function restoreSessionOnBoot() {
    const token = localStorage.getItem(TOKEN_KEY) || '';
    if (currentUser) {
      restoreLocalWorkspaceFor(currentUser);
      dispatchRoleForUser(currentUser);
    }
    if (!token || token.startsWith('local_')) {
      updateAuthUI();
      return;
    }
    const cfg = studio()?.getApiConfig?.();
    if (cfg?.online) {
      try {
        const res = await studio().apiFetch('/api/v1/auth/me');
        if (res?.user) {
          remoteProjectsCache = Array.isArray(res.saved_projects) ? res.saved_projects : [];
          saveSession(token, res.user, res.user);
          return;
        }
      } catch (err) {
        if (err.status === 401) { saveSession('', null); return; }
      }
    }
    updateAuthUI();
  }

  function wireAuth() {
    $('auth-nav-btn')?.addEventListener('click', () => openAuthModal('signin'));
    $('auth-modal-close')?.addEventListener('click', closeAuthModal);
    $('auth-guest-btn')?.addEventListener('click', () => {
      closeAuthModal();
      studio()?.toast?.('CONTINUING WITHOUT LOGIN (GUEST MODE)');
    });
    $('auth-tab-signin')?.addEventListener('click', () => { activeTab = 'signin'; setStatus(''); renderTabs(); });
    $('auth-tab-signup')?.addEventListener('click', () => { activeTab = 'signup'; setStatus(''); renderTabs(); });
    $('auth-signin-form')?.addEventListener('submit', doLogin);
    $('auth-signup-form')?.addEventListener('submit', doRegister);
    $('auth-demo-builder-btn')?.addEventListener('click', () => doDemoLogin('builder'));
    $('auth-demo-client-btn')?.addEventListener('click', () => doDemoLogin('client'));
    $('hero-demo-builder-btn')?.addEventListener('click', () => doDemoLogin('builder'));
    $('hero-demo-client-btn')?.addEventListener('click', () => doDemoLogin('client'));
    $('hero-open-auth-btn')?.addEventListener('click', () => openAuthModal('signin'));
    $('auth-modal')?.addEventListener('click', (e) => { if (e.target.id === 'auth-modal') closeAuthModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAuthModal(); });

    // Auto-backup active user's workspace whenever projects re-render
    window.addEventListener('briefready:rendered', () => {
      if (currentUser) backupWorkspaceFor(currentUser);
    });
    // Sync role toggle clicks in Intake back to the signed-in account in TiDB!
    window.addEventListener('briefready:role-change', (ev) => {
      if (ev?.detail?.fromAuth || !currentUser) return;
      const target = ev.detail.role === 'client' ? 'client' : 'builder';
      if (target !== currentUser.role) persistRoleChange(target);
    });

    restoreSessionOnBoot();
  }

  window.addEventListener('briefready:ready', wireAuth);
})();
