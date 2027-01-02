import { THEMES, TROPHIES } from './trophies.js';
import { LANGS, translateDom, translate, detectLang } from './i18n.js';


(() => {
  'use strict';

  /* the last uncaught error stays in this tab: it makes a broken boot diagnosable */
  window.addEventListener('error', (e) => {
    try { sessionStorage.setItem('cadence.lastError', (e.message || 'error') + ' @' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0)); } catch {}
  });
  window.addEventListener('unhandledrejection', (e) => {
    try { sessionStorage.setItem('cadence.lastError', 'rejection: ' + String((e.reason && (e.reason.stack || e.reason.message)) || e.reason)); } catch {}
  });

  const $ = (s) => document.querySelector(s);
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- language (English is the source: see js/i18n.js) ---------- */
  let lang = 'en';

  /* ---------- projects ---------- */
  // 16-colour palette: 8 hues for projects + 8 tones (dark / light neutrals and ramps)
  // picked so pixel art can be shaded. Measured with CIEDE2000: closest pair 10.6
  // (plum/rose, already in the original 8); every other pair is further apart.
  const PALETTE = [
    { id: 'teal',   name: 'Teal',   color: '#2f7d6b' },
    { id: 'ochre',  name: 'Ochre',  color: '#c08a2e' },
    { id: 'plum',   name: 'Plum',   color: '#8a5a8f' },
    { id: 'blue',   name: 'Blue',   color: '#3f6fa8' },
    { id: 'brick',  name: 'Brick',  color: '#b5523f' },
    { id: 'olive',  name: 'Olive',  color: '#5f8a3a' },
    { id: 'rose',   name: 'Rose',   color: '#a35d7a' },
    { id: 'smoke',  name: 'Smoke',  color: '#8b8578' },
    { id: 'steel',  name: 'Steel',  color: '#3e92be' },
    { id: 'cocoa',  name: 'Cocoa',  color: '#77552e' },
    { id: 'sand',   name: 'Sand',   color: '#cfaa7f' },
    { id: 'ink',    name: 'Ink',    color: '#302f2d' },
    { id: 'bone',   name: 'Bone',   color: '#e4ddcd' },
    { id: 'sage',   name: 'Sage',   color: '#9cc598' },
    { id: 'sky',    name: 'Sky',    color: '#7eb0db' },
    { id: 'violet', name: 'Violet', color: '#513ab9' },
  ];
  const palColor = (id) => (PALETTE.find((p) => p.id === id) || PALETTE[7]).color;
  const DEFAULT_COLOR = palColor('smoke');
  const hexToRgb = (h) => { const s = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
  const nearestPaletteColor = (hex) => {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return DEFAULT_COLOR;
    const [r, g, b] = hexToRgb(hex);
    let best = PALETTE[0], bd = Infinity;
    PALETTE.forEach((p) => {
      const [pr, pg, pb] = hexToRgb(p.color);
      const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
      if (d < bd) { bd = d; best = p; }
    });
    return best.color;
  };
  const proj = (id) => S.projects.find((p) => p.id === id) || S.projects[0];

  /* a session slice names a task by id when it has one; older slices only carry the title,
     so fall back to the current task whose name matches, and the totals stay on the task id */
  const taskOf = (o) => {
    if (!o) return null;
    if (o.taskId != null) {
      const t = S.tasks.find((x) => x.id === o.taskId);
      if (t) return t;
    }
    if (o.taskTitle) {
      const n = cubyNorm(o.taskTitle);
      const t = S.tasks.find((x) => cubyNorm(x.title) === n);
      if (t) return t;
    }
    return null;
  };

  /* ---------- dates ---------- */
  const dayStart = (offset = 0) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d.getTime();
  };
  const dayKey = (ts) => {
    const d = new Date(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const isToday = (ts) => dayKey(ts) === dayKey(Date.now());

  /* ---------- storage: IndexedDB, local-first (SPEC §9) ---------- */
  const DB_NAME = 'cadence';
  const DB_VERSION = 3;
  let db = null;

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('no-indexeddb'));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
        if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('keys')) d.createObjectStore('keys');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  const store = (name, mode) => db.transaction(name, mode).objectStore(name);
  const idbGet = (name, key) => new Promise((resolve) => {
    try { const r = store(name, 'readonly').get(key); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(null); } catch { resolve(null); }
  });
  const idbAll = (name) => new Promise((resolve) => {
    try { const r = store(name, 'readonly').getAll(); r.onsuccess = () => resolve(r.result || []); r.onerror = () => resolve([]); } catch { resolve([]); }
  });
  const idbPut = (name, value, key) => new Promise((resolve) => {
    try { const os = store(name, 'readwrite'); const r = key === undefined ? os.put(value) : os.put(value, key); r.onsuccess = () => resolve(true); r.onerror = () => resolve(false); } catch { resolve(false); }
  });
  const idbDel = (name, key) => new Promise((resolve) => {
    try { const r = store(name, 'readwrite').delete(key); r.onsuccess = () => resolve(true); r.onerror = () => resolve(false); } catch { resolve(false); }
  });
  const idbClear = (name) => new Promise((resolve) => {
    try { const r = store(name, 'readwrite').clear(); r.onsuccess = () => resolve(true); r.onerror = () => resolve(false); } catch { resolve(false); }
  });

  const emptyState = () => ({
    settings: { focus: 25, short: 5, long: 15, cycles: 4, autoBreak: false, autoFocus: false, overflowOn: true, sound: true, gamification: true, shareCounts: false, lang: '' },
    quest: null,
    filled: {},
    projects: [{ id: 'none', name: 'No project', color: palColor('smoke'), locked: true }],
    tasks: [],
    activeTaskId: null,
    sessions: [],
    breaks: [],
    cycle: 0,
    arranged: false,
    ui: { theme: 'light', accent: 'brick', trophyTheme: 'all', cubePeriod: 'day', timeTab: 'projects', timeRange: 'week' },
  });

  let S = emptyState();

  /* the meta document is everything except the session log */
  const storedSessions = new Map();
  const metaOf = () => { const { sessions, ...rest } = S; return rest; };
  let saveQueued = null;
  let hydrated = false;
  function saveNow() {
    if (follower) return Promise.resolve();
    if (!db || !hydrated) return Promise.resolve();
    const jobs = [idbPut('meta', metaOf(), 'state')];
    const seen = new Set();
    for (const s of S.sessions) {
      seen.add(s.id);
      const json = JSON.stringify(s);
      if (storedSessions.get(s.id) !== json) { storedSessions.set(s.id, json); jobs.push(idbPut('sessions', s)); }
    }
    for (const id of [...storedSessions.keys()]) {
      if (!seen.has(id)) { storedSessions.delete(id); jobs.push(idbDel('sessions', id)); }
    }
    return Promise.all(jobs).then((r) => {
      if (chan) chan.postMessage({ t: 'state', at: Date.now() });
      return r;
    });
  }
  const save = () => {
    if (follower) return;
    if (saveQueued) return;
    saveQueued = setTimeout(() => { saveQueued = null; saveNow(); }, 120);
  };
  const flushSave = () => { if (saveQueued) { clearTimeout(saveQueued); saveQueued = null; } saveNow(); };

  /* ---------- one live instance at a time ----------
     The installed app and a browser tab share the same IndexedDB: if both ran the timer
     they would record every focus twice. A Web Lock picks a single leader; the other
     window becomes read-only and simply mirrors what the leader writes. */
  let follower = false;
  let chan = ('BroadcastChannel' in window) ? new BroadcastChannel('cadence-sync') : null;

  async function leadership() {
    if (!('locks' in navigator)) return true;
    // a reload asks for the lock while the page it replaces is still letting go of it:
    // without a few retries the new page could find it taken and stay read-only
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const got = await new Promise((resolve) => {
        navigator.locks.request('cadence-leader', { ifAvailable: true }, (lock) => {
          if (!lock) { resolve(false); return; }
          resolve(true);
          return new Promise(() => {});   // hold the lock for the life of the page
        });
      });
      if (got) return true;
      await new Promise((r) => setTimeout(r, 150));
    }
    return false;
  }

  function becomeFollower() {
    follower = true;
    stopLoop();
    document.body.classList.add('is-follower');
    const bar = $('#followerBar');
    if (bar) bar.hidden = false;
    const reload = $('#followerReload');
    if (reload) reload.addEventListener('click', () => location.reload());
    if (chan) chan.onmessage = () => { syncFollower(); };
    window.addEventListener('focus', syncFollower);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) syncFollower(); });
    // keep the countdown moving from the leader's timestamps
    window.setInterval(() => {
      const r = S.runtime;
      if (r && r.status === 'running' && typeof r.endsAt === 'number') {
        remainingMs = Math.max(0, r.endsAt - Date.now());
        renderTimer();
      }
    }, 500);
    syncFollower();
    // the window that holds the lock may close, crash or be discarded: this one then takes
    // the lead again by reloading itself, instead of staying read-only for ever
    window.setInterval(() => {
      if (!('locks' in navigator)) return;
      navigator.locks.request('cadence-leader', { ifAvailable: true }, (lock) => {
        if (lock) location.reload();
        return undefined;
      });
    }, 3000);
  }

  async function syncFollower() {
    if (!follower || !db) return;
    try {
      const meta = await idbGet('meta', 'state');
      const rows = await idbAll('sessions');
      if (meta) {
        S = {
          ...S,
          ...meta,
          settings: { ...S.settings, ...(meta.settings || {}) },
          ui: { ...S.ui, ...(meta.ui || {}) },
          projects: Array.isArray(meta.projects) && meta.projects.length ? meta.projects : S.projects,
          tasks: Array.isArray(meta.tasks) ? meta.tasks : [],
          filled: meta.filled && typeof meta.filled === 'object' ? meta.filled : {},
        };
      }
      S.sessions = rows.sort((a, b) => a.ts - b.ts);

      const r = S.runtime;
      const m = r && ['focus', 'short', 'long'].includes(r.mode) ? r.mode : 'focus';
      mode = m;
      elapsedMs = r ? (r.elapsedMs || 0) : 0;
      if (r && r.status === 'running' && typeof r.endsAt === 'number' && r.endsAt > Date.now()) {
        status = 'running';
        remainingMs = r.endsAt - Date.now();
      } else if (r && r.status === 'paused') {
        status = 'paused';
        remainingMs = typeof r.remainingMs === 'number' ? r.remainingMs : durationMs(mode);
      } else if (r && r.status === 'overflow') {
        status = 'overflow';
        overflowMs = r.overflowMs || 0;
      } else {
        status = 'idle';
        remainingMs = durationMs(mode);
      }
      focusParts = Array.isArray(r && r.parts) ? r.parts.slice() : [];
      partMs = (r && r.partMs) || 0;
      partTaskId = r && r.partTaskId !== undefined ? r.partTaskId : (S.activeTaskId || null);
      S.cycle = S.cycle || 0;
      panelsDirty = true;
      render();
    } catch {}
  }

  async function hydrate() {
    try { db = await openDb(); } catch { db = null; }
    if (!db) { hydrated = true; return; }
    const meta = await idbGet('meta', 'state');
    const rows = await idbAll('sessions');
    if (meta) {
      S = {
        ...S,
        ...meta,
        settings: { ...S.settings, ...(meta.settings || {}) },
        ui: { ...S.ui, ...(meta.ui || {}) },
        projects: Array.isArray(meta.projects) && meta.projects.length ? meta.projects : S.projects,
        tasks: Array.isArray(meta.tasks) ? meta.tasks : [],
        filled: meta.filled && typeof meta.filled === 'object' ? meta.filled : {},
      };
    }
    S.sessions = rows.sort((a, b) => a.ts - b.ts);
    if (!Array.isArray(S.breaks)) S.breaks = [];
    rows.forEach((r) => storedSessions.set(r.id, JSON.stringify(r)));
    // a task that is both over plan and planned again: the over-plan blocks fold back
    // into the plan (spent = done against the plan, over = beyond it)
    let folded = false;
    S.tasks.forEach((t) => {
      while ((t.over || 0) > 0 && (t.estimate || 0) > 0) {
        t.over -= 1;
        t.spent = (t.spent || 0) + 1;
        t.estimate -= 1;
        folded = true;
      }
    });
    if (repairOrphanProjects() || folded) save();
  }

  /* a focus started with no task kept the title of the task that became active later but
     stayed on “No project”: when the task is unambiguous, adopt its project */
  function repairOrphanProjects() {
    let changed = false;
    S.sessions.forEach((s) => {
      if (!s.taskTitle) return;
      const known = S.projects.find((x) => x.id === s.projectId);
      if (known && known.id !== 'none') return;
      if (Array.isArray(s.parts) && s.parts.some((q) => q.projectId && q.projectId !== 'none')) return;
      const owners = Array.from(new Set(
        S.tasks
          .filter((t) => t.title === s.taskTitle && t.projectId && t.projectId !== 'none')
          .map((t) => t.projectId)
      ));
      if (owners.length !== 1) return;
      const target = S.projects.find((x) => x.id === owners[0]);
      if (!target) return;
      s.projectId = target.id;
      s.color = target.color;
      changed = true;
    });
    return changed;
  }
  const markHydrated = () => { hydrated = true; };

  /* ---------- demo data (Settings → Load demo data) ---------- */
  const demoState = () => {
    const demoProjects = [
      { id: 'none',   name: 'No project', color: palColor('smoke'), locked: true },
      { id: 'wispr',  name: 'Wispr',      color: palColor('teal') },
      { id: 'blogr',  name: 'Blogr',      color: palColor('ochre') },
      { id: 'slonto', name: 'Slonto',     color: palColor('plum') },
      { id: 'jardin', name: 'Jardin',     color: palColor('sage') },
      { id: 'phage',  name: 'Phage',      color: palColor('olive') },
    ];
    const colorOf = (id) => (demoProjects.find((p) => p.id === id) || demoProjects[0]).color;
    let n = 0;
    const s = (off, projectId, overflowMin = 0) => {
      const d = new Date(dayStart(off));
      d.setHours(9 + (n % 7), (n * 7) % 50, 0, 0);
      n++;
      return {
        id: 'demo' + n + '-' + projectId,
        ts: d.getTime(),
        projectId,
        color: colorOf(projectId),
        taskTitle: null,
        seconds: 1500,
        minutes: 25,
        overflowSeconds: overflowMin * 60,
        overflowMin,
        partial: false,
      };
    };
    const sessions = [
      s(-6, 'wispr'), s(-6, 'blogr'), s(-6, 'jardin'),
      s(-5, 'wispr'), s(-5, 'wispr'), s(-5, 'blogr'), s(-5, 'none'), s(-5, 'jardin'), s(-5, 'jardin'), s(-5, 'jardin'),
      s(-4, 'slonto'), s(-4, 'phage'),
      s(-3, 'wispr'), s(-3, 'wispr'), s(-3, 'none'), s(-3, 'jardin'), s(-3, 'jardin'), s(-3, 'jardin'), s(-3, 'phage'),
      s(-1, 'wispr'), s(-1, 'blogr'), s(-1, 'blogr'), s(-1, 'slonto'), s(-1, 'wispr'), s(-1, 'jardin'), s(-1, 'phage'),
      s(0, 'wispr'), s(0, 'blogr', 12), s(0, 'wispr'),
    ];
    return {
      settings: { focus: 25, short: 5, long: 15, cycles: 4, autoBreak: false, autoFocus: false, overflowOn: true, sound: true, gamification: true, shareCounts: false },
      quest: 'cat',
      filled: { sprout: 11, cat: 10 },
      projects: demoProjects,
      tasks: [
        { id: 1, title: 'Draft the V1 spec', estimate: 2, done: false, projectId: 'wispr' },
        { id: 2, title: 'Review the pull request', estimate: 1, done: false, projectId: 'blogr' },
        { id: 3, title: 'Write release notes', estimate: 1, done: false, projectId: 'none' },
      ],
      activeTaskId: 1,
      sessions,
      cycle: 0,
      arranged: false,
      ui: { theme: 'light', accent: 'brick', trophyTheme: 'all' },
    };
  };

  /* ---------- runtime ---------- */
  let mode = 'focus';              // focus | short | long
  let status = 'idle';             // idle | running | paused | overflow
  let remainingMs = S.settings.focus * 60000;
  let elapsedMs = 0;
  let overflowMs = 0;
  let lastTick = 0;
  let speed = Number(new URLSearchParams(location.search).get('speed')) > 1 ? Number(new URLSearchParams(location.search).get('speed')) : 1;
  let overflowSessionId = null;
  let breakStartedAt = 0;        // wall ms when the current break really started running
  let pendingDrop = null;
  let panelsDirty = true;
  let animateCubes = false;
  let pileSettleAnim = false;   // true only for the re-simulation right after a cube landed
  let lastCubeSig = '';
  let lastPileBox = { w: 0, h: 0 };
  let newProjColor = PALETTE[0].color;
  const DROP_FLIGHT = 1700;   // ms: the cube's trip from the focus bar to the tray
  let lastPilePos = new Map();   // cube id -> last drawn position, so a reshuffle falls instead of jumping
  let newTaskProject = 'none';   // project chosen in the add-task form
  let newTaskColor = null;       // colour picked for a project created from that form
  let fillSig = '';
  let fillAnimating = false;
  let collapseTopOrigin = null;
  const FILL_CUBES = { focus: 10, short: 5, long: 5 };
  // time attribution inside the running focus block: [{ taskId, ms }] + the current slice
  let focusParts = [];
  let lastSliceSave = 0;
  let lastBlockSlices = null;   // slices of the last finished focus (colours during overflow)
  let partTaskId = null;
  let partMs = 0;

  const durationMs = (m) => S.settings[m] * 60000;

  /* ---------- derived data ---------- */
  const todaySessions = () => S.sessions.filter((s) => isToday(s.ts));
  const sessionSeconds = (s) => {
    const base = s.seconds != null ? s.seconds : (s.minutes || 0) * 60;
    const over = s.overflowSeconds != null ? s.overflowSeconds : (s.overflowMin || 0) * 60;
    return base + over;
  };
  const todayMinutes = () => Math.round(todaySessions().reduce((a, s) => a + sessionSeconds(s), 0) / 60);

  function streak() {
    let n = 0;
    for (let i = 0; i < 60; i++) {
      const k = dayKey(dayStart(-i));
      const has = S.sessions.some((s) => dayKey(s.ts) === k && !s.partial);
      if (has) { n++; continue; }
      if (i === 0) continue;
      break;
    }
    return n;
  }

  const fmtDur = (sec) => {
    const s = Math.max(1, Math.round(sec));
    if (s < 60) return s + ' s';
    const m = Math.round(s / 60);
    if (m < 60) return m + ' min';
    return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0');
  };

  /* the cubes of one set of sessions: one solid cube per finished focus block, one pale
     cube per 25 minutes of overflow */
  function buildCubes(sessions) {
    const out = [];
    sessions
      .filter((s) => !s.partial)
      .sort((a, b) => a.ts - b.ts)
      .forEach((s) => {
        const p = proj(s.projectId);
        const color = s.color || p.color;
        const baseSec = s.seconds != null ? s.seconds : (s.minutes || 25) * 60;
        const split = Array.isArray(s.parts) && s.parts.length > 1
          ? ' · ' + s.parts
            .slice()
            .sort((a, b) => b.seconds - a.seconds)
            .map((q) => `${Math.max(1, Math.round(q.seconds / 60))} min ${q.taskTitle || 'no task'}`)
            .join(' · ')
          : '';
        const task = split || (s.taskTitle ? ' · ' + s.taskTitle : '');
        const when = new Date(s.ts);
        const stamp = String(when.getFullYear()) + '/'
          + String(when.getMonth() + 1).padStart(2, '0') + '/' + String(when.getDate()).padStart(2, '0');
        out.push({
          id: s.id, projectId: s.projectId, color, pale: false, seconds: baseSec,
          tip: `${stamp} · ${p.name} · ${fmtDur(baseSec)}${task}`,
        });
        let remaining = s.overflowSeconds != null ? s.overflowSeconds : (s.overflowMin || 0) * 60;
        let i = 0;
        while (remaining > 0) {
          const block = Math.min(25 * 60, remaining);
          out.push({
            id: s.id + '-ov' + i, projectId: s.projectId, color, pale: true, seconds: block,
            tip: `${stamp} · ${p.name} · ${fmtDur(block)} overflow${task}`,
          });
          remaining -= block;
          i++;
        }
      });
    return out;
  }

  /* which sessions the Cubes card shows */
  const CUBE_PERIODS = [
    { id: 'day', name: 'Today' },
    { id: 'month', name: 'This month' },
    { id: 'year', name: 'This year' },
    { id: 'all', name: 'All time' },
  ];
  const cubePeriod = () => (CUBE_PERIODS.some((p) => p.id === S.ui.cubePeriod) ? S.ui.cubePeriod : 'day');
  function periodSessions(period) {
    const now = new Date();
    if (period === 'month') {
      return S.sessions.filter((s) => {
        const d = new Date(s.ts);
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
      });
    }
    if (period === 'year') return S.sessions.filter((s) => new Date(s.ts).getFullYear() === now.getFullYear());
    if (period === 'all') return S.sessions;
    return todaySessions();
  }
  const cubesFor = (period) => buildCubes(periodSessions(period));
  const todayCubes = () => cubesFor('day');
  const periodMinutes = (period) => Math.round(periodSessions(period).reduce((a, s) => a + sessionSeconds(s), 0) / 60);
  const periodLabel = (mins) => (mins >= 60
    ? Math.floor(mins / 60) + 'h ' + String(mins % 60).padStart(2, '0') + 'm'
    : mins + ' min');

  const hash = (str) => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };
  const fmt = (ms) => {
    const total = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(total / 60), s = total % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  };
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* An imported backup is a file from outside: ids, colours and numbers are validated
     before they reach the DOM (escaped at the sink as well). */
  const COLOUR_RE = /^#[0-9a-fA-F]{6}$/;
  const safeColor = (c) => (COLOUR_RE.test(String(c || '')) ? String(c) : '#8b8578');
  const safeInt = (v, lo, hi, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };
  const safeId = (v) => String(v == null ? '' : v).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 40);
  const safeText = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
  const num = (v) => safeInt(v, -99999, 99999, 0);

  /* ---------- trophies (pixel art made of coloured cubes) ---------- */
  // Every pixel is a cube colour taken from the 16-colour palette; a trophy unlocks
  // when, for EACH colour in the drawing, the user has at least that many cubes.

  const lifetimeCubes = () => S.sessions.filter((s) => !s.partial).length;

  /* ---------- cube economy: one cube = one pixel, spent on the pinned quest ---------- */
  const trophy = (id) => TROPHIES.find((t) => t.id === id);
  const trophyCells = (t) => t.art.reduce((n, row) => n + [...row].filter((ch) => ch !== '.').length, 0);
  const spent = () => Object.values(S.filled || {}).reduce((a, b) => a + b, 0);
  const balance = () => Math.max(0, lifetimeCubes() - spent());
  const filledOf = (t) => Math.min(S.filled[t.id] || 0, trophyCells(t));
  function pourInto(t) {                       // spend every free cube on this drawing
    const need = trophyCells(t);
    let f = filledOf(t);
    while (balance() > 0 && f < need) { f++; S.filled[t.id] = f; }
    if (S.filled[t.id] === undefined) S.filled[t.id] = 0;
  }
  function pinTrophy(id) {
    S.quest = (S.quest === id) ? null : id;
    S.questAt = Date.now();
    if (S.quest) pourInto(trophy(S.quest));
    // the pin also goes to a synchronous copy: unpinning and reloading at once used to
    // bring the drawing back (the IndexedDB write was cut short by the reload)
    try { localStorage.setItem('cadence.quest', JSON.stringify({ at: S.questAt, q: S.quest })); } catch {}
    save(); panelsDirty = true; render();
  }
  function spendOnQuest() {                    // a finished focus block feeds the pinned drawing
    if (!S.quest) return;
    const t = trophy(S.quest);
    if (!t) return;
    const need = trophyCells(t);
    if ((S.filled[t.id] || 0) < need) S.filled[t.id] = (S.filled[t.id] || 0) + 1;
    // a drawing just finished: the one good moment to say thank you (at most once a week)
    if ((S.filled[t.id] || 0) === need) window.setTimeout(() => maybeNudge('trophy:' + t.id, (NUDGE_L[lang] || NUDGE_L.en).trophy(t.name)), 3200);
  }
  function applyGamification() {
    document.querySelectorAll('[data-gamif]').forEach((el) => { el.hidden = !S.settings.gamification; });
  }

  function cubesByColour() {
    const out = {};
    const byHex = {};
    PALETTE.forEach((p) => { byHex[p.color.toLowerCase()] = p.id; });
    S.sessions.filter((s) => !s.partial).forEach((s) => {
      const hex = (proj(s.projectId).color || DEFAULT_COLOR).toLowerCase();
      const pid = byHex[hex];
      if (pid) out[pid] = (out[pid] || 0) + 1;
    });
    return out;
  }

  function trophyNeeds(t) {
    const need = {};
    t.art.forEach((row) => [...row].forEach((ch) => {
      if (ch === '.') return;
      const pid = t.map[ch];
      need[pid] = (need[pid] || 0) + 1;
    }));
    return need;
  }

  /* ---------- cube physics: a real 2D rigid-body heap, deterministic ----------
     Every cube is a free dynamic body (oriented 16 px square): the cubes are thrown
     onto the tray one after the other, they bounce like dice, roll, hit the cubes
     already there, wake them and can bring a stack down — nothing is pinned. The
     solver is a warm-started sequential-impulse solver (SAT contacts, restitution,
     Coulomb friction, angular inertia, gentle positional push-out) at 120 Hz. A
     resting cube sleeps on net displacement (0.9 px / 0.03 rad for 0.3 s) and wakes
     on a real impact (approach speed > 120 px/s, propagation upward through the
     stack). Everything is seeded from the cube ids: the same list always gives the
     same heap. Ported from _prototypes/focus-timer/cube-physics.html. */
  function simulatePile(cubes, fieldW, fieldH) {
    const SZ = 16, H = SZ / 2, PAD = 6, G = 2200, DT = 1 / 120, REST = 0.24, MU = 0.72;
    const SLOP = 0.5, CORRECT = 0.22, SLEEP_DIST = 0.9, SLEEP_ANGLE = 0.03, SLEEP_TIME = 0.3, WAKE_V = 120;
    const INV_M = 1, INV_I = 1 / ((SZ * SZ + SZ * SZ) / 12);   // m = 1, I = m(w²+h²)/12
    const floorY = fieldH - 2;
    const wallMin = PAD + H, wallMax = fieldW - PAD - H;
    if (wallMax <= wallMin) return [];
    // the throw zone: compact for a handful, one step of ten cubes, centred
    const zoneW = Math.max(SZ * 7, Math.min(fieldW - 2 * PAD, 560, Math.ceil(cubes.length / 10) * 10 * 8.5));
    const zoneX = Math.max(PAD, Math.round((fieldW - zoneW) / 2));
    const minX = Math.min(wallMax, zoneX + H), maxX = Math.max(minX + 1, Math.min(wallMax, zoneX + zoneW - H));

    const rng = (seed) => {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };
    const cornersOf = (b) => {
      const c = Math.cos(b.a), s = Math.sin(b.a);
      return [[-H, -H], [H, -H], [H, H], [-H, H]]
        .map(([dx, dy]) => ({ x: b.x + dx * c - dy * s, y: b.y + dx * s + dy * c }));
    };
    const inBox = (b, p) => {
      const c = Math.cos(b.a), s = Math.sin(b.a);
      const lx = (p.x - b.x) * c + (p.y - b.y) * s;
      const ly = -(p.x - b.x) * s + (p.y - b.y) * c;
      return Math.abs(lx) <= H && Math.abs(ly) <= H;
    };
    const support = (b, ux, uy) => {
      let best = null, bestD = -Infinity;
      for (const c of cornersOf(b)) { const d = c.x * ux + c.y * uy; if (d > bestD) { bestD = d; best = c; } }
      return best;
    };
    // SAT between two oriented squares; normal from a to b, contact points at corners
    const collide = (a, b) => {
      const ca = Math.cos(a.a), sa = Math.sin(a.a), cb = Math.cos(b.a), sb = Math.sin(b.a);
      const axes = [[ca, sa], [-sa, ca], [cb, sb], [-sb, cb]];
      const dx = b.x - a.x, dy = b.y - a.y;
      let minOv = Infinity, nx = 0, ny = 0;
      for (const [ax, ay] of axes) {
        const ra = H * (Math.abs(ca * ax + sa * ay) + Math.abs(-sa * ax + ca * ay));
        const rb = H * (Math.abs(cb * ax + sb * ay) + Math.abs(-sb * ax + cb * ay));
        const dist = dx * ax + dy * ay;
        const ov = ra + rb - Math.abs(dist);
        if (ov <= 0) return null;
        if (ov < minOv) { minOv = ov; const sgn = dist < 0 ? -1 : 1; nx = ax * sgn; ny = ay * sgn; }
      }
      const pts = [];
      for (const c of cornersOf(a)) if (inBox(b, c)) pts.push(c);
      for (const c of cornersOf(b)) if (inBox(a, c)) pts.push(c);
      if (!pts.length) {
        const pa = support(a, nx, ny), pb = support(b, -nx, -ny);
        pts.push({ x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 });
      }
      const out = [];
      for (const q of pts) if (!out.some((w) => Math.hypot(w.x - q.x, w.y - q.y) < 0.4)) out.push(q);
      return { nx, ny, depth: minOv, pts: out };
    };

    const bodies = [];
    let uidSeq = 0;
    let cache = new Map();

    // wake only on a real shock; waking climbs upward: the cubes resting on a woken
    // cube wake too (a stack falls as a block), nothing else does
    const wake = (b) => {
      if (!b.asleep) return;
      b.asleep = false; b.sleepT = 0; b.ax = b.x; b.ay = b.y; b.aa = b.a;
      const queue = [b];
      while (queue.length) {
        const cur = queue.pop();
        for (const o of bodies) {
          if (!o.asleep) continue;
          if (Math.abs(o.x - cur.x) > SZ * 1.6 || Math.abs(o.y - cur.y) > SZ * 1.6) continue;
          const h = collide(cur, o);          // normal from cur to o
          // exact touching gives zero overlap (no SAT hit): fall back on geometry
          const above = (h && h.ny < -0.5)
            || (!h && o.y < cur.y - SZ * 0.55 && o.y > cur.y - SZ * 1.45 && Math.abs(o.x - cur.x) < SZ * 0.8);
          if (above) { o.asleep = false; o.sleepT = 0; o.ax = o.x; o.ay = o.y; o.aa = o.a; queue.push(o); }
        }
      }
    };

    const step = (dt) => {
      // 1. integrate
      for (const b of bodies) {
        if (b.asleep) continue;
        b.vy += G * dt;
        b.vx *= 0.9993;
        b.w *= 0.997;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.a += b.w * dt;
        // kill the micro-chatter fast: under 20 px/s or 1 rad/s a cube is resting
        if (Math.abs(b.vx) < 20) b.vx *= 0.8;
        if (Math.abs(b.vy) < 20) b.vy *= 0.8;
        if (Math.abs(b.w) < 1) b.w *= 0.8;
      }

      // 2. contacts (stable key per corner / pair point, for the warm start)
      const contacts = [];
      for (const b of bodies) {
        if (b.asleep) continue;
        let fi = 0;
        for (const c of cornersOf(b)) {
          // normal from the cube toward the static world
          if (c.y > floorY) contacts.push({ key: b.uid + ':f' + fi, nx: 0, ny: 1, depth: c.y - floorY, p: c, a: b, b: null });
          if (c.x < wallMin) contacts.push({ key: b.uid + ':l' + fi, nx: -1, ny: 0, depth: wallMin - c.x, p: c, a: b, b: null });
          if (c.x > wallMax) contacts.push({ key: b.uid + ':r' + fi, nx: 1, ny: 0, depth: c.x - wallMax, p: c, a: b, b: null });
          fi++;
        }
      }
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          if (a.asleep && b.asleep) continue;
          if (Math.abs(a.x - b.x) > SZ * 1.55 || Math.abs(a.y - b.y) > SZ * 1.55) continue;
          const hit = collide(a, b);
          if (!hit) continue;
          for (let k = 0; k < hit.pts.length; k++) {
            contacts.push({ key: a.uid + '-' + b.uid + ':' + k, nx: hit.nx, ny: hit.ny, depth: hit.depth, p: hit.pts[k], a, b });
          }
        }
      }

      // 3. per-contact setup: restitution target, wake on impact speed, warm start
      for (const ct of contacts) {
        const A = ct.a, B = ct.b;
        const rAx = ct.p.x - A.x, rAy = ct.p.y - A.y;
        let rBx = 0, rBy = 0, vBx = 0, vBy = 0;
        if (B) { rBx = ct.p.x - B.x; rBy = ct.p.y - B.y; vBx = B.vx - B.w * rBy; vBy = B.vy + B.w * rBx; }
        const vAx = A.vx - A.w * rAy, vAy = A.vy + A.w * rAx;
        const vn0 = (vBx - vAx) * ct.nx + (vBy - vAy) * ct.ny;
        if (vn0 < -WAKE_V) wake(A);
        if (B && vn0 < -WAKE_V) wake(B);
        ct.e = vn0 < -70 ? REST : 0;
        ct.rAx = rAx; ct.rAy = rAy; ct.rBx = rBx; ct.rBy = rBy;
        ct.rnA = rAx * ct.ny - rAy * ct.nx;
        ct.rnB = B ? (rBx * ct.ny - rBy * ct.nx) : 0;
        ct.denom = INV_M + (B ? INV_M : 0) + INV_I * ct.rnA * ct.rnA + (B ? INV_I * ct.rnB * ct.rnB : 0);
        const old = cache.get(ct.key);
        ct.jn = old ? old.jn * 0.85 : 0;
        ct.jt = old ? old.jt * 0.85 : 0;
        const tx = -ct.ny, ty = ct.nx;
        const px = ct.nx * ct.jn + tx * ct.jt, py = ct.ny * ct.jn + ty * ct.jt;
        if (!A.asleep) { A.vx -= px * INV_M; A.vy -= py * INV_M; A.w -= (ct.rAx * py - ct.rAy * px) * INV_I; }
        if (B && !B.asleep) { B.vx += px * INV_M; B.vy += py * INV_M; B.w += (ct.rBx * py - ct.rBy * px) * INV_I; }
      }

      // 4. sequential impulses, accumulated and clamped (warm started)
      const iters = Math.min(48, 12 + Math.ceil(bodies.length / 5));
      for (let it = 0; it < iters; it++) {
        for (const ct of contacts) {
          const A = ct.a, B = ct.b;
          let vBx = 0, vBy = 0;
          if (B) { vBx = B.vx - B.w * ct.rBy; vBy = B.vy + B.w * ct.rBx; }
          const vAx = A.vx - A.w * ct.rAy, vAy = A.vy + A.w * ct.rAx;
          const rvx = vBx - vAx, rvy = vBy - vAy;
          const vn = rvx * ct.nx + rvy * ct.ny;
          let j = -(1 + ct.e) * vn / ct.denom;
          const newJn = Math.max(ct.jn + j, 0);
          j = newJn - ct.jn;
          ct.jn = newJn;
          if (j !== 0) {
            if (!A.asleep) { A.vx -= j * ct.nx * INV_M; A.vy -= j * ct.ny * INV_M; A.w -= ct.rnA * j * INV_I; }
            if (B && !B.asleep) { B.vx += j * ct.nx * INV_M; B.vy += j * ct.ny * INV_M; B.w += ct.rnB * j * INV_I; }
          }
          const tx = -ct.ny, ty = ct.nx;
          const vt = rvx * tx + rvy * ty;
          const rtA = ct.rAx * ty - ct.rAy * tx;
          const rtB = B ? (ct.rBx * ty - ct.rBy * tx) : 0;
          const denT = INV_M + (B ? INV_M : 0) + INV_I * rtA * rtA + (B ? INV_I * rtB * rtB : 0);
          let jt = -vt / denT;
          const maxF = MU * ct.jn;
          const newJt = Math.max(-maxF, Math.min(maxF, ct.jt + jt));
          jt = newJt - ct.jt;
          ct.jt = newJt;
          if (jt !== 0) {
            if (!A.asleep) { A.vx -= jt * tx * INV_M; A.vy -= jt * ty * INV_M; A.w -= rtA * jt * INV_I; }
            if (B && !B.asleep) { B.vx += jt * tx * INV_M; B.vy += jt * ty * INV_M; B.w += rtB * jt * INV_I; }
          }
        }
      }
      const next = new Map();
      for (const ct of contacts) next.set(ct.key, { jn: ct.jn, jt: ct.jt });
      cache = next;

      // 5. gentle positional push-out (never adds speed: a bias inside the impulse loop
      // multiplies per iteration and the cube flies out at 1e300)
      for (const ct of contacts) {
        const d = Math.max(ct.depth - SLOP, 0) * CORRECT;
        if (d <= 0) continue;
        const A = ct.a, B = ct.b;
        const nA = A.asleep ? 0 : 1, nB = (B && !B.asleep) ? 1 : 0;
        const total = nA + nB;
        if (!total) continue;
        if (nA) { A.x -= ct.nx * d * (nA / total); A.y -= ct.ny * d * (nA / total); }
        if (nB) { B.x += ct.nx * d * (nB / total); B.y += ct.ny * d * (nB / total); }
      }
      // nothing may sink in the floor
      for (const b of bodies) {
        let deep = 0;
        for (const c of cornersOf(b)) deep = Math.max(deep, c.y - floorY);
        if (deep > 0.05) { b.y -= deep; if (deep > 1) wake(b); }
      }
      // 6. sleep on NET displacement (the solver oscillates around a fixed point)
      for (const b of bodies) {
        if (b.asleep) continue;
        const dx = b.x - b.ax, dy = b.y - b.ay;
        if (dx * dx + dy * dy > SLEEP_DIST * SLEEP_DIST || Math.abs(b.a - b.aa) > SLEEP_ANGLE) {
          b.ax = b.x; b.ay = b.y; b.aa = b.a; b.sleepT = 0;
        } else {
          b.sleepT += dt;
          if (b.sleepT > SLEEP_TIME) {
            b.asleep = true; b.vx = 0; b.vy = 0; b.w = 0;
            b.x = b.ax; b.y = b.ay; b.a = b.aa;
          }
        }
      }
      // keep them in the tray
      for (const b of bodies) {
        if (b.x < wallMin - SZ) { b.x = wallMin - SZ + 1; b.vx = Math.abs(b.vx) * 0.3; }
        if (b.x > wallMax + SZ) { b.x = wallMax + SZ - 1; b.vx = -Math.abs(b.vx) * 0.3; }
      }
    };

    const GAP = 0.14;                       // simulated time between two throws
    const drop = (cube) => {
      const rnd = rng(hash(cube.id));
      bodies.push({
        uid: ++uidSeq, cubeId: cube.id,
        x: minX + rnd() * (maxX - minX),
        y: -H - rnd() * 30,
        a: (rnd() - 0.5) * 1.3,
        vx: (rnd() - 0.5) * 130,
        vy: 0,
        w: (rnd() - 0.5) * 9,
        asleep: false, sleepT: 0, ax: 0, ay: 0, aa: 0,
      });
      const b = bodies[bodies.length - 1];
      b.ax = b.x; b.ay = b.y; b.aa = b.a;
    };
    let next = 0, t = 0;
    const cap = cubes.length * GAP + 9;     // settle budget after the last throw
    while (t < cap) {
      while (next < cubes.length && t >= next * GAP) { drop(cubes[next]); next++; }
      if (next >= cubes.length && !bodies.some((b) => !b.asleep)) break;
      step(DT);
      t += DT;
    }

    const out = [];
    for (const b of bodies) {
      if (Math.abs(b.w) < 0.06) b.w = 0;
      if (b.y - H < 0) continue;               // taller than the tray: that cube stays out
      const deg = (b.a * 180) / Math.PI;
      const r = ((((deg + 45) % 90) + 90) % 90) - 45;   // a square repeats every 90°
      out.push({ id: b.cubeId, x: b.x - H, y: b.y - H, r });
    }
    return out;
  }

  /* how many cubes the tray can visibly hold at this size */
  function pileCapacity(w, h) {
    const cols = Math.max(1, Math.floor(Math.min(w - 2 * 6, 640) / 17));
    const rows = Math.max(1, Math.floor((h - 4) / 17));
    return Math.min(240, Math.max(12, cols * rows));
  }

  /* ---------- sound / notify ---------- */
  function beep() {
    if (!S.settings.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = 620;
      g.gain.setValueAtTime(0.0001, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, ac.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.9);
      o.connect(g).connect(ac.destination);
      o.start(); o.stop(ac.currentTime + 1);
    } catch {}
  }
  function notify(title, body) {
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body, silent: !S.settings.sound });
      }
    } catch {}
  }

  /* ---------- recording ---------- */
  function activeTask() {
    return S.tasks.find((t) => t.id === S.activeTaskId) || null;
  }
  function activeProjectId() {
    const task = activeTask();
    return task ? (task.projectId || 'none') : 'none';
  }

  function recordFocus(seconds, partial) {
    const parts = takeFocusParts(seconds);
    let task = activeTask();
    let pid = activeProjectId();

    if (parts && parts.length) {
      // the task that took most of the block gives it its colour, title and estimate
      const dominant = parts.slice().sort((a, b) => b.seconds - a.seconds)[0];
      const domTask = S.tasks.find((x) => x.id === dominant.taskId) || null;
      if (domTask) {
        task = domTask;
        pid = dominant.projectId || 'none';
      }
    }

    const session = {
      id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      ts: Date.now(),
      // wall-clock start (the log shows from → to); older sessions derive it from ts − seconds
      startedAt: Date.now() - Math.round(seconds * 1000),
      projectId: pid,
      color: proj(pid).color,
      taskTitle: task ? task.title : null,
      seconds: Math.max(1, Math.round(seconds)),
      minutes: Math.max(1, Math.round(seconds / 60)),
      overflowSeconds: 0,
      overflowMin: 0,
      partial: !!partial,
    };
    if (parts && parts.length > 1) session.parts = parts;
    S.sessions.push(session);
    if (S.sessions.length === 1) requestPersist();
    if (!partial) {
      spendOnQuest();
      // the forecast is a TIME budget: every task absorbs the seconds it was really
      // worked, and each full focus block (settings.focus minutes) buys one planned block
      if (parts && parts.length) {
        parts.forEach((q) => chargeTaskTime(q.taskId, q.seconds));
      } else if (task) {
        chargeTaskTime(task.id, Math.round(seconds));
      }
      if (S.settings.shareCounts) queuePing(session);
      if (S.profile && S.profile.cardUrl) window.setTimeout(() => republishCard(drawScorecard('landscape')), 1200);
      if (syncCfg() && !follower) window.setTimeout(() => syncNow(), 1500);
    }
    save();
    panelsDirty = true;
    return session;
  }

  /* a finished block hands its seconds to each task it touched; every full focus block
     (S.settings.focus minutes) consumes one planned block, the remainder waits in bankMs.
     So a task planned for 2 focus blocks at 25 min is done after exactly 50 minutes of work. */
  function chargeTaskTime(taskId, seconds) {
    const t = S.tasks.find((x) => x.id === taskId);
    if (!t || !(seconds > 0)) return;
    const focusMs = durationMs('focus');
    t.updatedAt = Date.now();
    t.bankMs = (t.bankMs || 0) + Math.round(seconds * 1000);
    while (t.bankMs >= focusMs) {
      t.bankMs -= focusMs;
      t.spent = (t.spent || 0) + 1;
      if ((t.estimate || 0) > 0) t.estimate -= 1;
      else t.over = (t.over || 0) + 1;
    }
  }

  /* ---------- runtime persistence: a reload or a closed window keeps the count ---------- */
  if (!S.installId) S.installId = 'i' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  function persistRuntime() {
    // the task slices of a focus travel with the runtime: a reload mid-block keeps
    // every task's share (and the colour of the cubes already being filled)
    const slices = { parts: focusParts.slice(), partMs, partTaskId };
    const stamp = { origin: S.installId, updatedAt: Date.now() };
    if (status === 'running' && mode) {
      S.runtime = { mode, status, endsAt: Date.now() + remainingMs, elapsedMs, cycle: S.cycle || 0, overflowSessionId, ...slices, ...stamp };
    } else if (status === 'paused') {
      S.runtime = { mode, status, remainingMs, elapsedMs, cycle: S.cycle || 0, overflowSessionId, ...slices, ...stamp };
    } else if (status === 'overflow') {
      S.runtime = { mode, status, overflowMs, elapsedMs, overflowSessionId, cycle: S.cycle || 0, ...slices, ...stamp };
    } else {
      S.runtime = null;
    }
    S.runtimeAt = stamp.updatedAt;
    try { localStorage.setItem('cadence.rt', JSON.stringify({ at: S.runtimeAt, r: S.runtime })); } catch {}
    save();
  }

  function restoreRuntime() {
    const r = S.runtime;
    if (!r || !['focus', 'short', 'long'].includes(r.mode)) return;

    mode = r.mode;
    elapsedMs = r.elapsedMs || 0;
    S.cycle = S.cycle || 0;
    focusParts = Array.isArray(r.parts) ? r.parts.slice() : [];
    partMs = r.partMs || 0;
    partTaskId = r.partTaskId !== undefined ? r.partTaskId : (S.activeTaskId || null);

    if (r.status === 'running' && typeof r.endsAt === 'number') {
      const now = Date.now();
      if (now < r.endsAt) {
        remainingMs = r.endsAt - now;
        status = 'running';
        startLoop();
        return;
      }
      // the countdown finished while the app was closed: record the session, then break
      if (mode === 'focus') {
        const endedAt = r.endsAt;
        const session = recordFocus(durationMs('focus') / 1000, false);
        session.ts = endedAt;
        S.cycle = (S.cycle || 0) + 1;
        save();
        setMode(nextBreakMode());
        if (S.settings.autoBreak) start();
      } else {
        if (mode === 'long') S.cycle = 0;
        setMode('focus');
        if (S.settings.autoFocus) start();
      }
      return;
    }

    if (r.status === 'paused') {
      status = 'paused';
      remainingMs = typeof r.remainingMs === 'number' ? r.remainingMs : durationMs(mode);
      return;
    }

    if (r.status === 'overflow') {
      status = 'overflow';
      overflowSessionId = r.overflowSessionId || null;
      overflowMs = r.overflowMs || 0;
      startLoop();
      return;
    }

    S.runtime = null;
  }

  /* ---------- timer loop ---------- */
  function startLoop() {
    stopLoop();
    lastTick = Date.now();
    window.__t = setInterval(tick, 250);
  }
  function stopLoop() {
    if (window.__t) { clearInterval(window.__t); window.__t = null; }
  }

  function tick() {
    const now = Date.now();
    const dt = (now - lastTick) * speed;
    lastTick = now;

    if (status === 'running') {
      remainingMs -= dt;
      elapsedMs += dt;
      if (mode === 'focus') {
        partMs += dt;
        waterDue();
        if (now - lastSliceSave > 4000) { lastSliceSave = now; persistRuntime(); }
      }
      if (remainingMs <= 0) {
        const over = -remainingMs;
        remainingMs = 0;
        if (mode === 'focus') {
          overflowMs = over;
          onFocusZero();
        } else {
          recordBreak('done');
          onBreakZero();   // a break ends straight into focus — never into overflow
          return;
        }
      }
    } else if (status === 'overflow') {
      overflowMs += dt;
      elapsedMs += dt;
      if (overflowSessionId) {
        const sess = S.sessions.find((s) => s.id === overflowSessionId);
        if (sess) {
          const secs = Math.floor(overflowMs / 1000);
          const before = Math.ceil((sess.overflowSeconds || 0) / 1500);
          sess.overflowSeconds = Math.max(secs, sess.overflowSeconds || 0);
          sess.overflowMin = Math.floor(sess.overflowSeconds / 60);
          const after = Math.ceil((sess.overflowSeconds || 0) / 1500);
          if (after !== before) { panelsDirty = true; save(); }
        }
      }
    }
    render();
  }

  function onFocusZero() {
    if (mirrored) { endMirrored(); return; }
    beep();
    // remember the slices of the block that just ended so the column keeps its colours
    lastBlockSlices = focusParts.slice();
    if (partMs > 0) lastBlockSlices.push({ taskId: partTaskId, ms: partMs });
    const session = recordFocus(durationMs('focus') / 1000, false);
    S.cycle = (S.cycle || 0) + 1;
    pendingDrop = session.id;
    save();
    window.setTimeout(nudgeCubes, 2600);   // after the cube has landed, never over the drop

    if (S.settings.overflowOn) {
      status = 'overflow';
      overflowSessionId = session.id;
      persistRuntime();
      notify('Focus session done', 'Keep going as long as it flows, or take the break.');
      panelsDirty = true;
      render();
    } else {
      notify('Focus session done', 'Break time.');
      overflowSessionId = null;
      collapseTimeFill(true);
      setMode(nextBreakMode());
      if (S.settings.autoBreak) start();
    }
  }

  function onBreakZero() {
    if (mirrored) { endMirrored(); return; }
    beep();
    if (mode === 'long') { S.cycle = 0; save(); }
    notify(mode === 'long' ? 'Long break over' : 'Break over', 'Back to work when you are ready.');
    overflowSessionId = null;
    collapseTimeFill(false);
    setMode('focus');
    if (S.settings.autoFocus) start();
  }

  const nextBreakMode = () => (S.cycle > 0 && S.cycle % S.settings.cycles === 0 ? 'long' : 'short');

  function setMode(next) {
    // the dots count the focus blocks of the current group: leaving the long break —
    // finished, skipped or switched away — starts a fresh group of dots
    const leavingLong = mode === 'long' && next !== 'long';
    // leaving a break for another mode (clicking a tab, skipping…) closes its log row
    if (breakStartedAt && next !== mode) recordBreak('reset');
    breakStartedAt = 0;
    mode = next;
    if (leavingLong) S.cycle = 0;
    status = 'idle';
    remainingMs = durationMs(mode);
    elapsedMs = 0;
    overflowMs = 0;
    overflowSessionId = null;
    stopLoop();
    focusParts = [];
    partMs = 0;
    partTaskId = S.activeTaskId || null;
    persistRuntime();
    requestSync();
    render();
  }

  function start() {
    if (status === 'overflow') { leaveOverflow(); return; }
    if (status === 'idle' || status === 'paused') {
      if (status === 'idle') { focusParts = []; partMs = 0; partTaskId = S.activeTaskId || null; }
      if (mirrored) mirrored = false;
      if (mode !== 'focus' && !breakStartedAt) breakStartedAt = Date.now();
      status = 'running';
      startLoop();
      try {
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      } catch {}
    } else if (status === 'running') {
      status = 'paused';
      stopLoop();
    }
    persistRuntime();
    requestSync();
    render();
  }

  /* the task changed while a focus was running: the time so far stays with the old one */
  function switchFocusTask(nextId) {
    if (S.activeTaskId === nextId) return;
    if ((status === 'running' || status === 'paused') && mode === 'focus' && partMs > 0) {
      focusParts.push({ taskId: partTaskId, ms: partMs });
      partMs = 0;
    }
    S.activeTaskId = nextId;
    partTaskId = nextId;
    if (mode === 'focus' && (status === 'running' || status === 'paused')) persistRuntime();
  }

  /* close the slices of a finished (or left) block into per-task seconds */
  function takeFocusParts(seconds) {
    const list = focusParts.slice();
    if (partMs > 0) list.push({ taskId: partTaskId, ms: partMs });
    focusParts = [];
    partMs = 0;

    const total = list.reduce((a, p) => a + p.ms, 0);
    if (!total) return null;

    const merged = new Map();
    list.forEach((p) => merged.set(p.taskId, (merged.get(p.taskId) || 0) + p.ms));

    // a slice shorter than a minute is not a task of its own: it joins the dominant one,
    // so that the block keeps its full length and the attribution stays meaningful
    const MIN_SLICE_MS = 60000;
    const ranked = Array.from(merged.entries()).sort((a, b) => b[1] - a[1]);
    const kept = ranked.filter(([, ms], i) => i === 0 || ms >= MIN_SLICE_MS);
    const others = kept.slice(1).reduce((a, [, ms]) => a + ms, 0);
    const final = kept.map(([id, ms], i) => [id, i === 0 ? total - others : ms]);

    return final.map(([id, ms]) => {
      const t = S.tasks.find((x) => x.id === id) || null;
      return {
        taskId: id,
        taskTitle: t ? t.title : null,
        projectId: t ? (t.projectId || 'none') : 'none',
        seconds: Math.max(1, Math.round(seconds * (ms / total))),
      };
    });
  }

  // a break is an activity too: kind, start, active seconds, planned seconds, outcome.
  // Kept in S.breaks (never in S.sessions) so cubes, stats and trophies ignore it.
  function recordBreak(outcome) {
    if (mirrored || mode === 'focus') return;
    const active = Math.max(0, Math.round(elapsedMs / 1000));
    if (!breakStartedAt && active <= 0 && outcome !== 'done') return;   // never started
    const planned = Math.max(0, Math.round(durationMs(mode) / 1000));
    const b = {
      id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      kind: mode === 'long' ? 'long' : 'short',
      start: breakStartedAt || (Date.now() - active * 1000),
      seconds: outcome === 'done' ? planned : active,
      planned,
      ts: Date.now(),
      outcome: ['done', 'skipped', 'reset'].includes(outcome) ? outcome : 'done',
    };
    S.breaks.push(b);
    if (S.breaks.length > 5000) S.breaks.splice(0, S.breaks.length - 5000);
    breakStartedAt = 0;
    save();
    panelsDirty = true;
  }

  function leavePartial() {
    if ((status === 'running' || status === 'paused') && elapsedMs > 5000 && mode === 'focus') {
      recordFocus(elapsedMs / 1000, true);
    }
  }

  function leaveOverflow() {
    if (mode === 'focus' && overflowSessionId) {
      const sess = S.sessions.find((s) => s.id === overflowSessionId);
      if (sess) {
        sess.overflowSeconds = Math.max(Math.floor(overflowMs / 1000), sess.overflowSeconds || 0);
        sess.overflowMin = Math.floor(sess.overflowSeconds / 60);
        if (sess.overflowSeconds > 0 && !sess.overflowDropped) {
          sess.overflowDropped = true;
          pendingDrop = sess.id + '-ov0';
        }
        save();
      }
    }
    overflowSessionId = null;
    const wasFocus = mode === 'focus';
    if (wasFocus) collapseTimeFill(!!pendingDrop);
    setMode(wasFocus ? nextBreakMode() : 'focus');
    const auto = wasFocus ? S.settings.autoBreak : S.settings.autoFocus;
    if (auto) start();
  }

  function skip() {
    leavePartial();
    overflowSessionId = null;
    if (mode === 'focus') {
      setMode(nextBreakMode());
      if (S.settings.autoBreak) start();
    } else {
      recordBreak('skipped');
      setMode('focus');
      if (S.settings.autoFocus) start();
    }
  }

  function resetTimer() {
    leavePartial();
    if (mode !== 'focus') recordBreak('reset');
    overflowSessionId = null;
    setMode(mode);
  }

  function switchMode(next) {
    // a block that is running (or paused) is not dropped by a stray click on another
    // mode: pause it or press Reset first
    if (status !== 'idle') return;
    if (next === mode) return;
    overflowSessionId = null;
    setMode(next);
  }

  /* ---------- the timer column: one cube = a slice of the block ---------- */
  /* which project colour each cube of the fill column should wear: a cube is 1/n of
     the block, and takes the colour of the task that held most of that slice (no
     half-and-half cubes) */
  function fillCubeColors() {
    const n = FILL_CUBES[mode];
    if (mode !== 'focus') return null;

    const cubeMs = (durationMs(mode) || 1) / n;
    const segs = [];
    let t = 0;
    const push = (taskId, ms) => { if (ms > 0) { segs.push({ a: t, b: t + ms, taskId }); t += ms; } };
    if (status === 'overflow' && Array.isArray(lastBlockSlices) && lastBlockSlices.length) {
      lastBlockSlices.forEach((p) => push(p.taskId, p.ms));
    } else {
      focusParts.forEach((p) => push(p.taskId, p.ms));
      push(partTaskId, partMs);
    }

    // no colour for a cube whose slice has not started: it stays neutral until work lands in it
    const fallback = null;

    const out = [];
    for (let k = 0; k < n; k++) {
      const a = k * cubeMs, b = (k + 1) * cubeMs;
      const per = new Map();
      segs.forEach((s) => {
        const ov = Math.min(b, s.b) - Math.max(a, s.a);
        if (ov > 0) per.set(s.taskId, (per.get(s.taskId) || 0) + ov);
      });
      let best = null, bestMs = 0;
      per.forEach((ms, id) => { if (ms > bestMs) { bestMs = ms; best = id; } });
      const tt = best != null ? S.tasks.find((x) => x.id === best) : null;
      out.push(tt ? proj(tt.projectId || 'none').color : fallback);
    }
    return out;
  }

  function renderTimeFill() {
    const el = $('#timeFill');
    if (!el) return;
    if (!S.settings.gamification) { el.innerHTML = ''; fillSig = ''; return; }
    if (fillAnimating) return;

    const n = FILL_CUBES[mode];
    const sig = mode + ':' + n;
    if (sig !== fillSig) {
      fillSig = sig;
      el.dataset.mode = mode;
      el.classList.remove('is-collapsing');
      el.innerHTML = Array.from({ length: n }, (_, i) => `<i data-i="${i}"><b></b></i>`).join('');
    }

    const total = durationMs(mode) || 1;
    const done = status === 'idle' ? 0 : (status === 'overflow' ? 1 : Math.min(1, Math.max(0, 1 - remainingMs / total)));
    const pos = done * n;

    const colors = fillCubeColors();
    Array.from(el.children).forEach((c, i) => {
      const f = Math.max(0, Math.min(1, pos - i));
      c.style.setProperty('--f', f.toFixed(3));
      c.classList.toggle('is-next', f > 0 && f < 1);
      if (colors) {
        if (colors[i]) { c.style.setProperty('--fill', colors[i]); c.classList.remove('is-idle'); }
        else { c.style.removeProperty('--fill'); c.classList.add('is-idle'); }
      } else { c.style.removeProperty('--fill'); c.classList.remove('is-idle'); }
    });
  }

  /* the block is over: the column falls, top cube first, and the top one is the cube
     that leaves for the Cubes tray (releaseTop) */
  function collapseTimeFill(releaseTop) {
    const el = $('#timeFill');
    if (!el || el.hidden || !el.children.length || reducedMotion()) return;

    const kids = Array.from(el.children);
    const n = kids.length;
    const top = kids[n - 1];

    if (releaseTop) {
      const r = top.getBoundingClientRect();
      collapseTopOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      top.classList.add('is-gone');
    }

    kids.forEach((c, i) => {
      c.style.setProperty('--drop', (i * 17 + 4) + 'px');
      c.style.setProperty('--spin', (((i * 37) % 20) - 10) + 'deg');
      c.style.setProperty('--i', String(n - 1 - i));
    });
    el.classList.add('is-collapsing');
    fillAnimating = true;

    window.setTimeout(() => {
      fillAnimating = false;
      fillSig = '';
      renderTimer();
    }, 800);
  }

  /* ---------- render: timer ---------- */
  function renderTimer() {
    const clock = $('#clock');
    if (status === 'overflow') {
      clock.textContent = '+' + fmt(overflowMs);
      clock.classList.add('is-overflow');
    } else {
      clock.textContent = fmt(remainingMs);
      clock.classList.remove('is-overflow');
    }

    const tag = $('#clockTag');
    if (status === 'overflow') {
      tag.textContent = 'overflow · counted';
      tag.classList.add('is-overflow');
    } else {
      const names = { focus: 'focus', short: 'short break', long: 'long break' };
      tag.textContent = names[mode] + ' · ' + S.settings[mode] + ' min';
      tag.classList.remove('is-overflow');
    }

    const stateLine = $('#stateLine');
    stateLine.classList.toggle('is-overflow', status === 'overflow');
    const texts = {
      idle: { focus: 'Ready when you are.', short: 'Short break — step away from the screen.', long: 'Long break — you earned it.' },
      running: { focus: 'Focusing — stay on one thing.', short: 'Break — step away.', long: 'Long break — rest properly.' },
      paused: { focus: 'Paused.', short: 'Paused.', long: 'Paused.' },
      overflow: { focus: 'Session saved, overflow counted — keep going while it flows, or take the break.' },
    };
    stateLine.textContent = texts[status][mode];

    // Buddy the mascot: focusing (narrow eyes), break (asleep), done (hops 3 times)
    const mascotEl = $('#mascot');
    if (mascotEl && !mascotEl.classList.contains('m-grab')) {
      let mood = status === 'running' ? (mode === 'focus' ? 'focus' : 'break')
        : status === 'overflow' ? 'done'
          : 'idle';
      // asked a question on a break: Cuby wakes up to answer (no zzz while the panel is open)
      const cubyPanel = $('#cubyPanel');
      if (mood === 'break' && cubyPanel && !cubyPanel.hidden) mood = 'idle';
      mascotEl.setAttribute('class', 'mascot m-' + mood);
    }

    document.querySelectorAll('.mode').forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      const locked = status !== 'idle' || follower;
      b.disabled = locked;
      b.title = locked ? 'Pause or Reset the current block first' : '';
    });

    // the round, not the running total: S.cycle counts blocks since the last long break
    // (it used to fill all four dots as soon as four blocks had ever been done)
    const round = Math.max(1, S.settings.cycles || 4);
    const pos = (S.cycle || 0) % round;
    const done = mode === 'focus' ? pos : (pos === 0 ? round : pos);
    const dots = [];
    for (let i = 0; i < round; i++) {
      const cls = 'cycle-dot' + (i < done ? ' is-done' : '') + (mode === 'focus' && i === pos && status !== 'overflow' ? ' is-now' : '');
      dots.push('<span class="' + cls + '"></span>');
    }
    $('#cycles').innerHTML = dots.join('');

    const main = $('#btnMain');
    const labels = {
      idle: mode === 'focus' ? 'Start' : (mode === 'short' ? 'Start break' : 'Start long break'),
      running: 'Pause',
      paused: 'Resume',
      overflow: 'Take the break',
    };
    main.textContent = labels[status];

    const task = activeTask();
    const pNow = task ? proj(task.projectId || 'none') : null;
    const strip = $('#nowStrip');
    if (strip) strip.style.setProperty('--pc', pNow ? pNow.color : '#8b8578');
    const titleEl = $('#currentTask');
    titleEl.textContent = task ? task.title : 'Nothing yet — pick a task';
    titleEl.classList.toggle('is-none', !task);
    $('#currentProject').textContent = task ? pNow.name : 'No project';
    renderNowPips(task);

    renderTimeFill();
  }

  /* where the active task stands: pips = pomodoros spent / left, plus the ones past the plan */
  function renderNowPips(task) {
    const el = $('#nowCount');
    if (!el) return;
    if (!task) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;

    // live view: the bank plus the slices already worked in the running (or paused)
    // focus, so the countdown of planned focus blocks moves while the block is in progress
    const focusMs = durationMs('focus');
    let liveMs = Math.max(0, task.bankMs || 0);
    if (mode === 'focus') {
      focusParts.forEach((q) => { if (q.taskId === task.id) liveMs += q.ms; });
      if (partTaskId === task.id && (status === 'running' || status === 'paused')) liveMs += partMs;
    }
    // only what is recorded counts as done: the block in progress (or paused) is shown
    // as “x min in” towards the next cube, never as a finished cube — the tray has no
    // cube for it yet, and counting it made the strip jump ahead of the cubes
    const spentAll = task.spent || 0;
    const over = task.over || 0;
    const spent = Math.max(0, spentAll - over);   // blocks done inside the plan
    const left = task.estimate || 0;
    const total = spent + left;
    const bank = Math.min(liveMs, focusMs);
    const part = left > 0 && bank > 0 ? Math.min(1, bank / focusMs) : 0;

    // the pips follow the figures: spent (inside the plan), left (planned), then the
    // over-plan cubes in the fluo colour. The over ones are the rarest and the ones you
    // came to see, so they are kept first and the budget only trims what is left after.
    const BUDGET = 20;
    const nOver = Math.min(over, BUDGET);
    const nSpent = Math.min(spent, BUDGET - nOver);
    const nLeft = Math.min(left, BUDGET - nOver - nSpent);

    // two lines: the plan on one (done solid, left hollow), the over-plan cubes on the
    // second, grouped by packets of three so they can be counted at a glance
    const planned = [];
    for (let i = 0; i < nSpent; i++) planned.push('<b></b>');
    for (let i = 0; i < nLeft; i++) {
      planned.push(i === 0 && part ? `<b class="off is-part" style="--b:${part.toFixed(3)}"></b>` : '<b class="off"></b>');
    }
    const chunk = (arr) => {
      const out = [];
      for (let g = 0; g < arr.length; g += 3) out.push('<span class="pip-grp">' + arr.slice(g, g + 3).join('') + '</span>');
      return out.join('');
    };
    const overGroups = [];
    for (let g = 0; g < nOver; g += 3) {
      const n = Math.min(3, nOver - g);
      overGroups.push('<span class="pip-grp">' + '<b class="over"></b>'.repeat(n) + '</span>');
    }

    const bits = [];
    if (total) bits.push(`${spent} of ${total} done`);
    if (left) bits.push(`${left} left`);
    if (part) bits.push(`${fmtDur(bank / 1000)} in`);
    if (over) bits.push(`+${over} over plan`);
    if (spent + over + left > BUDGET) bits.push(`+${spent + over + left - BUDGET} more`);

    const pips = (planned.length ? `<span class="pip-line">${chunk(planned)}</span>` : '')
      + (overGroups.length ? `<span class="pip-line is-over">${overGroups.join('')}</span>` : '');
    el.innerHTML = `<span>${bits.join(' · ') || 'no estimate'}</span>` + (pips ? `<span class="pips">${pips}</span>` : '');
  }

  /* ---------- render: panels (tasks, stats, cubes) ---------- */
  function renderPanels() {
    const sl = $('#settingsLine');
    if (sl) {
      const langName = (LANGS.find((l) => l.code === lang) || { name: 'English' }).name;
      const f = S.settings.focus, sh = S.settings.short, lg = S.settings.long;
      const tpl = {
        en: '1 cube = ' + f + ' min focus · short break ' + sh + ' min · long break ' + lg + ' min · ' + langName,
        fr: '1 cube = ' + f + ' min de focus · pause courte ' + sh + ' min · pause longue ' + lg + ' min · ' + langName,
        pl: '1 kostka = ' + f + ' min fokusu · krótka przerwa ' + sh + ' min · długa przerwa ' + lg + ' min · ' + langName,
      };
      sl.textContent = tpl[lang] || tpl.en;
    }
    // every cube a task has spent: in-plan ones in the project colour, over-plan ones fluo
    const taskCubePips = (t, p) => {
      const over = num(t.over);
      const inside = Math.max(0, num(t.spent) - over);
      const CAP = 30;
      if (!inside && !over) return '';
      const nIn = Math.min(inside, CAP);
      const nOv = Math.min(over, CAP - nIn);
      const many = inside + over > CAP ? `+${inside + over - CAP} more · ` : '';
      const label = `${many}${inside} focus block${inside === 1 ? '' : 's'} done in the plan` + (over ? `, +${over} over plan` : '');
      const chunk = (arr) => {
        const out = [];
        for (let g = 0; g < arr.length; g += 3) out.push('<span class="pip-grp">' + arr.slice(g, g + 3).join('') + '</span>');
        return out.join('');
      };
      const groups = [];
      for (let g = 0; g < nOv; g += 3) {
        const n = Math.min(3, nOv - g);
        groups.push('<span class="pip-grp">' + '<b class="over"></b>'.repeat(n) + '</span>');
      }
      return `<span class="task-cubes" style="--pc:${safeColor(p.color)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">`
        + (nIn ? `<span class="pip-line">${chunk(new Array(nIn).fill('<b></b>'))}</span>` : '')
        + (groups.length ? `<span class="pip-line is-over">${groups.join('')}</span>` : '')
        + '</span>';
    };

    const rowHtml = (t) => {
      const p = proj(t.projectId || 'none');
      return `
        <li class="task${t.done ? ' is-done' : ''}${t.id === S.activeTaskId ? ' is-active' : ''}" data-id="${escapeHtml(String(t.id))}">
          <button class="task-check" type="button" aria-label="${t.done ? 'Mark not done' : 'Mark done'}">${t.done ? '✓' : ''}</button>
          <span class="task-head">
            ${t.id === renamingId
              ? `<input class="task-rename" type="text" value="${escapeHtml(t.title)}" maxlength="120" aria-label="Rename task">`
              : `<button class="task-title" type="button" title="Use this task (double-click to rename)">${escapeHtml(t.title)}</button>
            <button class="task-edit" type="button" aria-label="Rename ${escapeHtml(t.title)}" title="Rename">✎</button>`}
            <select class="task-project" style="--c:${safeColor(p.color)}" aria-label="Project for ${escapeHtml(t.title)}">
              ${S.projects.map((pp) => `<option value="${escapeHtml(String(pp.id))}"${pp.id === (t.projectId || 'none') ? ' selected' : ''}>${escapeHtml(pp.name)}</option>`).join('')}
            </select>
          </span>
          <span class="task-meta">
            <span class="task-est">
              <button class="est-btn" type="button" data-act="dec" aria-label="Fewer focus blocks">−</button>
              ${num(t.estimate) === 0
                ? `<button class="task-est-n" type="button" data-act="hist" title="Planned: 0 × ${num(S.settings.focus)} min · ${num(t.spent)} done${num(t.over) ? ' · +' + num(t.over) + ' over plan' : ''} — click for the history">plan done</button>`
                : `<span class="task-est-n" title="Planned: ${num(t.estimate)} × ${num(S.settings.focus)} min · ${num(t.spent)} done${num(t.over) ? ' · +' + num(t.over) + ' over plan' : ''} — type a number, click the rest for the history"><input class="task-est-val" type="text" inputmode="numeric" maxlength="2" value="${num(t.estimate)}" aria-label="Planned focus blocks — type a number then Enter" title="Type a number, then Enter"> × ${num(S.settings.focus)} min</span>`}
              ${Math.max(0, num(t.spent) - num(t.over)) > 0 ? `<span class="task-spent" title="Focus blocks finished on this task inside its plan">${Math.max(0, num(t.spent) - num(t.over))} done</span>` : ''}
              ${t.over ? `<span class="task-over" title="Focus blocks spent on this task beyond its plan">+${num(t.over)} over plan</span>` : ''}
              <button class="est-btn" type="button" data-act="inc" aria-label="More focus blocks">+</button>
            </span>
            ${taskCubePips(t, p)}
          </span>
        </li>`;
    };

    const list = $('#taskList');
    const openTasks = S.tasks.filter((t) => !t.done);
    const doneTasks = S.tasks.filter((t) => t.done);

    if (!openTasks.length) {
      list.innerHTML = '<li class="task-empty">' + (doneTasks.length ? 'Nothing open — done tasks are below.' : 'No tasks yet — add one above.') + '</li>';
    } else {
      list.innerHTML = openTasks.map(rowHtml).join('');
    }

    const doneGroup = $('#doneGroup');
    if (doneGroup) {
      doneGroup.hidden = !doneTasks.length;
      $('#doneCount').textContent = `Done (${doneTasks.length})`;
      const doneList = $('#taskDone');
      if (doneList) doneList.innerHTML = doneTasks.map(rowHtml).join('');
    }

    $('#statMinutes').textContent = todayMinutes();
    $('#statSessions').textContent = todaySessions().filter((s) => !s.partial).length;
    $('#statStreak').textContent = streak();
    const life = $('#statLife');
    if (life) {
      const total = S.sessions.filter((s) => !s.partial).length;
      life.textContent = total
        ? `${total} focus block${total === 1 ? '' : 's'} since ${sinceLabel()} · ${fmtDur(totalMinutes() * 60)} focused`
        : 'Your first focus block starts the count — everything stays on this device.';
    }

    const rows = [];
    for (let i = -6; i <= 0; i++) {
      const k = dayKey(dayStart(i));
      const mins = Math.round(
        S.sessions.filter((s) => dayKey(s.ts) === k).reduce((a, s) => a + sessionSeconds(s), 0) / 60
      );
      rows.push({ key: k, mins, today: i === 0 });
    }
    const max = Math.max(1, ...rows.map((r) => r.mins));
    const days = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
    const picked = S.ui.pickedDay || '';
    $('#bars').innerHTML = rows.map((r) => {
      const h = Math.max(2, Math.round((r.mins / max) * 56));
      const d = new Date(r.key + 'T12:00:00');
      return `<button type="button" class="bar-col${r.key === picked ? ' is-picked' : ''}${r.today ? ' is-today' : ''}" data-day="${r.key}" title="${r.key}: ${r.mins} min" aria-label="${r.key}: ${r.mins} min — show this day" aria-pressed="${r.key === picked}">
        <div class="bar${r.today ? ' is-today' : ''}" style="height:${h}px"></div>
        <span class="bar-day">${days[d.getDay()]}</span>
      </button>`;
    }).join('');

    renderProjects();
    renderTaskProjectPick();
    renderTimeViews();
    renderPeriods();
    // the legend first: its rows change height with the period counts, and the tray is
    // measured after it — simulating before the legend was drawn made the heap jump once
    // the tray settled to its real height
    renderLegend();
    renderCubes();
    renderTrophies();
    renderLog();
  }

  /* the little drawing shown in the collapsible header while a quest is on: its own cell
     size, computed to fit the preview box, so a tall drawing is never cropped */
  function questPreview(t) {
    const need = trophyCells(t);
    const filled = filledOf(t);
    const cols = t.art[0].length, rows = t.art.length;
    const boxW = 150, boxH = 92;
    const cell = Math.min(13, Math.floor(Math.min(boxW / (cols + (cols - 1) / 8), boxH / (rows + (rows - 1) / 8)) * 100) / 100);
    const gap = Math.max(0.3, Math.round(cell / 14 * 100) / 100), rad = cell >= 6 ? 2 : 0;
    let idx = 0;
    const cells = t.art.map((row) => [...row].map((ch) => {
      if (ch === '.') return '<span class="px is-void"></span>';
      const pid = t.map[ch];
      const on = idx++ < filled;
      return `<span class="px${on ? '' : ' is-empty'}" style="--c:${palColor(pid)}"></span>`;
    }).join('')).join('');
    return `<div class="trophy-art quest-preview" style="--cols:${cols};--cell:${cell}px;--gap:${gap}px;--rad:${rad}px" role="img" aria-label="${escapeHtml(t.name)} — ${filled} of ${need} cubes">${cells}</div>`;
  }

  function trophyCard(t) {
    const need = trophyCells(t);
    const filled = filledOf(t);
    const unlocked = filled >= need;
    const pinned = S.quest === t.id;
    let idx = 0;
    const cells = t.art.map((row) => [...row].map((ch) => {
      if (ch === '.') return '<span class="px is-void"></span>';
      const pid = t.map[ch];
      const on = idx++ < filled;
      return `<span class="px${on ? '' : ' is-empty'}" style="--c:${palColor(pid)}"></span>`;
    }).join('')).join('');
    const pct = Math.round((filled / need) * 100);
    const hero = t.theme === 'hero';
    const stageW = hero ? 330 : 190, stageH = hero ? 280 : 150;
    const byW = stageW / (t.art[0].length + (t.art[0].length - 1) / 8);
    const byH = stageH / (t.art.length + (t.art.length - 1) / 8);
    const cell = Math.min(27, Math.floor(Math.min(byW, byH) * 100) / 100);
    const gap = Math.max(0.3, Math.round(cell / 14 * 100) / 100), rad = cell >= 6 ? 2 : 0;
    const state = unlocked ? 'unlocked' : (pinned ? 'collecting · ' + pct + '%' : pct + '% collected');
    const action = unlocked ? '' :
      `<button class="btn small pin${pinned ? ' is-on' : ''}" data-pin="${escapeHtml(String(t.id))}" type="button">${pinned ? 'Stop' : 'Collect'}</button>`;
    return `<article class="trophy${unlocked ? ' is-unlocked' : ' is-locked'}${pinned ? ' is-pinned' : ''}">
      <div class="trophy-stage"><div class="trophy-art" style="--cols:${t.art[0].length};--cell:${cell}px;--gap:${gap}px;--rad:${rad}px">${cells}</div></div>
      <div class="trophy-meta">
        <strong>${t.name}</strong>
        <span class="eyebrow">${state}</span>
        <div class="trophy-bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
        <div class="trophy-needs"><span class="need${unlocked ? ' is-met' : ''}">${filled}/${need} cubes${unlocked ? '' : ' · ' + pct + '%'}</span></div>
        ${action}
      </div>
    </article>`;
  }

  function renderThemeFilter() {
    const cur = S.ui.trophyTheme || 'all';
    const all = [{ id: 'all', name: 'All' }].concat(THEMES);
    $('#themeFilter').innerHTML = all.map((th) => {
      const n = th.id === 'all' ? TROPHIES.length : TROPHIES.filter((t) => t.theme === th.id).length;
      return `<button class="chip${cur === th.id ? ' is-on' : ''}" data-theme="${th.id}" type="button">${th.name} <i>${n}</i></button>`;
    }).join('');
  }

  function renderTrophies() {
    const total = lifetimeCubes();
    const cur = S.ui.trophyTheme || 'all';
    renderThemeFilter();
    const themes = THEMES.filter((th) => cur === 'all' || th.id === cur);
    $('#trophyGrid').innerHTML = themes.map((th) => {
      const list = TROPHIES.filter((t) => t.theme === th.id);
      const done = list.filter((t) => filledOf(t) >= trophyCells(t)).length;
      return `<section class="trophy-theme">
        <h3>${th.name} <span class="eyebrow">${done}/${list.length} collected</span></h3>
        <div class="trophy-grid${th.id === 'hero' ? ' is-hero' : ''}">${list.map(trophyCard).join('')}</div>
      </section>`;
    }).join('');
    const won = TROPHIES.filter((t) => filledOf(t) >= trophyCells(t)).length;
    $('#trophySummary').textContent = `${total} cubes stacked · ${balance()} to spend · ${won} of ${TROPHIES.length} trophies`;

    // closed, the section shows the drawing being collected (and a way to pick one)
    const quest = TROPHIES.find((t) => t.id === S.quest) || null;
    const line = $('#questLine');
    if (line) {
      line.textContent = quest
        ? `collecting ${quest.name} · ${filledOf(quest)}/${trophyCells(quest)} cubes`
        : (won ? 'nothing pinned — open to choose another drawing' : 'nothing pinned — open to pick a drawing');
    }
    const card = $('#questCard');
    if (card) {
      const usable = quest && filledOf(quest) < trophyCells(quest);
      card.innerHTML = usable ? questPreview(quest) : '';
    }
  }

  /* ---------- time by project / by task, over a day, a week or a month ---------- */
  function rangeStart(range) {
    const now = new Date();
    if (range === 'day') return dayStart(0);
    if (range === 'week') return dayStart(-((now.getDay() + 6) % 7));
    return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  }

  function renderTimeViews() {
    const list = $('#timeList');
    if (!list) return;

    const tab = S.ui.timeTab === 'tasks' ? 'tasks' : 'projects';
    const range = ['day', 'week', 'month'].includes(S.ui.timeRange) ? S.ui.timeRange : 'week';

    document.querySelectorAll('#timeTab .chip').forEach((c) => c.classList.toggle('is-on', c.dataset.tab === tab));
    document.querySelectorAll('#timeRange .chip').forEach((c) => c.classList.toggle('is-on', c.dataset.range === range));

    const picked = /^\d{4}-\d{2}-\d{2}$/.test(S.ui.pickedDay || '') ? S.ui.pickedDay : '';
    let from = rangeStart(range);
    let to = Infinity;
    if (range === 'day' && picked) {
      from = new Date(picked + 'T00:00:00').getTime();
      to = new Date(picked + 'T23:59:59.999').getTime();
    }
    const pickedEl = $('#timePicked');
    if (pickedEl) {
      const on = range === 'day' && picked;
      pickedEl.hidden = !on;
      if (on) {
        pickedEl.textContent = new Date(picked + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
          + ' — click the bar again to go back to today';
      }
    }
    const totals = new Map();
    const add = (key, name, color, seconds) => {
      const cur = totals.get(key) || { name, color, seconds: 0 };
      cur.seconds += seconds;
      totals.set(key, cur);
    };

    S.sessions.forEach((s) => {
      if (s.ts < from || s.ts > to) return;
      const over = s.overflowSeconds != null ? s.overflowSeconds : (s.overflowMin || 0) * 60;

      if (Array.isArray(s.parts) && s.parts.length) {
        // a block shared between tasks: each slice counts for its own task
        s.parts.forEach((part, i) => {
          const sec = part.seconds + (i === 0 ? over : 0);
          const pr = proj(part.projectId || 'none');
          if (tab === 'tasks') { const tk = taskOf(part); add(tk ? 'tid:' + tk.id : 't:' + (part.taskTitle || '—'), tk ? tk.title : (part.taskTitle || 'No task'), pr.color, sec); }
          else add('p:' + pr.id, pr.name, pr.color, sec);
        });
        return;
      }

      const pr = proj(s.projectId || 'none');
      const sec = sessionSeconds(s);
      if (tab === 'tasks') { const tk = taskOf(s); add(tk ? 'tid:' + tk.id : 't:' + (s.taskTitle || '—'), tk ? tk.title : (s.taskTitle || 'No task'), pr.color, sec); }
      else add('p:' + pr.id, pr.name, pr.color, sec);
    });

    const rows = [...totals.values()].filter((r) => r.seconds > 0).sort((a, b) => b.seconds - a.seconds);
    const empty = $('#timeEmpty');
    if (empty) empty.hidden = rows.length > 0;

    const max = rows.length ? rows[0].seconds : 1;
    list.innerHTML = rows.slice(0, 8).map((r) => `
      <li class="time-row">
        <i class="time-dot" style="--c:${safeColor(r.color)}"></i>
        <span class="time-name">${escapeHtml(r.name)}</span>
        <span class="time-bar"><b style="width:${safeInt(Math.max(3, Math.round((r.seconds / max) * 100)), 0, 100)}%;--c:${safeColor(r.color)}"></b></span>
        <span class="time-val">${fmtDur(r.seconds)}</span>
      </li>`).join('');
  }

  /* project picker of the add-task form: every project, plus “new project…” */
  function renderTaskProjectPick() {
    const sel = $('#taskProject');
    if (!sel) return;

    if (newTaskProject !== '__new' && !S.projects.some((p) => p.id === newTaskProject)) newTaskProject = 'none';

    sel.innerHTML = S.projects.map((p) =>
      `<option value="${escapeHtml(String(p.id))}"${p.id === newTaskProject ? ' selected' : ''}>${escapeHtml(p.name)}</option>`
    ).join('') + `<option value="__new"${newTaskProject === '__new' ? ' selected' : ''}>＋ New project…</option>`;
    sel.value = newTaskProject;

    sel.style.setProperty('--c', proj(newTaskProject === '__new' ? 'none' : newTaskProject).color);

    const fresh = $('#taskProjectNew');
    if (fresh) fresh.hidden = newTaskProject !== '__new';

    // a project created from here picks its colour the same way it does in Settings
    const pal = $('#taskPalette');
    if (pal) {
      pal.hidden = newTaskProject !== '__new';

      if (!pal.hidden) {
        const used = new Set(S.projects.map((p) => p.color.toLowerCase()));
        const free = PALETTE.find((c) => !used.has(c.color.toLowerCase())) || PALETTE[0];
        if (!newTaskColor || used.has(newTaskColor.toLowerCase())) newTaskColor = free.color;

        pal.innerHTML = PALETTE.map((c) =>
          `<button class="proj-swatch${c.color === newTaskColor ? ' is-on' : ''}" type="button" data-color="${c.color}" style="--c:${c.color}" aria-label="${c.name}" title="${c.name}"></button>`
        ).join('');
      }
    }
  }

  function renderProjects() {
    $('#projList').innerHTML = S.projects.map((p) => `
      <li class="proj-row" data-id="${escapeHtml(String(p.id))}">
        <input class="proj-color" type="color" value="${safeColor(p.color)}" aria-label="Colour for ${escapeHtml(p.name)}"${p.locked ? ' disabled' : ''}>
        <input class="proj-name" type="text" value="${escapeHtml(p.name)}" maxlength="20"${p.locked ? ' disabled' : ''}>
        ${p.locked
          ? '<span class="eyebrow">default</span>'
          : '<button class="proj-del" type="button" aria-label="Delete project">×</button>'}
      </li>`).join('');
    $('#projPalette').innerHTML = PALETTE.map((p) =>
      `<button class="proj-swatch${p.color === newProjColor ? ' is-on' : ''}" type="button" data-color="${p.color}" style="--c:${safeColor(p.color)}" aria-label="${p.name}" title="${p.name}"></button>`
    ).join('');
  }

  /* A finished focus turns its ten segments into one cube: Cuby catches it, lets it go at
     a random spot of the card, and it falls down the card (behind the buttons, seen through
     the Working-on strip) until the tray below catches it. One animation drives the trip,
     a timer does the clean-up so nothing waits on a finished promise. */
  function dropCeremony(landX, landY, cubeEl) {
    const card = document.querySelector('.card.timer');
    const bar = $('#timeFill');
    const mascot = $('#cubyBtn');
    if (!card || !bar || !cubeEl) { if (cubeEl) cubeEl.style.opacity = ''; return; }
    const cr = card.getBoundingClientRect();
    const br = bar.getBoundingClientRect();
    const mr = mascot ? mascot.getBoundingClientRect() : br;
    const color = getComputedStyle(cubeEl).getPropertyValue('--c').trim() || '#c08a2e';
    const at = (x, y) => ({ x: Math.round(x - cr.left - 9), y: Math.round(y - cr.top - 9) });

    const start = at(br.left + br.width / 2, br.top + br.height / 2);
    const hand = at(mr.left + mr.width / 2, mr.top + mr.height / 2);
    const rndX = cr.left + 46 + Math.random() * Math.max(1, cr.width - 92);
    const above = at(rndX, br.top + br.height / 2);
    const land = at(landX, landY);
    const mover = (a, b, extra = '') => `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(1)${extra}`;

    const ghost = document.createElement('span');
    ghost.className = 'drop-ghost';
    ghost.style.setProperty('--c', color);
    ghost.style.left = start.x + 'px';
    ghost.style.top = start.y + 'px';
    card.appendChild(ghost);
    card.classList.add('is-dropping');
    bar.classList.add('is-merging');
    const svg = $('#mascot');
    const svgPrev = svg ? svg.getAttribute('class') : '';
    if (svg) { svg.setAttribute('class', 'mascot m-grab'); void svg.getBoundingClientRect(); }

    const spin = (Math.random() * 46 - 23).toFixed(0);
    try {
      ghost.animate([
        { transform: 'translate(0,0) scale(.25)', opacity: 0, easing: 'ease-out' },
        { transform: 'translate(0,0) scale(1.1)', opacity: 1, offset: 0.1 },
        { transform: `translate(${hand.x - start.x}px, ${hand.y - start.y}px) scale(1.3)`, opacity: 1, offset: 0.34, easing: 'cubic-bezier(.35,.05,.5,1)' },
        { transform: `translate(${above.x - start.x}px, ${above.y - start.y}px) scale(1.05)`, opacity: 1, offset: 0.44, easing: 'cubic-bezier(.4,.02,.75,.55)' },
        { transform: `translate(${land.x - start.x}px, ${land.y - start.y}px) scale(.9) rotate(${spin}deg)`, opacity: 1 },
      ], { duration: DROP_FLIGHT, fill: 'forwards' });
    } catch {}

    window.setTimeout(() => {
      ghost.remove();
      card.classList.remove('is-dropping');
      bar.classList.remove('is-merging');
      if (svg) svg.setAttribute('class', svgPrev || 'mascot m-idle');
      cubeEl.style.opacity = '';
      // the cube has landed: NOW the heap re-simulates and the neighbours fall into place
      window.setTimeout(() => {
        lastCubeSig = '';
        panelsDirty = true;
        pileSettleAnim = true;   // this render may slide the neighbours the newcomer pushed
        render();
      }, 40);
    }, DROP_FLIGHT);
  }

  function renderCubeField() {
    const field = $('#cubeField');
    const cubes = cubesFor(cubePeriod());
    const grid = !!S.arranged;
    const animate = animateCubes;
    animateCubes = false;
    // the "cubes fall into their new place" slide is only for the settle pass after a
    // landing. On a period switch or a tray resize the whole heap is re-simulated (same
    // cubes, new box → new layout): animating that made every cube look alive.
    const settle = pileSettleAnim;
    pileSettleAnim = false;
    field.dataset.mode = grid ? 'grid' : 'pile';

    const w = field.clientWidth || 600;
    const h = field.clientHeight || 150;
    if (!grid) lastPileBox = { w, h };
    // a month or a year holds more cubes than the tray can show: draw the latest ones
    const cap = pileCapacity(w, h);
    let shown = cubes.length > cap ? cubes.slice(cubes.length - cap) : cubes;

    let pile = null;
    const prevPile = lastPilePos;
    const inFlight = !!pendingDrop && !grid;

    if (!grid) {
      // the simulation keeps the newest cubes it can fit; the rest stay out of the tray
      const items = simulatePile(shown, w, h);
      const byId = new Map(items.map((it) => [it.id, it]));
      shown = shown.filter((c) => byId.has(c.id));
      pile = shown.map((c) => byId.get(c.id));
      if (inFlight && prevPile && prevPile.size) {
        // a cube is on its way down: the heap must not move before it lands. Existing cubes
        // stay exactly where they were, the newcomer waits unnoticed at its resting place,
        // and the pass after the landing re-simulates to let the heap settle for real
        pile = items.map((it, i) => {
          const q = prevPile.get(shown[i].id);
          return q ? { x: q.x, y: q.y, r: q.r || 0 } : it;
        });
      }
      lastPilePos = new Map(shown.map((c, i) => [c.id, { x: pile[i].x, y: pile[i].y, r: pile[i].r }]));
    } else {
      lastPilePos = new Map();
    }

    field.innerHTML = shown.map((c, i) => {
      let style = `--c:${safeColor(c.color)}`;
      if (!grid) style += `;--x:${pile[i].x.toFixed(1)}px;--y:${pile[i].y.toFixed(1)}px;--r:${pile[i].r.toFixed(1)}deg`;
      if (inFlight && prevPile && !prevPile.has(c.id)) style += ';opacity:0';
      return `<span class="cube${c.pale ? ' is-pale' : ''}" data-id="${c.id}" data-tip="${escapeHtml(c.tip)}" style="${style}"></span>`;
    }).join('');

    // when the heap settles again (a cube pushed it, the tray widened), the cubes that
    // moved fall into their new place instead of jumping there — after the new cube has
    // come down, if one is on its way
    const landing = pendingDrop && !grid && !reducedMotion() ? DROP_FLIGHT + 120 : 0;
    if (!grid && !reducedMotion() && settle) {
      const els = Array.from(field.children);
      shown.forEach((c, i) => {
        const p = prevPile.get(c.id);
        if (!p) return;
        const dx = p.x - pile[i].x, dy = p.y - pile[i].y;
        if (Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5 && Math.abs((p.r || 0) - pile[i].r) < 2) return;
        const el = els[i];
        if (!el) return;
        el.animate(
          [
            { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${(p.r || 0).toFixed(1)}deg)` },
            { transform: `translate(0, 0) rotate(${pile[i].r.toFixed(1)}deg)` },
          ],
          { duration: 520, delay: landing + i * 14, easing: 'cubic-bezier(.3,.05,.6,1)' }
        );
      });
    }

    // after a landing the heap is re-simulated: the cubes that fell get their slide above,
    // and a cube that was not there before (an overflow one) drops in with a little pop
    if (!grid && settle && !reducedMotion() && prevPile && prevPile.size) {
      const elsPop = Array.from(field.children);
      shown.forEach((c, i) => {
        if (prevPile.has(c.id)) return;
        const el = elsPop[i];
        if (!el) return;
        try {
          el.animate(
            [
              { transform: 'translateY(-8px) scale(1.22)', opacity: 0.3 },
              { transform: 'none', opacity: 1 },
            ],
            { duration: 300, easing: 'cubic-bezier(.2,.85,.25,1)' }
          );
        } catch {}
      });
    }

    // the tray takes its final height one paint later (the flex row above it settles):
    // re-simulate on the next frame when the box moved, so the first boot is never
    // drawn for a taller tray — the ResizeObserver does the same, this is the safety net
    if (!grid) {
      const recheck = () => {
        const f = $('#cubeField');
        if (!f || S.arranged) return;
        if (Math.abs(f.clientHeight - lastPileBox.h) > 1 || Math.abs(f.clientWidth - lastPileBox.w) > 1) {
          lastCubeSig = '';
          panelsDirty = true;
          render();
        }
      };
      window.requestAnimationFrame(recheck);
      window.setTimeout(recheck, 400);
      window.setTimeout(recheck, 1200);
    }

    // a cube that just arrived: the bar shrinks to one cube, Cuby catches it and lets it
    // fall down through the card into the tray
    if (pendingDrop) {
      const el = field.querySelector('.cube[data-id="' + pendingDrop + '"]');
      pendingDrop = null;
      if (el && !reducedMotion()) {
        const t = el.getBoundingClientRect();
        el.style.opacity = '0';
        dropCeremony(t.left + t.width / 2, t.top, el);
      }
    }

    // arranging: cubes slide into rows in completion order
    if (grid && animate && !reducedMotion()) {
      Array.from(field.children).forEach((el, i) => {
        el.animate(
          [
            { transform: 'scale(.4) rotate(-12deg)', opacity: 0.2 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 340, delay: i * 22, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }
        );
      });
    }
  }

  function renderCubes() {
    const period = cubePeriod();
    const cubes = cubesFor(period);
    const last = cubes.length ? cubes[cubes.length - 1].id : '';
    const sig = period + ':' + cubes.length + ':' + last + '|' + (S.arranged ? 'grid' : 'pile');
    if (sig !== lastCubeSig || pendingDrop || animateCubes) {
      lastCubeSig = sig;
      renderCubeField();
    }

    const field = $('#cubeField');
    const drawn = S.arranged
      ? Math.min(cubes.length, pileCapacity(field.clientWidth || 600, field.clientHeight || 150))
      : field.querySelectorAll('.cube').length;
    const solid = cubes.filter((c) => !c.pale).length;
    const pale = cubes.length - solid;
    const bits = [];
    if (pale) bits.push(pale + ' overflow cube' + (pale === 1 ? '' : 's'));
    bits.push(periodLabel(periodMinutes(period)));
    if (drawn < cubes.length) bits.push('latest ' + drawn + ' shown');
    $('#cubeSummary').textContent = `${solid} focus block${solid === 1 ? '' : 's'} · ${bits.join(' · ')}`;

    const btn = $('#btnArrange');
    btn.textContent = S.arranged ? 'Scatter' : 'Arrange';
    btn.title = S.arranged ? 'Back to a loose pile' : 'Sort in completion order, GitHub-style rows';

    // the tray is a flex child: its height can still settle after this frame (legend rows,
    // web fonts, a stretched card). When it does, the heap was simulated for another
    // height and the cubes end up under the legend — re-check on the next frame
    window.requestAnimationFrame(() => {
      const f = $('#cubeField');
      if (!f || S.arranged || !f.clientHeight) return;
      if (Math.abs(f.clientHeight - lastPileBox.h) > 1 || Math.abs(f.clientWidth - lastPileBox.w) > 1) {
        lastCubeSig = '';
        panelsDirty = true;
        render();
      }
    });
  }

  function renderPeriods() {
    const cur = cubePeriod();
    $('#cubePeriods').innerHTML = CUBE_PERIODS.map((p) => {
      const n = cubesFor(p.id).filter((c) => !c.pale).length;
      const on = p.id === cur;
      return `<button class="chip${on ? ' is-on' : ''}" type="button" role="tab" aria-selected="${on}" data-period="${p.id}">${p.name} <i>${n}</i></button>`;
    }).join('');
  }

  function renderLegend() {
    const cubes = cubesFor(cubePeriod());
    const items = S.projects.map((p) => {
      const n = cubes.filter((c) => !c.pale && c.projectId === p.id).length;
      return `<span class="legend-item${n ? '' : ' is-zero'}"><i style="--c:${safeColor(p.color)}"></i>${escapeHtml(p.name)}${n ? ' ×' + n : ''}</span>`;
    }).join('');
    const pale = S.projects.slice(1, 4).map((p) => `<i class="is-pale" style="--c:${safeColor(p.color)}"></i>`).join('');
    $('#cubeLegend').innerHTML = items +
      `<span class="legend-item">${pale}overflow (same project colour, paler)</span>`;
  }

  function render() {
    renderTimer();
    if (panelsDirty) {
      panelsDirty = false;
      renderPanels();
      updateWelcome();
    } else if (pendingDrop || animateCubes) {
      renderCubes();
    }
    if (lang !== 'en') translateDom(lang);
  }

  /* ---------- actions ---------- */
  function toggleArrange() {
    S.arranged = !S.arranged;
    animateCubes = S.arranged;
    save();
    panelsDirty = true;
    lastCubeSig = '';
    render();
  }
  function toggleTheme() {
    S.ui.theme = S.ui.theme === 'dark' ? 'light' : 'dark';
    save(); applyTheme();
  }
  function toggleSettings() {
    const d = $('#settingsDetails');
    d.open = !d.open;
    if (d.open) d.scrollIntoView({ block: 'nearest' });
  }
  function openShortcuts() {
    const d = $('#shortcuts');
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }

  /* ---------- scorecard (drawn locally, no network) ---------- */
  const SC = { ink: '#231f19', muted: '#70675b', paper: '#f5f1e8', panel: '#fffdf7', line: '#e2dacb' };
  const MONO_F = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  const SERIF_F = 'Georgia, "Times New Roman", serif';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const hexMix = (a, b, t) => {
    const p = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
    const A = p(a), B = p(b);
    return '#' + A.map((v, k) => Math.round(v * (1 - t) + B[k] * t).toString(16).padStart(2, '0')).join('');
  };
  const rrPath = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  };
  const textAt = (ctx, s, x, y, font, color, align) => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y); ctx.textAlign = 'left';
  };
  const accentColor = () => (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#a63d28').trim();
  const mixHex = (a, b, t) => {
    const A = hexToRgb(a), B = hexToRgb(b);
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
  };
  const artW = (t, cell) => Math.max(...t.art.map((r) => r.length)) * cell;
  const artH = (t, cell) => t.art.length * cell;
  /* scale each drawing to fit a box so a 4-row Sprout and a 26-row Cat look like a set */
  const fitCell = (t, boxW, boxH) => {
    const cols = Math.max(...t.art.map((r) => r.length)), rows = t.art.length;
    return Math.max(2, Math.min(30, Math.floor(Math.min(boxW / cols, boxH / rows) *100) / 100));
  };

  function drawArt(ctx, t, x, y, cell, filled) {
    let idx = 0;
    t.art.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        if (ch === '.') return;
        const col = palColor(t.map[ch]);
        const on = filled === undefined || idx++ < filled;
        ctx.fillStyle = on ? col : hexMix(col, SC.panel, 0.78);
        ctx.fillRect(x + c * cell, y + r * cell, Math.max(1, cell - 1), Math.max(1, cell - 1));
      });
    });
  }

  function bestStreak() {
    const days = [...new Set(S.sessions.filter((s) => !s.partial).map((s) => dayKey(s.ts)))].sort();
    let best = 0, run = 0, prev = null;
    days.forEach((k) => {
      const d = new Date(k + 'T00:00:00');
      if (prev && Math.round((d - prev) / 86400000) === 1) run++; else run = 1;
      best = Math.max(best, run); prev = d;
    });
    return best;
  }
  const totalMinutes = () => Math.round(S.sessions.reduce((a, s) => a + sessionSeconds(s), 0) / 60);
  function sinceLabel() {
    const first = S.sessions.reduce((m, s) => (!m || s.ts < m ? s.ts : m), 0);
    if (!first) return '';
    const d = new Date(first);
    return MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function scorecardData() {
    const s = S.sessions.filter((x) => !x.partial);
    const won = TROPHIES.filter((t) => filledOf(t) >= trophyCells(t)).sort((a, b) => trophyCells(b) - trophyCells(a));
    const quest = S.quest ? trophy(S.quest) : null;
    const d = new Date();
    return {
      cubes: s.length,
      hours: Math.round(totalMinutes() / 60),
      best: bestStreak(),
      since: sinceLabel(),
      won,
      total: TROPHIES.length,
      quest,
      questFilled: quest ? filledOf(quest) : 0,
      name: (S.profile && S.profile.name) || '',
      avatar: (S.profile && S.profile.avatar) || '',
      rank: (S.profile && S.profile.rank) || 0,
      cardUrl: (S.profile && S.profile.cardUrl) || '',
      date: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'),
      accent: accentColor(),
    };
  }

  /* the rack shows unlocked trophies, or the pinned drawing if nothing is unlocked yet */
  function rackItems(d) {
    if (d.won.length) return d.won.slice(0, 3).map((t) => ({ t, filled: trophyCells(t) }));
    if (d.quest) return [{ t: d.quest, filled: d.questFilled }];
    return [];
  }

  /* no session yet: say what Cadence is instead of showing a wall of zeros */
  let avatarImg = null;

  /* a round avatar, clipped, drawn from a loaded Image */
  function drawAvatar(ctx, img, cx, cy, r) {
    if (!img || !img.complete || !img.naturalWidth) return false;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = SC.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    return true;
  }

  /* a small QR code for the online scorecard link (library: js/qrcode.js, MIT) */
  function drawQr(ctx, text, x, y, size) {
    const qr = window.qrcode;
    if (!qr || !text) return false;
    try {
      // level H (30 % repair) leaves room for the mascot in the middle
      const q = qr(0, 'H');
      q.addData(text);
      q.make();
      const n = q.getModuleCount();
      const pad = 4;
      const cell = Math.max(2, Math.floor((size - pad * 2) / n));
      const full = cell * n + pad * 2;
      const r = 6;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + full, y, x + full, y + full, r);
      ctx.arcTo(x + full, y + full, x, y + full, r);
      ctx.arcTo(x, y + full, x, y, r);
      ctx.arcTo(x, y, x + full, y, r);
      ctx.closePath();
      ctx.fillStyle = SC.panel;
      ctx.fill();
      ctx.strokeStyle = SC.line;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = SC.ink;
      for (let row = 0; row < n; row++) {
        for (let col = 0; col < n; col++) {
          if (q.isDark(row, col)) ctx.fillRect(x + pad + col * cell, y + pad + row * cell, cell, cell);
        }
      }
      // Buddy, the cube mascot, in the middle of the code
      const m = Math.round(full * 0.26);
      const mx = x + (full - m) / 2;
      const my = y + (full - m) / 2;
      ctx.fillStyle = SC.panel;
      rrPath(ctx, mx - 3, my - 3, m + 6, m + 6, 4);
      ctx.fill();
      drawBuddy(ctx, mx, my, m);
      ctx.restore();
      return true;
    } catch { return false; }
  }

  /* Buddy drawn on a canvas square: the same character as the SVG in the timer card */
  function drawBuddy(ctx, x, y, s) {
    const r = (v) => Math.round(v);
    // Cuby wears the theme's accent, mixed a little lighter (same as the CSS mascot)
    const acc = accentColor();
    const bodyFill = mixHex(acc, '#ffffff', 0.20), edgeCol = mixHex(acc, '#000000', 0.40);
    const body = { x: r(x + s * 0.10), y: r(y + s * 0.16), w: r(s * 0.80), h: r(s * 0.70), rad: r(s * 0.16) };
    // sprout
    ctx.fillStyle = '#9cc598';
    ctx.strokeStyle = '#5f8a3a';
    ctx.lineWidth = Math.max(1, s * 0.02);
    ctx.beginPath();
    ctx.moveTo(r(x + s * 0.46), r(y + s * 0.17));
    ctx.quadraticCurveTo(r(x + s * 0.44), r(y + s * 0.02), r(x + s * 0.72), r(y + s * 0.02));
    ctx.quadraticCurveTo(r(x + s * 0.60), r(y + s * 0.14), r(x + s * 0.56), r(y + s * 0.18));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // arms
    ctx.fillStyle = bodyFill;
    const armW = Math.max(1, r(s * 0.12));
    const armH = Math.max(1, r(s * 0.24));
    rrPath(ctx, r(x + s * 0.02), r(y + s * 0.40), armW, armH, r(armW / 2)); ctx.fill();
    rrPath(ctx, r(x + s * 0.86), r(y + s * 0.40), armW, armH, r(armW / 2)); ctx.fill();
    // body
    ctx.fillStyle = bodyFill;
    ctx.strokeStyle = edgeCol;
    ctx.lineWidth = Math.max(1, s * 0.035);
    rrPath(ctx, body.x, body.y, body.w, body.h, body.rad);
    ctx.fill();
    ctx.stroke();
    // feet
    ctx.fillStyle = edgeCol;
    rrPath(ctx, r(x + s * 0.24), r(y + s * 0.86), r(s * 0.16), r(s * 0.10), r(s * 0.04)); ctx.fill();
    rrPath(ctx, r(x + s * 0.60), r(y + s * 0.86), r(s * 0.16), r(s * 0.10), r(s * 0.04)); ctx.fill();
    // eyes
    ctx.fillStyle = '#231f19';
    const ew = Math.max(1.5, s * 0.09);
    const eh = Math.max(2, s * 0.12);
    rrPath(ctx, r(x + s * 0.31), r(y + s * 0.46), ew, eh, ew / 2); ctx.fill();
    rrPath(ctx, r(x + s * 0.60), r(y + s * 0.46), ew, eh, ew / 2); ctx.fill();
  }

  function drawScorecardEmpty(ctx, W, H, d) {
    ctx.fillStyle = SC.paper; ctx.fillRect(0, 0, W, H);
    const story = H > W;
    const cx = W / 2;
    ctx.fillStyle = SC.panel; ctx.strokeStyle = SC.line; ctx.lineWidth = 1;
    rrPath(ctx, 26, 26, W - 52, H - 52, 22); ctx.fill(); ctx.stroke();
    const base = story ? 520 : 210;
    textAt(ctx, 'cadence', cx, base, `400 ${story ? 110 : 78}px ${SERIF_F}`, SC.ink, 'center');
    textAt(ctx, 'one task at a time', cx, base + (story ? 58 : 40), `italic ${story ? 38 : 26}px ${SERIF_F}`, d.accent, 'center');
    textAt(ctx, 'One task, one focus block,', cx, base + (story ? 250 : 130), `400 ${story ? 56 : 40}px ${SERIF_F}`, SC.ink, 'center');
    textAt(ctx, 'one cube.', cx, base + (story ? 320 : 178), `400 ${story ? 56 : 40}px ${SERIF_F}`, SC.ink, 'center');
    textAt(ctx, 'Every finished focus block drops a cube. Collect them into pixel drawings.', cx, base + (story ? 400 : 224), `400 ${story ? 24 : 16}px ${MONO_F}`, SC.muted, 'center');
    textAt(ctx, 'Free · open source · local-first · no account', cx, base + (story ? 470 : 262), `400 ${story ? 26 : 16}px ${MONO_F}`, SC.ink, 'center');
    textAt(ctx, 'happytodev.github.io/cadence', cx, story ? 1620 : 520, `600 ${story ? 40 : 26}px ${MONO_F}`, d.accent, 'center');
    textAt(ctx, story ? '#Cadencers' : 'no focus blocks yet · ' + d.date, cx, story ? 1680 : 560, `400 ${story ? 22 : 18}px ${MONO_F}`, SC.muted, 'center');
    if (story) textAt(ctx, 'no focus blocks yet', cx, 1750, `400 22px ${MONO_F}`, SC.muted, 'center');
    // a published card carries its link as a QR code, even the pitch card
    if (d.cardUrl) {
      const qs = story ? 170 : 116;
      drawQr(ctx, d.cardUrl, W - (story ? 74 : 64) - qs, story ? 86 : 64, qs);
    }
  }

  /* the accent of the app, used as rgba tint on the canvas (no color-mix here) */
  function accentTint(hex, alpha) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    if (!m) return 'rgba(81,58,185,' + alpha + ')';
    return 'rgba(' + parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16) + ',' + alpha + ')';
  }

  function drawScorecardLandscape(d) {
    const W = 1200, H = 630;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    if (!d.cubes) { drawScorecardEmpty(ctx, W, H, d); return c.toDataURL('image/png'); }
    ctx.fillStyle = SC.paper; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = SC.panel; ctx.strokeStyle = SC.line; ctx.lineWidth = 1;
    rrPath(ctx, 26, 26, W - 52, H - 52, 22); ctx.fill(); ctx.stroke();

    /* ---- top left: Cuby, then the brand and its tagline ---- */
    drawBuddy(ctx, 54, 34, 96);
    textAt(ctx, 'cadence', 168, 112, `400 78px ${SERIF_F}`, SC.ink);
    textAt(ctx, 'one task at a time', 170, 146, `italic 24px ${SERIF_F}`, d.accent);
    // the figures below are centred on the block (Cuby + cadence)
    ctx.font = `400 78px ${SERIF_F}`;
    const brandEnd = 168 + ctx.measureText('cadence').width;
    const colCx = Math.round((54 + brandEnd) / 2);
    const colW = brandEnd - 54;

    /* ---- top centre: the QR of the published card ---- */
    const QR = 150, qx = Math.round(W / 2 - QR / 2), qy = 40;
    if (d.cardUrl) {
      drawQr(ctx, d.cardUrl, qx, qy, QR);
    } else {
      ctx.strokeStyle = SC.line; ctx.lineWidth = 1;
      rrPath(ctx, qx, qy, QR, QR, 12); ctx.stroke();
      textAt(ctx, '#Cadencers', W / 2, qy + QR / 2 + 6, `400 18px ${MONO_F}`, SC.muted, 'center');
    }

    /* ---- left column: the number, the figures, the footer ---- */
    textAt(ctx, String(d.cubes), colCx, 318, `700 176px ${SERIF_F}`, d.accent, 'center');
    textAt(ctx, 'CUBES STACKED', colCx, 372, `400 16px ${MONO_F}`, SC.muted, 'center');
    ctx.font = `400 31px ${SERIF_F}`;
    const head = d.hours + ' h';
    const rest1 = ' of focus · ';
    const days = d.best + '-day';
    const rest2 = ' best streak';
    const segs = [[head, d.accent], [rest1, SC.ink], [days, d.accent], [rest2, SC.ink]];
    const lineW = segs.reduce((n, s) => n + ctx.measureText(s[0]).width, 0);
    // centred too when it fits the column, left-aligned otherwise (a long streak line)
    let px = lineW <= colW ? Math.round(colCx - lineW / 2) : 72;
    segs.forEach(([s, col]) => {
      textAt(ctx, s, px, 428, `400 31px ${SERIF_F}`, col);
      px += ctx.measureText(s).width;
    });
    ctx.font = `400 17px ${MONO_F}`;
    const wonTxt = d.won.length + ' of ' + d.total;
    const restTxt = ' trophies collected';
    const wonAll = wonTxt + restTxt;
    const wonX = Math.round(colCx - ctx.measureText(wonAll).width / 2);
    textAt(ctx, wonTxt, wonX, 470, `400 17px ${MONO_F}`, d.accent);
    textAt(ctx, restTxt, wonX + ctx.measureText(wonTxt).width, 470, `400 17px ${MONO_F}`, SC.muted);
    textAt(ctx, 'GET CADENCE', 72, 556, `600 18px ${MONO_F}`, d.accent);
    textAt(ctx, 'happytodev.github.io/cadence · ' + d.date, 72, 584, `400 16px ${MONO_F}`, SC.muted);

    /* ---- right column: who, rank, the drawing being collected ---- */
    const cx = 929;
    textAt(ctx, d.name || 'anonymous', cx, 84, `400 34px ${SERIF_F}`, SC.ink, 'center');
    textAt(ctx, 'COLLECTING SINCE ' + d.since, cx, 112, `400 12px ${MONO_F}`, SC.muted, 'center');
    if (avatarImg && avatarImg.complete && avatarImg.naturalWidth) {
      drawAvatar(ctx, avatarImg, cx, 168, 36);
    } else {
      ctx.beginPath(); ctx.arc(cx, 168, 36, 0, Math.PI * 2);
      ctx.fillStyle = SC.paper; ctx.fill(); ctx.strokeStyle = SC.line; ctx.lineWidth = 2; ctx.stroke();
      textAt(ctx, (d.name || 'C').trim().slice(0, 1).toUpperCase(), cx, 180, `400 34px ${SERIF_F}`, SC.muted, 'center');
    }
    ctx.beginPath(); ctx.arc(cx, 168, 41, 0, Math.PI * 2);
    ctx.strokeStyle = accentTint(d.accent, 0.3); ctx.lineWidth = 3; ctx.stroke();
    textAt(ctx, d.rank ? 'CADENCER #' + d.rank : '#Cadencers', cx, 238, `400 20px ${MONO_F}`, d.accent, 'center');

    const boxW = 430, boxH = 320, boxX = cx - boxW / 2, boxY = 252;
    ctx.fillStyle = accentTint(d.accent, 0.06);
    ctx.strokeStyle = accentTint(d.accent, 0.35); ctx.lineWidth = 1;
    rrPath(ctx, boxX, boxY, boxW, boxH, 18); ctx.fill(); ctx.stroke();
    textAt(ctx, 'CURRENTLY COLLECTING', cx, boxY + 32, `400 12px ${MONO_F}`, SC.muted, 'center');

    const shown = d.quest || (d.won.length ? d.won[d.won.length - 1] : null);
    if (shown) {
      const filled = d.quest ? d.questFilled : trophyCells(shown);
      const cells = trophyCells(shown);
      textAt(ctx, shown.name, cx, boxY + 74, `400 34px ${SERIF_F}`, SC.ink, 'center');
      const cell = fitCell(shown, 250, 150);
      const aw = artW(shown, cell), ah = artH(shown, cell);
      drawArt(ctx, shown, Math.round(cx - aw / 2), Math.round(boxY + 92 + (162 - ah) / 2), cell, filled);
      const barW = 280, barX = cx - barW / 2, barY = boxY + 264;
      ctx.fillStyle = accentTint(d.accent, 0.16); rrPath(ctx, barX, barY, barW, 9, 4.5); ctx.fill();
      ctx.fillStyle = d.accent; rrPath(ctx, barX, barY, Math.max(6, Math.round(barW * Math.min(1, filled / cells))), 9, 4.5); ctx.fill();
      textAt(ctx, filled + ' / ' + cells + ' cubes', cx, boxY + 296, `400 14px ${MONO_F}`, SC.muted, 'center');
    } else {
      textAt(ctx, 'nothing pinned yet', cx, boxY + 200, `400 20px ${SERIF_F}`, SC.muted, 'center');
    }
    return c.toDataURL('image/png');
  }

  function drawScorecardStory(d) {
    const W = 1080, H = 1920;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    if (!d.cubes) { drawScorecardEmpty(ctx, W, H, d); return c.toDataURL('image/png'); }
    ctx.fillStyle = SC.paper; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = SC.panel; ctx.strokeStyle = SC.line; ctx.lineWidth = 1;
    rrPath(ctx, 40, 40, W - 80, H - 80, 30); ctx.fill(); ctx.stroke();
    const cx = W / 2;

    /* brand with Cuby beside it, the number in the accent, the two lines */
    ctx.font = `400 104px ${SERIF_F}`;
    const bw = ctx.measureText('cadence').width;
    const brandX = Math.round(cx - (bw + 96) / 2);
    drawBuddy(ctx, brandX - 104, 120, 92);
    textAt(ctx, 'cadence', brandX, 226, `400 104px ${SERIF_F}`, SC.ink);
    textAt(ctx, 'one task at a time', cx, 280, `italic 36px ${SERIF_F}`, d.accent, 'center');
    textAt(ctx, String(d.cubes), cx, 616, `700 330px ${SERIF_F}`, d.accent, 'center');
    textAt(ctx, 'CUBES STACKED', cx, 700, `400 26px ${MONO_F}`, SC.muted, 'center');

    ctx.font = `400 44px ${SERIF_F}`;
    const segs = [[d.hours + ' h', d.accent], [' of focus · ', SC.ink], [d.best + '-day', d.accent], [' best streak', SC.ink]];
    const totalW = segs.reduce((n, s) => n + ctx.measureText(s[0]).width, 0);
    let px = cx - totalW / 2;
    segs.forEach(([s, col]) => { textAt(ctx, s, px, 778, `400 44px ${SERIF_F}`, col); px += ctx.measureText(s).width; });
    ctx.font = `400 26px ${MONO_F}`;
    const won = d.won.length + ' of ' + d.total;
    const wonW = ctx.measureText(won + ' trophies collected').width;
    textAt(ctx, won, cx - wonW / 2, 826, `400 26px ${MONO_F}`, d.accent);
    textAt(ctx, ' trophies collected', cx - wonW / 2 + ctx.measureText(won).width, 826, `400 26px ${MONO_F}`, SC.muted);

    /* who */
    textAt(ctx, d.name || 'anonymous', cx, 916, `400 54px ${SERIF_F}`, SC.ink, 'center');
    textAt(ctx, 'COLLECTING SINCE ' + d.since, cx, 956, `400 21px ${MONO_F}`, SC.muted, 'center');
    if (avatarImg && avatarImg.complete && avatarImg.naturalWidth) {
      drawAvatar(ctx, avatarImg, cx, 1044, 54);
    } else {
      ctx.beginPath(); ctx.arc(cx, 1044, 54, 0, Math.PI * 2);
      ctx.fillStyle = SC.paper; ctx.fill(); ctx.strokeStyle = SC.line; ctx.lineWidth = 2; ctx.stroke();
      textAt(ctx, (d.name || 'C').trim().slice(0, 1).toUpperCase(), cx, 1062, `400 52px ${SERIF_F}`, SC.muted, 'center');
    }
    ctx.beginPath(); ctx.arc(cx, 1044, 60, 0, Math.PI * 2);
    ctx.strokeStyle = accentTint(d.accent, 0.3); ctx.lineWidth = 4; ctx.stroke();
    textAt(ctx, d.rank ? 'CADENCER #' + d.rank : '#Cadencers', cx, 1150, `400 28px ${MONO_F}`, d.accent, 'center');

    /* the drawing being collected, in its own tinted box */
    const boxW = 800, boxH = 380, boxX = cx - boxW / 2, boxY = 1194;
    ctx.fillStyle = accentTint(d.accent, 0.06);
    ctx.strokeStyle = accentTint(d.accent, 0.35); ctx.lineWidth = 1;
    rrPath(ctx, boxX, boxY, boxW, boxH, 22); ctx.fill(); ctx.stroke();
    textAt(ctx, 'CURRENTLY COLLECTING', cx, boxY + 48, `400 20px ${MONO_F}`, SC.muted, 'center');
    const shown = d.quest || (d.won.length ? d.won[d.won.length - 1] : null);
    if (shown) {
      const filled = d.quest ? d.questFilled : trophyCells(shown);
      const cells = trophyCells(shown);
      textAt(ctx, shown.name, cx, boxY + 106, `400 46px ${SERIF_F}`, SC.ink, 'center');
      const cell = fitCell(shown, 420, 180);
      const aw = artW(shown, cell), ah = artH(shown, cell);
      drawArt(ctx, shown, Math.round(cx - aw / 2), Math.round(boxY + 128 + (190 - ah) / 2), cell, filled);
      const barW = 420, barX = cx - barW / 2, barY = boxY + 318;
      ctx.fillStyle = accentTint(d.accent, 0.16); rrPath(ctx, barX, barY, barW, 10, 5); ctx.fill();
      ctx.fillStyle = d.accent; rrPath(ctx, barX, barY, Math.max(6, Math.round(barW * Math.min(1, filled / cells))), 10, 5); ctx.fill();
      textAt(ctx, filled + ' / ' + cells + ' cubes', cx, boxY + 360, `400 21px ${MONO_F}`, SC.muted, 'center');
    } else {
      textAt(ctx, 'nothing pinned yet', cx, boxY + 210, `400 34px ${SERIF_F}`, SC.muted, 'center');
    }

    /* the QR, centred under the box */
    const QR = 176;
    if (d.cardUrl) drawQr(ctx, d.cardUrl, Math.round(cx - QR / 2), 1596, QR);
    textAt(ctx, 'GET CADENCE', cx, 1810, `600 28px ${MONO_F}`, d.accent, 'center');
    textAt(ctx, 'happytodev.github.io/cadence · ' + d.date, cx, 1852, `400 22px ${MONO_F}`, SC.muted, 'center');
    return c.toDataURL('image/png');
  }

  const drawScorecard = (kind) => {
    const d = scorecardData();
    return kind === 'story' ? drawScorecardStory(d) : drawScorecardLandscape(d);
  };

  /* the scorecard dialog: an optional nickname, an optional avatar, an optional
     Cadencer number (asked from the counters server, only when sharing is on) */
  let cardPushT = null;
  /* the published PNG must always be the one the app draws now: when a card is online,
     every redraw (new focus block, new name, new avatar) is pushed back to the server with
     the delete token kept on this device */
  function republishCard(png) {
    if (!S.profile || !S.profile.cardUrl || !png) return;
    let mine = null;
    try { mine = JSON.parse(localStorage.getItem('cadence.card') || 'null'); } catch {}
    if (!mine || !mine.id || !mine.token) return;
    window.clearTimeout(cardPushT);
    cardPushT = window.setTimeout(async () => {
      try {
        await fetch(STATS_BASE + '/v1/card.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: png, id: mine.id, token: mine.token }),
        });
      } catch {}
    }, 900);
  }

  function refreshScorecard() {
    if (!$('#shareDlg').open) return;
    showOnline((S.profile && S.profile.cardUrl) || '');
    const wide = drawScorecard('landscape');
    $('#scoreImg').src = wide;
    $('#scoreDl').href = wide;
    $('#storyDl').href = drawScorecard('story');
    republishCard(wide);
  }

  $('#shareBtn').addEventListener('click', (e) => {
    // the button lives inside the <summary>: do not fold the Hall of fame when sharing
    e.preventDefault();
    e.stopPropagation();
    S.profile = S.profile || {};
    if ($('#shareName')) $('#shareName').value = S.profile.name || '';
    if ($('#shareRank')) $('#shareRank').hidden = !S.settings.shareCounts;
    refreshScorecard();
    $('#shareDlg').showModal();
    refreshScorecard();
  });

  if ($('#shareName')) {
    $('#shareName').addEventListener('input', (e) => {
      S.profile = S.profile || {};
      S.profile.name = e.target.value.slice(0, 24);
      save();
      refreshScorecard();
    });
  }

  if ($('#shareAvatar')) {
    $('#shareAvatar').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          // squared and shrunk to 160 px: enough for a 52 px circle on the card
          const s = 160;
          const cv = document.createElement('canvas');
          cv.width = s; cv.height = s;
          const cx = cv.getContext('2d');
          const side = Math.min(img.width, img.height);
          cx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, s, s);
          S.profile = S.profile || {};
          S.profile.avatar = cv.toDataURL('image/png');
          avatarImg = new Image();
          avatarImg.onload = refreshScorecard;
          avatarImg.src = S.profile.avatar;
          save();
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  if ($('#shareClear')) {
    if ($('#shareSend')) $('#shareSend').addEventListener('click', shareCard);
  $('#shareClear').addEventListener('click', () => {
      S.profile = { ...(S.profile || {}), name: '', avatar: '' };
      avatarImg = null;
      if ($('#shareName')) $('#shareName').value = '';
      if ($('#shareAvatar')) $('#shareAvatar').value = '';
      save();
      refreshScorecard();
    });
  }

  /* publish the scorecard online: the server keeps the PNG, answers a public link that
     the card then carries as a QR code; the delete token stays on this device */
  if ($('#sharePublish')) {
    $('#sharePublish').addEventListener('click', async () => {
      const btn = $('#sharePublish');
      btn.disabled = true;
      btn.textContent = 'Publishing…';
      try {
        const png = drawScorecard('landscape');
        // already published once? keep the same link and only replace the image
        let mine = null;
        try { mine = JSON.parse(localStorage.getItem('cadence.card') || 'null'); } catch {}
        const reuse = mine && S.profile && S.profile.cardUrl && mine.id && mine.token;
        const res = await fetch(STATS_BASE + '/v1/card.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reuse ? { image: png, id: mine.id, token: mine.token } : { image: png }),
        });
        const j = await res.json();
        if (j && j.url) {
          S.profile = S.profile || {};
          S.profile.cardUrl = j.url;
          try { localStorage.setItem('cadence.card', JSON.stringify({ id: j.id, token: j.deleteToken })); } catch {}
          save();
          // the very first upload had no QR (the link did not exist yet): replace it by
          // the finished card so the copy on the server is the same as the downloaded one
          if (!reuse) {
            try {
              const final = drawScorecard('landscape');
              await fetch(STATS_BASE + '/v1/card.json', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: final, id: j.id, token: j.deleteToken }),
              });
            } catch {}
          }
          btn.textContent = 'Published';
          showOnline(j.url);
          refreshScorecard();
        } else {
          btn.textContent = 'Publish failed';
          btn.disabled = false;
        }
      } catch {
        btn.textContent = 'Publish failed';
        btn.disabled = false;
      }
    });
  }

  function showOnline(url) {
    const link = $('#shareOnline');
    if (link) {
      link.hidden = !url;
      link.href = url || '#';
      link.textContent = url || '';
    }
    const del = $('#shareDelete');
    if (del) del.hidden = !url;
  }

  if ($('#shareDelete')) {
    $('#shareDelete').addEventListener('click', async () => {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem('cadence.card') || 'null'); } catch {}
      if (!saved) return;
      const btn = $('#shareDelete');
      btn.disabled = true;
      btn.textContent = 'Unpublishing…';
      try {
        await fetch(STATS_BASE + '/v1/card-delete.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: saved.id, token: saved.token }),
        });
      } catch {}
      try { localStorage.removeItem('cadence.card'); } catch {}
      if (S.profile) delete S.profile.cardUrl;
      save();
      btn.disabled = false;
      btn.textContent = 'Unpublish';
      showOnline('');
      refreshScorecard();
    });
  }

  if ($('#shareRank')) {
    $('#shareRank').addEventListener('click', async () => {
      const btn = $('#shareRank');
      btn.disabled = true;
      btn.textContent = 'Asking…';
      try {
        const res = await fetch(STATS_BASE + '/v1/rank.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ device: deviceId() }),
        });
        const j = await res.json();
        if (j && j.rank) {
          S.profile = S.profile || {};
          S.profile.rank = j.rank;
          save();
          btn.textContent = 'Cadencer #' + j.rank + ' of ' + j.total;
        } else {
          btn.textContent = 'Not counted yet';
        }
      } catch {
        btn.textContent = 'Server unreachable';
      }
      btn.disabled = false;
      refreshScorecard();
    });
  }

  /* about + welcome band */
  $('#aboutBtn').addEventListener('click', () => $('#aboutDlg').showModal());
  if ($('#btnTip')) $('#btnTip').addEventListener('click', () => openTip());
  if ($('#tipAmounts')) $('#tipAmounts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-stars]');
    if (b) payTip(b.dataset.stars);
  });
  if ($('#tipCustomGo')) $('#tipCustomGo').addEventListener('click', () => {
    const input = $('#tipCustom');
    const n = Math.round(Number(input && input.value));
    const lo = (tipInfo && tipInfo.min) || 10, hi = (tipInfo && tipInfo.max) || 10000;
    if (!isFinite(n) || n < lo || n > hi) {
      const X = TIP_EXTRA[lang] || TIP_EXTRA.en;
      tipNote(X.range(lo, hi), true);
      return;
    }
    payTip(n);
  });
  if ($('#tipCustom')) $('#tipCustom').addEventListener('input', tipEquiv);

  /* the (i) bubble: 300 ms after a hover, on keyboard focus, or a tap — never the slow
     native title; it stays inside the window and flips below when the top is short */
  const infoTipEl = $('#infoTip');
  let infoTipTimer = null;
  function showInfoTip(on, immediate) {
    const btn = $('#tipInfo');
    if (!btn || !infoTipEl) return;
    window.clearTimeout(infoTipTimer);
    if (!on) { infoTipEl.hidden = true; return; }
    const show = () => {
      const text = btn.dataset.tip || '';
      if (!text) return;
      infoTipEl.textContent = text;
      infoTipEl.hidden = false;
      const r = btn.getBoundingClientRect();
      const tr = infoTipEl.getBoundingClientRect();
      // the bubble lives inside the dialog now, so it is kept inside the dialog's box
      const dlgEl = $('#tipDlg');
      const b = (dlgEl && dlgEl.open) ? dlgEl.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
      const M = 10;
      let x = r.left + r.width / 2 - tr.width / 2;
      let y = r.top - 10 - tr.height;
      x = Math.max(b.left + M, Math.min(b.right - M - tr.width, x));
      if (y < b.top + M) y = Math.min(b.bottom - M - tr.height, r.bottom + 12);
      infoTipEl.style.left = Math.round(x) + 'px';
      infoTipEl.style.top = Math.round(y) + 'px';
    };
    if (immediate) show(); else infoTipTimer = window.setTimeout(show, 300);
  }
  if ($('#tipInfo')) {
    $('#tipInfo').addEventListener('pointerenter', () => showInfoTip(true));
    $('#tipInfo').addEventListener('pointerleave', () => showInfoTip(false));
    $('#tipInfo').addEventListener('focus', () => showInfoTip(true, true));
    $('#tipInfo').addEventListener('blur', () => showInfoTip(false));
    $('#tipInfo').addEventListener('click', () => showInfoTip(true, true));
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#tipInfo')) showInfoTip(false); });
  }
  $('#footerAbout').addEventListener('click', () => $('#aboutDlg').showModal());
  $('#welcomeOk').addEventListener('click', () => { S.ui.welcome = true; save(); updateWelcome(); });
  function updateWelcome() {
    const el = $('#welcome');
    if (el) el.hidden = !!(S.ui.welcome || S.sessions.length);
  }

  /* ---------- events ---------- */
  $('#btnMain').addEventListener('click', start);
  $('#btnSkip').addEventListener('click', skip);
  $('#btnReset').addEventListener('click', resetTimer);
  $('#btnArrange').addEventListener('click', toggleArrange);
  $('#timeTab').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === S.ui.timeTab) return;
    S.ui.timeTab = b.dataset.tab;
    save(); panelsDirty = true; render();
  });
  $('#timeRange').addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]');
    if (!b || b.dataset.range === S.ui.timeRange) return;
    S.ui.timeRange = b.dataset.range;
    S.ui.pickedDay = '';
    save(); panelsDirty = true; render();
  });
  $('#clearDone').addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    S.deleted = S.deleted || { tasks: [], projects: [] };
    S.tasks.filter((t) => t.done).forEach((t) => S.deleted.tasks.push(t.id));
    S.tasks = S.tasks.filter((t) => !t.done);
    if (!S.tasks.some((t) => t.id === S.activeTaskId)) switchFocusTask((S.tasks[0] || {}).id || null);
    save(); panelsDirty = true; render();
  });
  $('#bars').addEventListener('click', (e) => {
    const b = e.target.closest('.bar-col');
    if (!b || !b.dataset.day) return;
    const k = b.dataset.day;
    S.ui.pickedDay = S.ui.pickedDay === k ? '' : k;
    if (S.ui.pickedDay) S.ui.timeRange = 'day';
    save(); panelsDirty = true; render();
  });
  $('#cubePeriods').addEventListener('click', (e) => {
    const b = e.target.closest('[data-period]');
    if (!b || b.dataset.period === cubePeriod()) return;
    S.ui.cubePeriod = b.dataset.period;
    lastCubeSig = '';
    pendingDrop = null;
    save();
    panelsDirty = true;
    render();
  });
  $('#shortcutsBtn').addEventListener('click', openShortcuts);

  document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => switchMode(b.dataset.mode)));

  $('#taskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#taskInput');
    const title = input.value.trim();
    if (!title) return;

    // the project picked in the form — a new one is created on the spot, with the
    // first colour of the palette nobody uses yet
    let pid = 'none';

    if (newTaskProject === '__new') {
      const fresh = $('#taskProjectNew');
      const name = (fresh ? fresh.value : '').trim().slice(0, 20);

      if (name) {
        const existing = S.projects.find((p) => p.name.toLowerCase() === name.toLowerCase());

        if (existing) {
          pid = existing.id;
        } else {
          const used = new Set(S.projects.map((p) => p.color.toLowerCase()));
          const pick = PALETTE.find((c) => !used.has(c.color.toLowerCase())) || PALETTE[S.projects.length % PALETTE.length];
          const np = { id: 'p' + Date.now().toString(36), name, color: newTaskColor || pick.color };
          S.projects.push(np);
          pid = np.id;
        }

        if (fresh) fresh.value = '';
        newTaskProject = pid;
      }
    } else if (S.projects.some((p) => p.id === newTaskProject)) {
      pid = newTaskProject;
    }

    const id = Date.now();
    S.tasks.push({ id, title, estimate: 1, done: false, projectId: pid, updatedAt: id, hist: [{ ts: id, d: 1, to: 1, how: 'new' }] });
    if (!S.activeTaskId) switchFocusTask(id);
    input.value = '';
    save(); panelsDirty = true; render();
  });

  $('#taskPalette').addEventListener('click', (e) => {
    const sw = e.target.closest('.proj-swatch');
    if (!sw) return;
    newTaskColor = sw.dataset.color;
    renderTaskProjectPick();
  });
  $('#taskProject').addEventListener('change', (e) => {
    newTaskProject = e.target.value;
    renderTaskProjectPick();
    if (newTaskProject === '__new') {
      const fresh = $('#taskProjectNew');
      if (fresh) fresh.focus();
    }
  });

  let renamingId = null;

  function renameTask(li, id) {
    const task = S.tasks.find((t) => t.id === id);
    if (!task) return;
    renamingId = id;
    panelsDirty = true;
    render();
    const grab = () => {
      const inp = document.querySelector('#taskList .task-rename, #taskDone .task-rename');
      if (inp && document.activeElement !== inp) { inp.focus(); inp.select(); }
      return !!inp;
    };
    if (!grab()) window.setTimeout(grab, 40);
  }

  function commitRename(keep, fallback) {
    const inp = document.querySelector('#taskList .task-rename, #taskDone .task-rename');
    const id = renamingId;
    const v = inp ? inp.value.trim() : '';
    if (!inp && fallback !== undefined) { renamingId = null; return; }
    if (id != null && keep) {
      const task = S.tasks.find((t) => t.id === id);
      if (task && v && v !== task.title) {
        const before = task.title;
        task.title = v;
        task.updatedAt = Date.now();
        const normBefore = cubyNorm(before);
        S.sessions.forEach((s) => {
          if (s.taskTitle && cubyNorm(s.taskTitle) === normBefore) s.taskTitle = v;
          if (Array.isArray(s.parts)) s.parts.forEach((q) => {
            if (q.taskTitle && cubyNorm(q.taskTitle) === normBefore) q.taskTitle = v;
            if (q.taskTitle === v && q.taskId == null) q.taskId = task.id;
          });
        });
      }
    }
    renamingId = null;
    save();
    panelsDirty = true;
    render();
  }

  function onTaskDblClick(e) {
    const li = e.target.closest('.task');
    if (!li || !e.target.closest('.task-title')) return;
    e.preventDefault();
    renameTask(li, Number(li.dataset.id));
  }

  /* every change to a task's plan is kept with its date: the row always shows how many
     focus blocks are assigned to it, and the figure opens the history of how it got there */
  const MAX_ESTIMATE = 99;   // planned focus blocks a task can hold

  function logEst(t, d, how) {
    t.hist = Array.isArray(t.hist) ? t.hist : [];
    t.hist.push({ ts: Date.now(), d: d, to: t.estimate || 0, ...(how ? { how: how } : {}) });
    if (t.hist.length > 80) t.hist = t.hist.slice(-80);
  }

  const HIST_L = {
    en: {
      planned: (n, f) => 'planned ' + n + ' × ' + f + ' min', done: (n) => n + ' done', over: (n) => '+' + n + ' over plan',
      created: (n, f) => 'created with ' + n + ' × ' + f + ' min', added: (to, f) => '+1 → ' + to + ' × ' + f + ' min',
      removed: (to, f) => '−1 → ' + to + ' × ' + f + ' min', took: (n) => 'an over-plan block came back into the plan (' + n + ' left)',
      close: 'Close', empty: 'no change recorded',
    },
    fr: {
      planned: (n, f) => 'prévu ' + n + ' × ' + f + ' min', done: (n) => n + ' fait' + (n > 1 ? 's' : ''), over: (n) => '+' + n + ' hors plan',
      created: (n, f) => 'créée avec ' + n + ' × ' + f + ' min', added: (to, f) => '+1 → ' + to + ' × ' + f + ' min',
      removed: (to, f) => '−1 → ' + to + ' × ' + f + ' min', took: (n) => 'un bloc hors plan revient dans le plan (' + n + ' restant' + (n > 1 ? 's' : '') + ')',
      close: 'Fermer', empty: 'aucune modification enregistrée',
    },
    pl: {
      planned: (n, f) => 'zaplanowano ' + n + ' × ' + f + ' min', done: (n) => n + ' zrobione', over: (n) => '+' + n + ' ponad plan',
      created: (n, f) => 'utworzone z ' + n + ' × ' + f + ' min', added: (to, f) => '+1 → ' + to + ' × ' + f + ' min',
      removed: (to, f) => '−1 → ' + to + ' × ' + f + ' min', took: (n) => 'blok ponad plan wrócił do planu (zostało ' + n + ')',
      close: 'Zamknij', empty: 'brak zapisanych zmian',
    },
  };

  function openHist(task) {
    const dlg = $('#histDlg');
    if (!dlg) return;
    const L = HIST_L[lang] || HIST_L.en;
    const f = S.settings.focus;
    $('#histTitle').textContent = task.title;
    const bits = [L.planned(task.estimate || 0, f)];
    if (task.spent) bits.push(L.done(task.spent));
    if (task.over) bits.push(L.over(task.over));
    $('#histSummary').textContent = bits.join(' · ');
    const loc = lang === 'fr' ? 'fr-FR' : lang === 'pl' ? 'pl-PL' : 'en-GB';
    const fmt = (ts) => new Date(ts).toLocaleString(loc, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    const list = (task.hist || []).slice().sort((a, b) => b.ts - a.ts);
    $('#histList').innerHTML = list.length
      ? list.map((e) => {
          let what;
          if (e.how === 'new') what = L.created(e.to || 1, f);
          else if (e.how === 'over') what = L.took(e.to || 0);
          else if ((e.d || 0) > 0) what = L.added(e.to, f);
          else what = L.removed(e.to, f);
          const cls = (e.d || 0) > 0 ? 'hist-add' : (e.d || 0) < 0 ? 'hist-sub' : '';
          return '<li><b class="' + cls + '">' + escapeHtml(what) + '</b><span>' + escapeHtml(fmt(e.ts)) + '</span></li>';
        }).join('')
      : '<li><span>' + escapeHtml(L.empty) + '</span></li>';
    $('#histClose').textContent = L.close;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }

  /* the task list handlers work on both lists: the open ones and the Done group */
  function onTaskClick(e) {
    const li = e.target.closest('.task');
    if (!li) return;
    const id = Number(li.dataset.id);
    const task = S.tasks.find((t) => t.id === id);
    if (!task) return;

    if (e.target.closest('.task-check')) {
      task.done = !task.done;
      task.updatedAt = Date.now();
      if (task.done && S.activeTaskId === id) {
        switchFocusTask((S.tasks.find((t) => !t.done && t.id !== id) || S.tasks.find((t) => !t.done) || {}).id || null);
      }
    } else if (e.target.closest('.task-edit')) {
      renameTask(li, id);
      return;
    } else if (e.target.closest('.task-title')) {
      switchFocusTask(id);
    } else if (e.target.closest('.est-btn')) {
      const act = e.target.closest('.est-btn').dataset.act;
      if (act === 'inc') {
        // putting the plan back up first takes back the blocks done beyond it
        if ((task.over || 0) > 0) {
          task.over -= 1;
          task.spent = (task.spent || 0) + 1;
          logEst(task, 0, 'over');
        } else {
          const before = task.estimate || 0;
          task.estimate = Math.min(MAX_ESTIMATE, before + 1);
          if (task.estimate !== before) logEst(task, 1);
        }
      } else {
        const before = task.estimate || 0;
        task.estimate = Math.max(1, before - 1);
        if (task.estimate !== before) logEst(task, -1);
      }
    } else if (e.target.closest('.task-est-n')) {
      if (e.target.closest('.task-est-val')) return;   // typing the plan number
      openHist(task);
      return;
    } else return;

    task.updatedAt = Date.now();
    save(); panelsDirty = true; render();
  }

  /* the plan number can be typed directly ("20" then Enter); the stepper stays for +1/-1 */
  function onTaskEstInput(e) {
    const inp = e.target.closest('.task-est-val');
    if (!inp) return;
    const li = inp.closest('.task');
    const task = li ? S.tasks.find((t) => t.id === Number(li.dataset.id)) : null;
    if (!task) return;
    let target = parseInt(String(inp.value).replace(/[^\d]/g, ''), 10);
    if (!Number.isFinite(target)) target = task.estimate || 1;
    target = Math.min(MAX_ESTIMATE, Math.max(1, target));
    const before = task.estimate || 0;
    if (target !== before) {
      task.estimate = target;
      logEst(task, target - before, 'typed');
      task.updatedAt = Date.now();
      save();
      panelsDirty = true;
    }
    render();
  }

  function onTaskProjectChange(e) {
    if (e.target.closest('.task-rename')) { commitRename(true); return; }
    const sel = e.target.closest('.task-project');
    if (!sel) return;
    const li = sel.closest('.task');
    const task = S.tasks.find((t) => t.id === Number(li.dataset.id));
    if (!task) return;
    task.projectId = sel.value;
    task.updatedAt = Date.now();
    save(); panelsDirty = true; render();
  }

  ['#taskList', '#taskDone'].forEach((sel) => {
    const list = $(sel);
    if (!list) return;
    list.addEventListener('click', onTaskClick);
    list.addEventListener('dblclick', onTaskDblClick);
    list.addEventListener('keydown', (e) => {
      const estVal = e.target.closest('.task-est-val');
      if (estVal) {
        if (e.key === 'Enter') { e.preventDefault(); estVal.blur(); }
        else if (e.key === 'Escape') {
          e.preventDefault();
          const li = estVal.closest('.task');
          const tk = li ? S.tasks.find((x) => x.id === Number(li.dataset.id)) : null;
          estVal.value = String((tk && tk.estimate) || 1);
          estVal.blur();
        }
        return;
      }
      if (!e.target.closest('.task-rename')) return;
      if (e.key === 'Enter') { e.preventDefault(); commitRename(true); }
      else if (e.key === 'Escape') { e.preventDefault(); commitRename(false); }
    });
    list.addEventListener('focusout', (e) => {
      if (!e.target.closest('.task-rename') || renamingId == null) return;
      commitRename(true);
    });
    list.addEventListener('change', onTaskProjectChange);
    list.addEventListener('change', onTaskEstInput);
  });

  /* projects */
  $('#projPalette').addEventListener('click', (e) => {
    const sw = e.target.closest('.proj-swatch');
    if (!sw) return;
    newProjColor = sw.dataset.color;
    renderProjects();
  });

  $('#projForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#projName');
    const name = input.value.trim();
    if (!name) return;
    if (S.projects.some((p) => p.name.toLowerCase() === name.toLowerCase())) return;
    S.projects.push({ id: 'p' + Date.now().toString(36), name, color: newProjColor });
    newProjColor = PALETTE[S.projects.length % PALETTE.length].color;
    input.value = '';
    save(); panelsDirty = true; render();
  });

  $('#projList').addEventListener('change', (e) => {
    const row = e.target.closest('.proj-row');
    if (!row) return;
    const project = S.projects.find((p) => p.id === row.dataset.id);
    if (!project || project.locked) return;
    if (e.target.classList.contains('proj-name')) {
      const name = e.target.value.trim();
      project.name = name || project.name;
    } else if (e.target.classList.contains('proj-color')) {
      project.color = nearestPaletteColor(e.target.value);
      e.target.value = project.color;
    } else return;
    lastCubeSig = '';
    save(); panelsDirty = true; render();
  });

  $('#projList').addEventListener('click', (e) => {
    const del = e.target.closest('.proj-del');
    if (!del) return;
    const row = del.closest('.proj-row');
    const project = S.projects.find((p) => p.id === row.dataset.id);
    if (!project || project.locked) return;
    S.deleted = S.deleted || { tasks: [], projects: [] };
    S.deleted.projects.push(project.id);
    S.projects = S.projects.filter((p) => p.id !== project.id);
    S.tasks.forEach((t) => { if (t.projectId === project.id) { t.projectId = 'none'; t.updatedAt = Date.now(); } });
    save(); panelsDirty = true; render();
  });

  /* settings */
  if ($('#setLang')) {
    $('#setLang').addEventListener('change', (e) => {
      S.settings.lang = e.target.value;
      try {
        sessionStorage.setItem('cadence.afterLang', JSON.stringify({
          y: window.scrollY,
          settings: !!($('#settingsDetails') && $('#settingsDetails').open),
        }));
      } catch {}
      save();
      flushSave();
      location.reload();
    });
  }
  const bindNumber = (id, key) => {
    $(id).addEventListener('change', (e) => {
      const v = Math.min(Number(e.target.max), Math.max(Number(e.target.min), Number(e.target.value) || S.settings[key]));
      e.target.value = v;
      S.settings[key] = v;
      if (status === 'idle' && ((key === 'focus' && mode === 'focus') || (key === 'short' && mode === 'short') || (key === 'long' && mode === 'long'))) {
        remainingMs = durationMs(mode);
      }
      lastCubeSig = '';
      save(); panelsDirty = true; render();
    });
  };
  bindNumber('#setFocus', 'focus');
  bindNumber('#setShort', 'short');
  bindNumber('#setLong', 'long');
  bindNumber('#setCycles', 'cycles');

  const bindCheck = (id, key) => {
    $(id).addEventListener('change', (e) => { S.settings[key] = e.target.checked; save(); });
  };
  if ($('#setWater')) $('#setWater').addEventListener('change', (e) => {
    S.settings.water = e.target.checked; save();
    if (e.target.checked) waterLast = Date.now();
  });
  if ($('#setWaterMin')) $('#setWaterMin').addEventListener('change', (e) => {
    S.settings.waterMin = Number(e.target.value) || 60; save();
  });
  bindCheck('#setAutoBreak', 'autoBreak');
  bindCheck('#setAutoFocus', 'autoFocus');
  bindCheck('#setOverflow', 'overflowOn');
  bindCheck('#setSound', 'sound');
  $('#setGamification').addEventListener('change', (e) => {
    S.settings.gamification = e.target.checked; save(); applyGamification();
  });
  $('#setShare').addEventListener('change', (e) => {
    S.settings.shareCounts = e.target.checked; save();
    if (e.target.checked) flushOutbox();
  });
  window.addEventListener('online', () => flushOutbox());
  $('#trophyGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pin]');
    if (b) pinTrophy(b.dataset.pin);
  });
  $('#themeFilter').addEventListener('click', (e) => {
    const c = e.target.closest('[data-theme]');
    if (!c) return;
    S.ui.trophyTheme = c.dataset.theme; save(); panelsDirty = true; render();
  });

  /* tooltip over cubes */
  const tipEl = $('#cubeTip');
  $('#cubeField').addEventListener('pointermove', (e) => {
    const cube = e.target.closest('.cube');
    if (!cube) { tipEl.hidden = true; return; }
    tipEl.textContent = cube.dataset.tip || '';
    tipEl.hidden = false;
    // the tip wraps (max-width in CSS) and is clamped on both axes: it must stay inside the
    // window, which can be as narrow as the user makes the app
    const M = 10;
    const r = tipEl.getBoundingClientRect();
    let x = e.clientX - r.width / 2;
    let y = e.clientY - 10 - r.height;
    x = Math.max(M, Math.min(window.innerWidth - M - r.width, x));
    if (y < M) y = Math.min(window.innerHeight - M - r.height, e.clientY + 18);
    tipEl.style.left = Math.round(x) + 'px';
    tipEl.style.top = Math.round(y) + 'px';
  });
  $('#cubeField').addEventListener('pointerleave', () => { tipEl.hidden = true; });

  function applyTheme() {
    document.documentElement.dataset.theme = S.ui.theme;
    document.documentElement.dataset.accent = S.ui.accent;
    $('#themeBtn').textContent = S.ui.theme === 'dark' ? 'Light' : 'Dark';
    document.querySelectorAll('.accent-swatch').forEach((sw) => sw.classList.toggle('is-on', sw.dataset.accent === S.ui.accent));
  }
  $('#themeBtn').addEventListener('click', toggleTheme);
  document.querySelectorAll('.accent-swatch').forEach((sw) => sw.addEventListener('click', () => { S.ui.accent = sw.dataset.accent; save(); applyTheme(); }));


  document.addEventListener('keydown', (e) => {
    if (follower) return;
    const dlg = $('#shortcuts');
    if (dlg.open || $('#shareDlg').open) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === '?') { e.preventDefault(); openShortcuts(); }
    else if (e.code === 'Space') { e.preventDefault(); start(); }
    else if (e.key === '1') switchMode('focus');
    else if (e.key === '2') switchMode('short');
    else if (e.key === '3') switchMode('long');
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); $('#taskInput').focus(); }
    else if (e.key === 's' || e.key === 'S') { e.preventDefault(); toggleSettings(); }
    else if (e.key === 'a' || e.key === 'A') { e.preventDefault(); toggleArrange(); }
    else if (e.key === 'd' || e.key === 'D') { e.preventDefault(); toggleTheme(); }
  });

  /* re-run the pile sim when the field width changes */
  let resizeT = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { lastCubeSig = ''; panelsDirty = true; render(); }, 150);
  });
  /* the tray takes its height from the flex layout (it grows to match the Today card):
     when that height lands after the first paint, the heap must be simulated again —
     otherwise the cubes are placed for a taller tray and hide under the legend */
  if ('ResizeObserver' in window) {
    const fld = $('#cubeField');
    if (fld) {
      const ro = new ResizeObserver(() => {
        if (S.arranged) return;
        const w = fld.clientWidth, h = fld.clientHeight;
        if (!h) return;
        if (Math.abs(w - lastPileBox.w) > 1 || Math.abs(h - lastPileBox.h) > 1) {
          lastCubeSig = '';
          panelsDirty = true;
          render();
        }
      });
      ro.observe(fld);
    }
  }

  /* ---------- data: export / import / demo / erase ---------- */
  const pad2 = (n) => String(n).padStart(2, '0');
  const csvCell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const download = (name, text, type) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  function exportJson() {
    const payload = { app: 'cadence', version: 1, exportedAt: new Date().toISOString(), data: { ...metaOf(), sessions: S.sessions } };
    download('cadence-backup-' + dayKey(Date.now()) + '.json', JSON.stringify(payload, null, 2), 'application/json');
  }

  function exportCsv() {
    const head = ['date', 'startedAt', 'minutes', 'overflowMinutes', 'partial', 'project', 'task'];
    const rows = S.sessions.map((s) => {
      const d = new Date(s.ts);
      const date = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      return [date, d.toISOString(), s.minutes || Math.round((s.seconds || 0) / 60), s.overflowMin || 0, s.partial ? 'yes' : 'no', proj(s.projectId).name, s.taskTitle || ''].map(csvCell).join(',');
    });
    download('cadence-sessions-' + dayKey(Date.now()) + '.csv', head.join(',') + '\n' + rows.join('\n') + '\n', 'text/csv');
  }

  async function importJson(file) {
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { alert('That file is not valid JSON.'); return; }
    const src = parsed && parsed.data ? parsed.data : parsed;
    if (!src || typeof src !== 'object' || Array.isArray(src)) { alert('That file does not look like a Cadence backup.'); return; }
    if (!confirm('Replace all current Cadence data with this backup?')) return;
    const fresh = emptyState();

    // A backup is a file from outside: every field is typed here (an unseen id or colour
    // is replaced, not trusted), and the renderer escapes what it prints as well.
    const pick = (v, d) => (typeof v === 'string' && /^[a-z0-9_-]{1,24}$/i.test(v) ? v : d);
    const srcProjects = Array.isArray(src.projects) && src.projects.length ? src.projects.slice(0, 60) : null;
    const projects = (srcProjects || fresh.projects).map((raw, i) => {
      const pr = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      const id = safeId(pr.id) || ('p' + (Date.now() + i).toString(36));
      const out = { id, name: safeText(pr.name, 20) || 'Project', color: safeColor(pr.color) };
      if (pr.locked) out.locked = true;
      return out;
    });
    const projId = new Map();
    if (srcProjects) srcProjects.forEach((raw, i) => { if (raw && raw.id != null && projects[i]) projId.set(String(raw.id), projects[i].id); });
    const knownProj = new Set(projects.map((x) => x.id));

    const tasks = (Array.isArray(src.tasks) ? src.tasks : []).slice(0, 5000).map((raw, i) => {
      const t = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      const id = safeId(t.id) || String(Date.now() + i);
      const pid = projId.get(String(t.projectId)) || safeId(t.projectId);
      const hist = (Array.isArray(t.hist) ? t.hist : []).slice(-200).map((rawH) => {
        const h = rawH && typeof rawH === 'object' ? rawH : {};
        return { ts: safeInt(h.ts, 0, 9e15, 0), d: safeInt(h.d, -1000, 1000, 0), to: safeInt(h.to, 0, 9999, 0), how: safeText(h.how, 20) };
      });
      return {
        id,
        title: safeText(t.title, 120) || 'Task',
        estimate: safeInt(t.estimate, 0, 500, 1),
        done: !!t.done,
        projectId: knownProj.has(pid) ? pid : 'none',
        updatedAt: safeInt(t.updatedAt, 0, 9e15, 0) || safeInt(id, 0, 9e15, 0),
        spent: safeInt(t.spent, 0, 99999, 0),
        over: safeInt(t.over, 0, 99999, 0),
        hist,
      };
    });
    const taskIds = new Set(tasks.map((t) => String(t.id)));

    const sessions = (Array.isArray(src.sessions) ? src.sessions : []).slice(-50000)
      .filter((x) => x && typeof x === 'object' && !Array.isArray(x) && x.id != null)
      .map((x) => ({ ...JSON.parse(JSON.stringify(x)), id: safeId(x.id).slice(0, 60) || String(Math.random()).slice(2) }));

    const breaks = (Array.isArray(src.breaks) ? src.breaks : []).slice(-5000)
      .filter((x) => x && typeof x === 'object' && !Array.isArray(x))
      .map((x, i) => ({
        id: safeId(x.id).slice(0, 40) || ('b' + Date.now().toString(36) + i),
        kind: x.kind === 'long' ? 'long' : 'short',
        start: safeInt(x.start, 0, 9e15, 0) || safeInt(x.ts, 0, 9e15, 0),
        seconds: safeInt(x.seconds, 0, 36000, 0),
        planned: safeInt(x.planned, 0, 36000, 0),
        ts: safeInt(x.ts, 0, 9e15, 0),
        outcome: ['done', 'skipped', 'reset'].includes(x.outcome) ? x.outcome : 'done',
      }));

    const filled = {};
    if (src.filled && typeof src.filled === 'object' && !Array.isArray(src.filled)) {
      for (const [k, v] of Object.entries(src.filled).slice(0, 500)) {
        const key = safeId(k);
        const n = safeInt(v, 0, 99999, 0);
        if (key && n > 0) filled[key] = n;
      }
    }

    const st = src.settings && typeof src.settings === 'object' && !Array.isArray(src.settings) ? src.settings : {};
    const settings = {
      ...fresh.settings,
      focus: safeInt(st.focus, 1, 180, fresh.settings.focus),
      short: safeInt(st.short, 1, 60, fresh.settings.short),
      long: safeInt(st.long, 1, 120, fresh.settings.long),
      cycles: safeInt(st.cycles, 1, 12, fresh.settings.cycles),
      autoBreak: !!st.autoBreak,
      autoFocus: !!st.autoFocus,
      overflowOn: st.overflowOn !== false,
      sound: st.sound !== false,
      gamification: st.gamification !== false,
      shareCounts: !!st.shareCounts,
      lang: LANGS.some((l) => l.code === st.lang) ? st.lang : '',
    };

    const u = src.ui && typeof src.ui === 'object' && !Array.isArray(src.ui) ? src.ui : {};
    const ui = {
      ...fresh.ui,
      theme: THEMES.some((th) => th.id === u.theme) ? u.theme : fresh.ui.theme,
      accent: PALETTE.some((pl) => pl.id === u.accent) ? u.accent : fresh.ui.accent,
      trophyTheme: pick(u.trophyTheme, fresh.ui.trophyTheme),
      cubePeriod: pick(u.cubePeriod, fresh.ui.cubePeriod),
      timeTab: pick(u.timeTab, fresh.ui.timeTab),
      timeRange: pick(u.timeRange, fresh.ui.timeRange),
    };

    const rawProfile = src.profile && typeof src.profile === 'object' && !Array.isArray(src.profile) ? src.profile : null;
    const avatarOk = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]{20,200000}$/;
    const profile = rawProfile ? {
      name: safeText(rawProfile.name, 40),
      avatar: avatarOk.test(String(rawProfile.avatar || '')) ? String(rawProfile.avatar) : '',
      rank: safeInt(rawProfile.rank, 0, 1e9, 0),
      cardUrl: /^https:\/\/cadence\.happyto\.dev\/c\/[a-z0-9]{6,12}$/.test(String(rawProfile.cardUrl || '')) ? String(rawProfile.cardUrl) : '',
    } : null;

    const active = safeId(src.activeTaskId);
    const quest = typeof src.quest === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(src.quest) ? src.quest : null;

    S = {
      ...fresh,
      settings,
      ui,
      projects,
      tasks,
      sessions,
      breaks,
      filled,
      quest,
      questAt: safeInt(src.questAt, 0, 9e15, 0),
      profile,
      activeTaskId: taskIds.has(active) ? tasks.find((t) => String(t.id) === active).id : null,
      cycle: safeInt(src.cycle, 0, 12, 0),
    };
    if (db) { await idbClear('sessions'); await idbClear('meta'); }
    storedSessions.clear();
    await saveNow();
    location.reload();
  }

  async function eraseAll() {
    if (!confirm('Erase every session, task, project and trophy progress on this device? Export a backup first if you want to keep it.')) return;
    if (db) { await idbClear('sessions'); await idbClear('meta'); }
    storedSessions.clear();
    S = emptyState();
    await saveNow();
    location.reload();
  }

  async function loadDemo() {
    if (!confirm('Load the demo data? It replaces what is on this device.')) return;
    if (db) { await idbClear('sessions'); await idbClear('meta'); }
    storedSessions.clear();
    S = demoState();
    await saveNow();
    location.reload();
  }

  async function storageInfo() {
    const line = $('#storageLine');
    if (!line) return;
    let txt = db ? 'stored locally in IndexedDB · no account, no server' : 'IndexedDB unavailable — this browser will not keep your data';
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const e = await navigator.storage.estimate();
        const used = (e.usage || 0) / 1048576, quota = (e.quota || 0) / 1048576;
        txt += ' · ' + used.toFixed(2) + ' MB used of ' + Math.round(quota) + ' MB';
      }
      if (navigator.storage && navigator.storage.persisted) {
        txt += (await navigator.storage.persisted()) ? ' · persistent storage granted' : ' · best-effort storage — keep backups';
      }
    } catch {}
    line.textContent = txt;
  }

  function requestPersist() {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(() => storageInfo()); } catch {}
  }

  /* the desktop shell (Tauri) serves the files from its own bundle: no service worker */
  const isTauri = () => !!(window.__TAURI__ || window.__TAURI_INTERNALS__);

  function registerServiceWorker() {
    if (isTauri()) return;
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  }

  $('#btnExport').addEventListener('click', exportJson);
  $('#btnCsv').addEventListener('click', exportCsv);
  $('#importFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importJson(f);
    e.target.value = '';
  });
  $('#btnDemo').addEventListener('click', loadDemo);
  $('#btnResetAll').addEventListener('click', eraseAll);

  /* install prompt (Chrome / Edge offer it once the PWA criteria are met) */
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvt = e;
    const row = $('#installRow');
    if (row) row.hidden = false;
  });
  $('#btnInstall').addEventListener('click', async () => {
    if (!installEvt) return;
    installEvt.prompt();
    installEvt = null;
    $('#installRow').hidden = true;
  });

  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });

  /* ---------- encrypted sync between devices ----------
     Everything is encrypted here with a key derived from the sync code + the secret
     phrase; the server only ever sees a base64 blob and a version number. */
  const SYNC_STORE = 'cadence.sync';
  const syncCfg = () => { try { return JSON.parse(localStorage.getItem(SYNC_STORE) || 'null'); } catch { return null; } };
  const setSyncCfg = (c) => { try { if (c) localStorage.setItem(SYNC_STORE, JSON.stringify(c)); else localStorage.removeItem(SYNC_STORE); } catch {} };
  const normCode = (s) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const b64enc = (buf) => { let out = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) out += String.fromCharCode(b[i]); return btoa(out); };
  const b64dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const syncKeyPut = (key) => idbPut('keys', key, 'sync');
  const syncKeyGet = () => idbGet('keys', 'sync');
  const syncKeyDel = () => idbDel('keys', 'sync');

  async function syncDerive(pass, code) {
    const enc = new TextEncoder();
    const salt = await crypto.subtle.digest('SHA-256', enc.encode('cadence-sync:' + normCode(code)));
    const material = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    // the key is not extractable: it lives in IndexedDB as a CryptoKey, never as a string
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 300000, hash: 'SHA-256' }, material,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  /* the phrase is typed on different systems: macOS can hand out NFD (a + combining
     circumflex), Linux/Windows NFC (precomposed), and a stray trailing space happens.
     Derive one key per form and keep the first that opens the vault. */
  function syncPassVariants(pass) {
    const raw = String(pass == null ? '' : pass);
    const out = [];
    const add = (x) => { if (x && !out.includes(x)) out.push(x); };
    add(raw);
    add(raw.trim());
    try {
      add(raw.normalize('NFC'));
      add(raw.trim().normalize('NFC'));
      add(raw.normalize('NFD'));
      add(raw.trim().normalize('NFD'));
    } catch {}
    return out;
  }
  async function syncKeysFromPhrase(pass, code) {
    const keys = [];
    for (const p of syncPassVariants(pass)) keys.push(await syncDerive(p, code));
    return keys;
  }
  async function syncOpenWith(keys, blob) {
    for (const k of keys) {
      try {
        const snap = await syncDecrypt(k, blob);
        return { key: k, snap };
      } catch {}
    }
    return null;
  }

  async function syncImportKey(rawB64) {
    return crypto.subtle.importKey('raw', b64dec(rawB64), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function syncGzip(bytes, deflate) {
    if (!('CompressionStream' in window) || !('DecompressionStream' in window)) return null;
    try {
      const cs = deflate ? new DecompressionStream('gzip') : new CompressionStream('gzip');
      const stream = new Blob([bytes]).stream().pipeThrough(cs);
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch { return null; }
  }
  async function syncEncrypt(key, obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    const gz = await syncGzip(raw, false);
    const plain = gz || raw;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
    const out = new Uint8Array(13 + ct.length);
    out[0] = gz ? 1 : 0;
    out.set(iv, 1);
    out.set(ct, 13);
    return b64enc(out);
  }
  async function syncDecrypt(key, blobB64) {
    const all = b64dec(blobB64);
    const flag = all[0];
    const iv = all.slice(1, 13);
    const ct = all.slice(13);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
    const bytes = flag === 1 ? (await syncGzip(plain, true)) || plain : plain;
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function syncCall(body) {
    const res = await fetch(STATS_BASE + '/v1/sync.json', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, json };
  }

  function syncSnapshot() {
    return {
      v: 1,
      projects: S.projects,
      tasks: S.tasks,
      sessions: S.sessions,
      breaks: S.breaks || [],
      filled: S.filled || {},
      quest: S.quest || null,
      questAt: S.questAt || 0,
      profile: S.profile || null,
      deleted: S.deleted || { tasks: [], projects: [] },
      runtime: S.runtime || null,
      runtimeAt: S.runtimeAt || 0,
    };
  }

  function mergeSnapshot(local, remote) {
    const delT = new Set([...(local.deleted?.tasks || []), ...(remote.deleted?.tasks || [])]);
    const delP = new Set([...(local.deleted?.projects || []), ...(remote.deleted?.projects || [])]);

    const sMap = new Map();
    [...local.sessions, ...remote.sessions].forEach((s) => {
      const cur = sMap.get(s.id);
      if (!cur) sMap.set(s.id, s);
      else if ((s.overflowSeconds || 0) > (cur.overflowSeconds || 0)) sMap.set(s.id, { ...cur, ...s });
    });

    const tMap = new Map();
    [...local.tasks, ...remote.tasks].forEach((t) => {
      const cur = tMap.get(t.id);
      const a = Number(t.updatedAt || t.id || 0);
      const b = cur ? Number(cur.updatedAt || cur.id || 0) : -1;
      if (!cur || a >= b) {
        // keep the estimate histories of both sides: a change made on another device is not lost
        if (cur && Array.isArray(cur.hist) && Array.isArray(t.hist)) {
          const byKey = new Map();
          [...cur.hist, ...t.hist].forEach((e) => { if (e && typeof e.ts === 'number') byKey.set(e.ts + ':' + (e.d || 0) + ':' + (e.to || 0), e); });
          t = { ...t, hist: [...byKey.values()].sort((x, y) => x.ts - y.ts).slice(-80) };
        } else if (cur && Array.isArray(cur.hist) && !Array.isArray(t.hist)) {
          t = { ...t, hist: cur.hist };
        }
        tMap.set(t.id, t);
      }
    });
    delT.forEach((id) => tMap.delete(id));

    const pMap = new Map();
    [...local.projects, ...remote.projects].forEach((p) => {
      const cur = pMap.get(p.id);
      if (!cur || Number(p.updatedAt || 0) >= Number(cur.updatedAt || 0)) pMap.set(p.id, p);
    });
    delP.forEach((id) => pMap.delete(id));
    if (!pMap.has('none') && local.projects[0]) pMap.set('none', local.projects[0]);

    const bMap = new Map();
    [...(local.breaks || []), ...(remote.breaks || [])].forEach((b) => {
      if (!b || typeof b !== 'object' || b.id == null) return;
      const cur = bMap.get(b.id);
      if (!cur) bMap.set(b.id, b);
      else {
        // same break on both sides: the longer active time (or a done outcome) wins
        const rank = (x) => (x.outcome === 'done' ? 1e9 : 0) + (Number(x.seconds) || 0);
        if (rank(b) > rank(cur)) bMap.set(b.id, b);
      }
    });
    const breaks = [...bMap.values()].sort((a, b) => Number(a.start || a.ts || 0) - Number(b.start || b.ts || 0)).slice(-5000);

    const filled = {};
    new Set([...Object.keys(local.filled || {}), ...Object.keys(remote.filled || {})]).forEach((k) => {
      filled[k] = Math.max((local.filled || {})[k] || 0, (remote.filled || {})[k] || 0);
    });

    return {
      v: 1,
      projects: [...pMap.values()],
      tasks: [...tMap.values()],
      sessions: [...sMap.values()].sort((a, b) => a.ts - b.ts),
      breaks,
      filled,
      // an unpin is a change as much as a pin: the most recent decision wins, not "who has one"
      quest: Number(local.questAt || 0) >= Number(remote.questAt || 0) ? (local.quest || null) : (remote.quest || null),
      questAt: Math.max(Number(local.questAt || 0), Number(remote.questAt || 0)),
      profile: (local.profile && (local.profile.name || local.profile.avatar || local.profile.rank)) ? local.profile : (remote.profile || local.profile || null),
      deleted: { tasks: [...delT], projects: [...delP] },
      // the block in progress travels too: the most recently touched runtime wins
      runtime: (Number(local.runtimeAt || 0) >= Number(remote.runtimeAt || 0) ? local.runtime : remote.runtime) || null,
      runtimeAt: Math.max(Number(local.runtimeAt || 0), Number(remote.runtimeAt || 0)),
    };
  }

  function applySnapshot(m) {
    S.projects = m.projects;
    S.tasks = m.tasks;
    S.sessions = m.sessions;
    if (Array.isArray(m.breaks)) S.breaks = m.breaks;
    S.filled = m.filled;
    S.quest = m.quest;
    S.questAt = Number(m.questAt || S.questAt || 0);
    S.profile = m.profile || S.profile;
    S.deleted = m.deleted || { tasks: [], projects: [] };
    if (!S.activeTaskId || !S.tasks.some((t) => t.id === S.activeTaskId)) {
      S.activeTaskId = (S.tasks.find((t) => !t.done) || {}).id || null;
    }
    if (m.runtimeAt && Number(m.runtimeAt) > Number(S.runtimeAt || 0)) {
      S.runtime = m.runtime || null;
      S.runtimeAt = Number(m.runtimeAt);
      applySyncedRuntime();
    }
    panelsDirty = true;
    render();
    save();
  }

  /* a block started on another device is mirrored here: the countdown runs, the screen
     follows, but this device never records the session (the one that started it does) */
  let mirrored = false;

  function applySyncedRuntime() {
    const r = S.runtime;
    if (!r || !['focus', 'short', 'long'].includes(r.mode)) {
      if (mirrored || status !== 'idle') {
        stopLoop();
        status = 'idle';
        remainingMs = durationMs(mode);
        mirrored = false;
        renderTimer();
      }
      return;
    }
    if (r.origin && r.origin === S.installId && (status === 'running' || status === 'paused' || status === 'overflow')) return;
    // a block paused on this device stays paused: a synced "running" one must not start it again
    if (status === 'paused' && r.status === 'running') return;

    stopLoop();
    mode = r.mode;
    elapsedMs = r.elapsedMs || 0;
    focusParts = Array.isArray(r.parts) ? r.parts.slice() : [];
    partMs = r.partMs || 0;
    partTaskId = r.partTaskId !== undefined ? r.partTaskId : (S.activeTaskId || null);
    mirrored = true;

    if (r.status === 'running' && typeof r.endsAt === 'number') {
      const left = r.endsAt - Date.now();
      if (left > 0) {
        remainingMs = left;
        status = 'running';
        startLoop();
      } else {
        status = 'idle';
        remainingMs = durationMs(mode);
        mirrored = false;
        window.setTimeout(() => syncNow(), 1500);
      }
    } else if (r.status === 'paused') {
      status = 'paused';
      remainingMs = typeof r.remainingMs === 'number' ? r.remainingMs : durationMs(mode);
      mirrored = true;
    } else if (r.status === 'overflow') {
      status = 'overflow';
      overflowMs = r.overflowMs || 0;
      overflowSessionId = r.overflowSessionId || null;
      startLoop();
    } else {
      status = 'idle';
      remainingMs = durationMs(mode);
      mirrored = false;
    }
    panelsDirty = true;
    render();
  }

  /* the mirrored block reached zero: do not record anything, just pull the owner's state */
  function endMirrored() {
    stopLoop();
    status = 'idle';
    remainingMs = durationMs(mode);
    overflowMs = 0;
    mirrored = false;
    render();
    window.setTimeout(() => syncNow(), 2000);
  }

  let syncSoon = null;
  function requestSync(delay = 2500) {
    if (follower || !syncCfg()) return;
    if (syncSoon) clearTimeout(syncSoon);
    syncSoon = window.setTimeout(() => { syncSoon = null; syncNow(); }, delay);
  }

  let syncing = false;
  function setSyncStatus(text) {
    const el = $('#syncStatus');
    if (el) el.textContent = translate(text, lang);
  }
  function refreshSyncUi() {
    const cfg = syncCfg();
    const row = $('#syncRow');
    const form = $('#syncForm');
    if (row) row.hidden = !cfg;
    if (form) form.hidden = !!cfg;
    if (!cfg && $('#syncChangeForm')) $('#syncChangeForm').hidden = true;
    if (window.__cadSyncTyped) window.__cadSyncTyped();
    const st = $('#syncState');
    if (cfg) {
      if ($('#syncCode')) $('#syncCode').value = cfg.code.replace(/(.{4})(?=.)/g, '$1-');
      if (st) st.textContent = translate('Connected', lang) + ' · ' + cfg.code.replace(/(.{4})(?=.)/g, '$1-') + ' · ' + translate('last sync', lang) + ' ' + (cfg.lastSync ? new Date(cfg.lastSync).toLocaleTimeString() : translate('never', lang));
    }
  }

  async function syncNow(manual) {
    const cfg = syncCfg();
    if (speed > 1) return;   // a fast-forward tab is for watching the animation only
    if (!cfg || syncing || follower) return;
    syncing = true;
    try {
      setSyncStatus('Syncing…');
      let key = await syncKeyGet();
      if (!key && cfg.raw) {
        // older installs kept the raw key in localStorage: import it once, then forget it
        key = await syncImportKey(cfg.raw);
        await syncKeyPut(key);
        const { raw, ...rest } = cfg;
        setSyncCfg(rest);
      }
      if (!key) throw new Error('no sync key on this device — type the secret phrase again');
      const got = await syncCall({ code: cfg.code, op: 'get' });
      if (got.status !== 200 || !got.json) throw new Error('pull ' + got.status);
      let remote = null;
      if (got.json.exists && got.json.blob) remote = await syncDecrypt(key, got.json.blob);

      const local = syncSnapshot();
      const merged = remote ? mergeSnapshot(local, remote) : local;
      const changedLocal = JSON.stringify(merged) !== JSON.stringify(local);
      const changedRemote = JSON.stringify(merged) !== JSON.stringify(remote || null);
      let version = got.json.version || 0;

      // what the server had adds something we did not have: take it in
      if (remote && changedLocal) applySnapshot(merged);

      if (changedRemote) {
        let blob = await syncEncrypt(key, syncSnapshot());
        let put = await syncCall({ code: cfg.code, op: 'put', blob, baseVersion: version });
        if (put.status === 409 && put.json && put.json.blob) {
          // another device pushed meanwhile: decrypt, merge, push on top
          const other = await syncDecrypt(key, put.json.blob);
          applySnapshot(mergeSnapshot(syncSnapshot(), other));
          blob = await syncEncrypt(key, syncSnapshot());
          put = await syncCall({ code: cfg.code, op: 'put', blob, baseVersion: put.json.version });
        }
        if (put.status !== 200 || !put.json) throw new Error('push ' + put.status);
        version = put.json.version;
      }

      setSyncCfg({ ...cfg, version, lastSync: Date.now() });
      refreshSyncUi();
      const ns = S.sessions.length, nt = S.tasks.length;
      setSyncStatus('Synced at ' + new Date().toLocaleTimeString() + ' · ' + ns + (ns === 1 ? ' session' : ' sessions') + ' · ' + nt + (nt === 1 ? ' task' : ' tasks'));
    } catch (e) {
      const why = e && e.name === 'OperationError' ? 'wrong secret phrase or unreadable vault'
        : (e && e.message ? e.message : 'error');
      setSyncStatus('Sync failed (' + why + ') — will retry');
    } finally {
      syncing = false;
    }
  }

  function randomSyncCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const r = crypto.getRandomValues(new Uint8Array(12));
    let s = '';
    for (const x of r) s += A[x % A.length];
    return s.replace(/(.{4})(?=.)/g, '$1-');
  }

  async function connectSync(code, pass, creating) {
    const norm = normCode(code);
    if (norm.length !== 12) { setSyncStatus('A sync code has 12 characters.'); return; }
    if (!pass || pass.length < 8) { setSyncStatus('Use a secret phrase of at least 8 characters.'); return; }
    setSyncStatus('Deriving the key…');
    const keys = creating ? [await syncDerive(pass, norm)] : await syncKeysFromPhrase(pass, norm);
    let derivedKey = keys[0];

    // joining: the vault must already exist and the phrase must open it. A mistyped code
    // used to create a second, empty vault and report a happy “Synced · 0 sessions”.
    if (!creating) {
      const got = await syncCall({ code: norm, op: 'get' });
      if (got.status !== 200 || !got.json) { setSyncStatus('Server unreachable — try again in a moment.'); return; }
      if (!got.json.exists) {
        setSyncStatus('No vault with that code — check the 12 characters (dashes and letters) or press “Create code” on the device that has your data.');
        return;
      }
      const opened = await syncOpenWith(keys, got.json.blob);
      if (!opened) {
        setSyncStatus('Wrong secret phrase for this code.');
        return;
      }
      derivedKey = opened.key;
    }

    await syncKeyPut(derivedKey);
    setSyncCfg({ code: norm, version: 0, lastSync: 0 });
    refreshSyncUi();
    await syncNow(true);
  }

  if ($('#syncCreate')) {
    $('#syncCreate').addEventListener('click', () => {
      const empty = !S.sessions.length && !S.tasks.length;
      if (empty && !window.confirm('This device has no data yet. “Create code” starts a brand new vault: if your data is on another device, cancel and use Join with that device\'s code.')) return;
      const code = randomSyncCode();
      if ($('#syncCode')) $('#syncCode').value = code;
      connectSync(code, ($('#syncPass') || {}).value || '', true);
    });
    $('#syncJoin').addEventListener('click', () => connectSync(($('#syncCode') || {}).value, ($('#syncPass') || {}).value, false));

    /* typing a code or a phrase means you are joining: the Create button steps aside
       (it comes back when both fields are empty again) */
    const syncCreateBtn = $('#syncCreate'), syncCodeIn = $('#syncCode'), syncPassIn = $('#syncPass');
    const syncTyped = () => {
      if (!syncCreateBtn) return;
      syncCreateBtn.hidden = !!(syncCodeIn && syncCodeIn.value.trim()) || !!(syncPassIn && syncPassIn.value);
    };
    if (syncCodeIn) syncCodeIn.addEventListener('input', syncTyped);
    if (syncPassIn) syncPassIn.addEventListener('input', syncTyped);
    window.__cadSyncTyped = syncTyped;

    /* secret phrase field: masked by CSS (text input) so macOS dead keys compose, with a Show/Hide toggle */
    const passIn = $('#syncPass');
    const passToggle = $('#syncPassToggle');
    if (passIn && passToggle) {
      const maskByCss = (() => { try { return CSS.supports('-webkit-text-security', 'disc') || CSS.supports('text-security', 'disc'); } catch { return false; } })();
      let revealed = false;
      const applyPassMode = (focusThat) => {
        if (maskByCss) {
          passIn.type = 'text';
          passIn.classList.toggle('is-revealed', revealed);
        } else {
          passIn.type = revealed ? 'text' : 'password';
        }
        passToggle.setAttribute('aria-pressed', String(revealed));
        passToggle.textContent = translate(revealed ? 'Hide' : 'Show', lang);
        const lab = translate(revealed ? 'Hide secret phrase' : 'Show secret phrase', lang);
        passToggle.setAttribute('aria-label', lab);
        passToggle.title = lab;
        if (focusThat) {
          passIn.focus({ preventScroll: true });
          try { passIn.setSelectionRange(passIn.value.length, passIn.value.length); } catch {}
        }
      };
      passToggle.addEventListener('click', () => { revealed = !revealed; applyPassMode(true); });
      applyPassMode(false);
      window.__cadPassMode = applyPassMode;   // called again when the language changes
    }
    $('#syncNow').addEventListener('click', () => syncNow(true));
    /* change the secret phrase: open the vault with the current phrase, re-encrypt it with
       the new key for the same code, upload it, then forget the old key. Other devices
       need the new phrase from then on. */
    const changeForm = $('#syncChangeForm');
    const showChangeForm = (open) => {
      if (!changeForm) return;
      changeForm.hidden = !open;
      if (open) {
        for (const id of ['#syncCurPass', '#syncNewPass']) if ($(id)) $(id).value = '';
        if ($('#syncCurPass')) $('#syncCurPass').focus();
      }
    };
    async function changeSecretPhrase() {
      const cfg = syncCfg();
      if (!cfg || syncing) return;
      const cur = ($('#syncCurPass') || {}).value || '';
      const next = ($('#syncNewPass') || {}).value || '';
      if (!cur) { setSyncStatus('Type the current secret phrase first.'); return; }
      if (next.length < 8) { setSyncStatus('Use a secret phrase of at least 8 characters.'); return; }
      if (cur === next) { setSyncStatus('The new secret phrase is the same as the current one.'); return; }
      syncing = true;
      try {
        setSyncStatus('Deriving the key…');
        const got = await syncCall({ code: cfg.code, op: 'get' });
        if (got.status !== 200 || !got.json) throw new Error('pull ' + got.status);
        if (!got.json.exists || !got.json.blob) throw new Error('no vault');
        const oldKeys = await syncKeysFromPhrase(cur, cfg.code);
        const opened = await syncOpenWith(oldKeys, got.json.blob);
        if (!opened) { setSyncStatus('Wrong current secret phrase.'); return; }
        const merged = mergeSnapshot(syncSnapshot(), opened.snap);
        const newKey = await syncDerive(next, cfg.code);
        let blob = await syncEncrypt(newKey, merged);
        let put = await syncCall({ code: cfg.code, op: 'put', blob, baseVersion: got.json.version || 0 });
        if (put.status === 409 && put.json && put.json.blob) {
          // another device pushed with the old phrase meanwhile: merge its state, push again
          const other = await syncOpenWith(oldKeys, put.json.blob);
          if (!other) throw new Error('conflict');
          blob = await syncEncrypt(newKey, mergeSnapshot(merged, other.snap));
          put = await syncCall({ code: cfg.code, op: 'put', blob, baseVersion: put.json.version });
        }
        if (put.status !== 200 || !put.json) throw new Error('push ' + put.status);
        await syncKeyPut(newKey);
        applySnapshot(merged);
        setSyncCfg({ ...cfg, version: put.json.version, lastSync: Date.now() });
        showChangeForm(false);
        refreshSyncUi();
        setSyncStatus('Secret phrase changed — enter the new phrase on your other devices.');
      } catch (e) {
        setSyncStatus('Change failed — ' + (e && e.message ? e.message : 'try again'));
      } finally {
        syncing = false;
      }
    }
    if ($('#syncChange')) $('#syncChange').addEventListener('click', () => showChangeForm(true));
    if ($('#syncChangeCancel')) $('#syncChangeCancel').addEventListener('click', () => showChangeForm(false));
    if ($('#syncChangeSave')) $('#syncChangeSave').addEventListener('click', changeSecretPhrase);

    $('#syncOff').addEventListener('click', () => {
      setSyncCfg(null);
      syncKeyDel();
      refreshSyncUi();
      if ($('#syncCode')) $('#syncCode').value = '';
      if ($('#syncPass')) $('#syncPass').value = '';
      if (window.__cadSyncTyped) window.__cadSyncTyped();
      setSyncStatus('This device is disconnected from sync — its data stays here.');
    });
  }

  /* ---------- community counters: opt-in, anonymous, aggregate only ---------- */
  const APP_VERSION = 'v1.4.0';
  const STATS_BASE = 'https://cadence.happyto.dev';

  /* ---------- Telegram Mini App + the tip jar (Telegram Stars) ----------
     Cadence runs as a Telegram Mini App with no code change: Telegram opens this same
     page in its WebView and injects its SDK. The tip jar is optional and never gives an
     advantage — it only says thanks; the bot's webhook records the stars anonymously. */
  let tgApp = null;
  let tipInfo = null;
  const TIP_L = {
    en: {
      supporters: (n, s) => n + ' supporter' + (n === 1 ? '' : 's') + ' · ' + s + ' ★ so far',
      thanks: 'Thank you — that keeps the cubes coming.',
      cancelled: 'Nothing was paid. Maybe next time!',
      failed: 'The payment did not go through. Nothing was charged.',
      pending: 'Payment pending — Telegram will confirm it in a moment.',
      error: 'The tip jar is closed right now. Try again later.',
      supported: '♥ Supporter',
    },
    fr: {
      supporters: (n, s) => n + ' soutien' + (n === 1 ? '' : 's') + ' · ' + s + ' ★ à ce jour',
      thanks: 'Merci — ça fait tourner les cubes.',
      cancelled: 'Rien n’a été payé. Ce sera pour une prochaine fois !',
      failed: 'Le paiement n’est pas passé. Rien n’a été débité.',
      pending: 'Paiement en cours — Telegram va confirmer dans un instant.',
      error: 'La boîte à pourboire est fermée pour le moment. Réessaie plus tard.',
      supported: '♥ Soutien',
    },
    pl: {
      supporters: (n, s) => n + ' wspierając' + (n === 1 ? 'y' : 'ych') + ' · ' + s + ' ★ do tej pory',
      thanks: 'Dziękujemy — to sprawia, że kostki dalej rosną.',
      cancelled: 'Nic nie zapłacono. Może następnym razem!',
      failed: 'Płatność nie przeszła. Nic nie zostało pobrane.',
      pending: 'Płatność w toku — Telegram potwierdzi za chwilę.',
      error: 'Skarbonka jest teraz zamknięta. Spróbuj później.',
      supported: '♥ Wspierający',
    },
  };
  const isTelegram = () =>
    /tgWebApp/i.test(location.hash) || /Telegram/i.test(navigator.userAgent) || /[?&]tg=1/.test(location.search)
    || !!(window.Telegram && window.Telegram.WebApp && (window.Telegram.WebApp.initData || window.Telegram.WebApp.platform));

  function loadTgSdk() {
    return new Promise((resolve) => {
      if (window.Telegram && window.Telegram.WebApp) return resolve(window.Telegram.WebApp);
      const s = document.createElement('script');
      s.src = 'https://telegram.org/js/telegram-web-app.js';
      s.onload = () => resolve((window.Telegram && window.Telegram.WebApp) || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
  }

  async function initTelegram() {
    if (!isTelegram()) return;
    const tg = await loadTgSdk();
    if (!tg) return;
    tgApp = tg;
    try { tg.ready(); if (tg.expand) tg.expand(); } catch {}
    try {
      // follow Telegram's dark mode the first time; afterwards the app's own setting wins
      if (!localStorage.getItem('cadence.tgInit')) {
        localStorage.setItem('cadence.tgInit', '1');
        if (tg.colorScheme === 'dark' && S.ui.theme !== 'dark') { S.ui.theme = 'dark'; applyTheme(); save(); }
      }
      if (tg.setHeaderColor) tg.setHeaderColor(S.ui.theme === 'dark' ? '#15120e' : '#f5f1e8');
    } catch {}
  }

  function renderTipBtn() {
    const btn = $('#btnTip');
    if (!btn) return;
    const L = TIP_L[lang] || TIP_L.en;
    let sup = null;
    try { sup = JSON.parse(localStorage.getItem('cadence.supporter') || 'null'); } catch {}
    if (sup) btn.textContent = L.supported;
    if (tipInfo && tipInfo.enabled) btn.hidden = false;
  }

  async function loadTipInfo() {
    try {
      const r = await fetch(STATS_BASE + '/v1/tips.json', { cache: 'no-store' });
      if (!r.ok) return;
      tipInfo = await r.json();
    } catch { return; }
    renderTipBtn();
    const L = TIP_L[lang] || TIP_L.en;
    const cnt = $('#tipCount');
    if (cnt) {
      if (tipInfo && tipInfo.supporters > 0) { cnt.hidden = false; cnt.textContent = L.supporters(tipInfo.supporters, tipInfo.stars); }
      else cnt.hidden = true;
    }
    const row = $('#tipAmounts');
    if (row && tipInfo && Array.isArray(tipInfo.amounts) && tipInfo.amounts.length) {
      row.innerHTML = tipInfo.amounts
        .map((n, i) => '<button class="btn' + (i === tipInfo.amounts.length - 1 ? ' ghost' : '') + '" type="button" data-stars="' + Number(n) + '">' + Number(n) + ' ★</button>')
        .join('');
    }
    const input = $('#tipCustom');
    if (input && tipInfo) {
      input.min = String(tipInfo.min || 10);
      input.max = String(tipInfo.max || 10000);
      const X = TIP_EXTRA[lang] || TIP_EXTRA.en;
      input.title = X.range(tipInfo.min || 10, tipInfo.max || 10000);
    }
    tipEquiv();
    renderTipLinks();
  }

  const TIP_EXTRA = {
    en: {
      equiv: (list) => list.join(' · ') + ' for Cadence (Telegram pays 0.013 $ per ★; its checkout shows the exact price)',
      custom: (n, usd) => n + ' ★ ≈ ' + usd,
      others: 'Other ways to help',
      range: (a, b) => 'from ' + a + ' to ' + b + ' ★',
    },
    fr: {
      equiv: (list) => list.join(' · ') + ' pour Cadence (Telegram verse 0,013 $ par ★ ; sa caisse affiche le prix exact)',
      custom: (n, usd) => n + ' ★ ≈ ' + usd,
      others: 'Autres façons d’aider',
      range: (a, b) => 'de ' + a + ' à ' + b + ' ★',
    },
    pl: {
      equiv: (list) => list.join(' · ') + ' dla Cadence (Telegram wypłaca 0,013 $ za ★; jego kasa pokazuje dokładną cenę)',
      custom: (n, usd) => n + ' ★ ≈ ' + usd,
      others: 'Inne sposoby pomocy',
      range: (a, b) => 'od ' + a + ' do ' + b + ' ★',
    },
  };

  function fmtUsd(v) {
    const loc = lang === 'fr' ? 'fr-FR' : lang === 'pl' ? 'pl-PL' : 'en-GB';
    try { return new Intl.NumberFormat(loc, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(v); }
    catch { return '$' + v.toFixed(2); }
  }

  function tipEquiv() {
    const el = $('#tipInfo');
    if (!el || !tipInfo || !tipInfo.rate) return;
    const X = TIP_EXTRA[lang] || TIP_EXTRA.en;
    const rate = Number(tipInfo.rate) || 0.013;
    const input = $('#tipCustom');
    const custom = input ? Number(input.value) : 0;
    const text = custom >= (tipInfo.min || 10)
      ? X.custom(custom, fmtUsd(custom * rate))
      : X.equiv((tipInfo.amounts || []).map((n) => n + ' ★ ≈ ' + fmtUsd(n * rate)));
    el.dataset.tip = text;
    el.setAttribute('aria-label', text);
    if (el.hasAttribute('title')) el.removeAttribute('title');   // our own bubble, 300 ms, not the browser's 2 s title
  }

  /* small monochrome marks, drawn inline: the link says its name, the mark just helps */
  const TIP_ICONS = {
    revolut: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M5 3h9.2c3.7 0 6.3 2.2 6.3 5.7 0 2.7-1.5 4.6-4 5.4l4.6 6.9h-5.4l-3.9-6.2H10V21H5V3zm5 4.2v4.6h3.9c1.5 0 2.5-.9 2.5-2.3s-1-2.3-2.5-2.3H10z"/></svg>',
    kofi: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h12v6.5A4.5 4.5 0 0 1 11.5 19h-3A4.5 4.5 0 0 1 4 14.5V8z"/><path d="M16 9.5h1.8a2.7 2.7 0 0 1 0 5.4H16"/><path d="M10 5.2c-.9-1 .9-1.6 0-2.7"/></svg>',
    paypal: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8.7 3h5.5c2.9 0 4.6 1.5 4.3 4-.4 3-2.4 4.5-5.3 4.5h-2l-.8 4.9H7l1.7-13.4zm2.3 2.3-.5 4h1.8c1.4 0 2.3-.7 2.5-2 .1-1.3-.7-2-2-2h-1.8z"/></svg>',
    liberapay: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 20.5 4.6 13a4.9 4.9 0 0 1 7-6.9l.4.4.4-.4a4.9 4.9 0 1 1 7 6.9L12 20.5z"/></svg>',
  };

  function renderTipLinks() {
    const el = $('#tipLinks');
    if (!el) return;
    // Telegram wants its Stars for anything paid inside a bot or a mini app: no external
    // link there. The browser and the desktop app get the other ways too.
    const links = (!tgApp && tipInfo && Array.isArray(tipInfo.links)) ? tipInfo.links : [];
    if (!links.length) { el.hidden = true; el.textContent = ''; return; }
    const X = TIP_EXTRA[lang] || TIP_EXTRA.en;
    el.hidden = false;
    el.innerHTML = escapeHtml(X.others) + ': ' + links
      .map((l) => {
        const icon = TIP_ICONS[String(l.name || '').toLowerCase().replace(/[-\s]/g, '')] || '';
        return '<a href="' + escapeHtml(l.url) + '" target="_blank" rel="noopener">' + icon + escapeHtml(l.name) + '</a>';
      })
      .join(' · ');
  }

  function tipNote(msg, error) {
    const note = $('#tipNote');
    if (!note) return;
    note.textContent = msg || '';
    note.classList.toggle('is-error', !!error);
  }

  function openTip(message) {
    const dlg = $('#tipDlg');
    if (!dlg) return;
    tipNote(message || '');
    tipEquiv();
    renderTipLinks();
    if (dlg.showModal) dlg.showModal();
    if (!tipInfo) loadTipInfo();
  }

  /* ---------- a rare, courteous ask: at a milestone, once per week at most ---------- */
  const NUDGE_L = {
    en: {
      cubes: (n) => n + ' cubes stacked — nice. Cadence is free and has no ads: a tip in Telegram Stars (from 50) keeps the server alive.',
      trophy: (name) => '“' + name + '” is complete! Cadence stays free and ad-free: a tip in Telegram Stars (from 50) keeps the server alive.',
    },
    fr: {
      cubes: (n) => n + ' cubes empilés — joli. Cadence est libre et sans pub : un pourboire en Telegram Stars (dès 50) fait vivre le serveur.',
      trophy: (name) => '« ' + name + ' » est terminé ! Cadence reste libre et sans pub : un pourboire en Telegram Stars (dès 50) fait vivre le serveur.',
    },
    pl: {
      cubes: (n) => n + ' kostek ułożonych — ładnie. Cadence jest wolne i bez reklam: napiwek w Telegram Stars (od 50) utrzymuje serwer.',
      trophy: (name) => '„' + name + '” gotowe! Cadence pozostaje wolne i bez reklam: napiwek w Telegram Stars (od 50) utrzymuje serwer.',
    },
  };
  const NUDGE_AT = [10, 50, 100, 250, 500, 1000];

  function maybeNudge(key, message) {
    if (!tipInfo || !tipInfo.enabled) return;
    if (document.querySelector('dialog[open]')) return;
    try {
      const seen = JSON.parse(localStorage.getItem('cadence.nudges') || '{}');
      if (seen[key]) return;
      const last = Math.max(0, ...Object.values(seen));
      if (last && Date.now() - last < 7 * 864e5) return;
      seen[key] = Date.now();
      localStorage.setItem('cadence.nudges', JSON.stringify(seen));
    } catch { return; }
    openTip(message);
  }

  function nudgeCubes() {
    const n = S.sessions.filter((s) => !s.partial).length;
    if (NUDGE_AT.indexOf(n) < 0) return;
    maybeNudge('cubes:' + n, (NUDGE_L[lang] || NUDGE_L.en).cubes(n));
  }

  /* ---------- sharing the scorecard: Telegram inside Telegram, the share sheet on a
     phone, the clipboard on a desktop ---------- */
  const SHARE_L = {
    en: { text: (n) => n + ' cubes stacked with Cadence — a free, local-first focus timer. #Cadencers', copied: 'Link copied — paste it in a post or a chat.' },
    fr: { text: (n) => n + ' cubes empilés avec Cadence — un minuteur de focus libre et local-first. #Cadencers', copied: 'Lien copié — colle-le dans un post ou un chat.' },
    pl: { text: (n) => n + ' kostek w Cadence — wolny, lokalny timer fokusu. #Cadencers', copied: 'Link skopiowany — wklej go w poście lub czacie.' },
  };

  async function shareCard() {
    const L = SHARE_L[lang] || SHARE_L.en;
    const n = S.sessions.filter((s) => !s.partial).length;
    const url = (S.profile && S.profile.cardUrl) || 'https://happytodev.github.io/cadence/';
    const text = L.text(n);
    const note = $('#shareNote');
    if (note) note.textContent = '';
    if (tgApp && tgApp.openTelegramLink) {
      tgApp.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text));
      return;
    }
    if (navigator.share) {
      try { await navigator.share({ title: 'Cadence', text: text, url: url }); } catch {}
      return;
    }
    try { await navigator.clipboard.writeText(text + ' ' + url); } catch {}
    if (note) note.textContent = L.copied;
  }

  async function payTip(stars) {
    const L = TIP_L[lang] || TIP_L.en;
    const buttons = Array.from(document.querySelectorAll('#tipAmounts .btn'));
    buttons.forEach((b) => { b.disabled = true; });
    tipNote('');
    try {
      const r = await fetch(STATS_BASE + '/v1/tip.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stars: Number(stars) }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !d.url) { tipNote(L.error, true); return; }
      if (tgApp && tgApp.openInvoice) {
        tgApp.openInvoice(d.url, (status) => {
          if (status === 'paid') {
            try { localStorage.setItem('cadence.supporter', JSON.stringify({ at: Date.now(), stars: Number(stars) })); } catch {}
            renderTipBtn();
            tipNote(L.thanks);
            loadTipInfo();
          } else if (status === 'cancelled') tipNote(L.cancelled);
          else if (status === 'pending') tipNote(L.pending);
          else tipNote(L.failed, true);
        });
      } else {
        // outside Telegram the invoice link opens the Telegram client: it confirms there
        window.open(d.url, '_blank', 'noopener');
        tipNote(L.pending);
      }
    } catch {
      tipNote(L.error, true);
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  }
  const outboxAll = () => new Promise((resolve) => {
    if (!db) return resolve([]);
    try {
      const r = store('outbox', 'readonly').getAll();
      r.onsuccess = () => resolve((r.result || []).sort((a, b) => a.ts - b.ts));
      r.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
  /* a random id, created once on this device, so the server can count Cadencers
     without ever knowing who anybody is — it stores a keyed hash, not this value */
  function deviceId() {
    if (!S.deviceId) {
      S.deviceId = (self.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      save();
    }
    return S.deviceId;
  }
  function queuePing(session) {
    if (!db) return;
    const ev = {
      id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      ts: Date.now(),
      v: 1,
      pomodoros: 1,
      minutes: Math.round(session.seconds / 60),
      overflowMinutes: session.overflowMin || 0,
      device: deviceId(),
    };
    idbPut('outbox', ev);
    flushOutbox();
  }
  let flushing = false;
  async function flushOutbox() {
    if (flushing || !db || !S.settings.shareCounts) return;
    flushing = true;
    try {
      const pending = await outboxAll();
      for (const ev of pending) {
        if (Date.now() - ev.ts > 7 * 86400000) { await idbDel('outbox', ev.id); continue; }
        try {
          const res = await fetch(STATS_BASE + '/v1/ping', {
            method: 'POST',
            mode: 'cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ v: ev.v, event: ev.id, pomodoros: ev.pomodoros, minutes: ev.minutes, overflowMinutes: ev.overflowMinutes, device: ev.device }),
            keepalive: true,
          });
          if (res.ok || res.status === 409) await idbDel('outbox', ev.id);
          else break;
        } catch { break; }
      }
    } finally { flushing = false; }
  }
  async function loadCommunity() {
    const el = $('#communityLine');
    if (!el) return;
    try {
      const res = await fetch(STATS_BASE + '/v1/summary.json', { mode: 'cors' });
      if (!res.ok) return;
      const d = await res.json();
      if (!d || typeof d.pomodoros !== 'number' || d.pomodoros < 1) return;
      const parts = [`${Number(d.pomodoros).toLocaleString('en-US')} focus blocks stacked`];
      if (d.hours) parts.push(`${Number(d.hours).toLocaleString('en-US')} h of focus`);
      if (d.cadencers) parts.push(`${Number(d.cadencers).toLocaleString('en-US')} ${Number(d.cadencers) === 1 ? 'Cadencer' : 'Cadencers'}`);
      el.textContent = parts.join(' · ') + ' — reported by people who chose to share.';
      el.hidden = false;
    } catch {}
  }

  /* ---------- boot ---------- */
  async function boot() {
    await hydrate();
    hydrated = true;
    // the focus block counts as a cube only between 15 and 30 minutes (the range the
    // community counter accepts); clamp a value saved by an older version
    S.settings.focus = Math.min(30, Math.max(15, Number(S.settings.focus) || 25));
    applyTheme();
    $('#setFocus').value = S.settings.focus;
    $('#setShort').value = S.settings.short;
    $('#setLong').value = S.settings.long;
    $('#setCycles').value = S.settings.cycles;
    $('#setAutoBreak').checked = S.settings.autoBreak;
    $('#setAutoFocus').checked = S.settings.autoFocus;
    $('#setOverflow').checked = S.settings.overflowOn;
    $('#setSound').checked = S.settings.sound;
    $('#setGamification').checked = S.settings.gamification;
    if (S.settings.water === undefined) S.settings.water = true;
    if (!S.settings.waterMin) S.settings.waterMin = 60;
    if ($('#setWater')) $('#setWater').checked = !!S.settings.water;
    if ($('#setWaterMin')) $('#setWaterMin').value = String(S.settings.waterMin);
    waterLast = Date.now();
    if ($('#setShare')) $('#setShare').checked = !!S.settings.shareCounts;
    applyGamification();
    lang = S.settings.lang || detectLang();
    document.documentElement.lang = lang;
    if ($('#setLang')) $('#setLang').value = lang;
    if (lang !== 'en') translateDom(lang);
    initTelegram();
    loadTipInfo();
    remainingMs = durationMs(mode);
    if (!(await leadership())) { becomeFollower(); return; }
    // the runtime also has a synchronous copy on this device: pressing Pause (or Start)
    // and reloading straight away used to lose it — the async IndexedDB write was cut
    // short by the reload and the last saved state (running) came back
    try {
      const q = JSON.parse(localStorage.getItem('cadence.quest') || 'null');
      if (q && Number(q.at) > Number(S.questAt || 0)) { S.quest = q.q || null; S.questAt = Number(q.at); }
    } catch {}
    try {
      const rt = JSON.parse(localStorage.getItem('cadence.rt') || 'null');
      if (rt && Number(rt.at) > Number(S.runtimeAt || 0)) { S.runtime = rt.r || null; S.runtimeAt = Number(rt.at); }
    } catch {}
    restoreRuntime();
    // a block that was alive before v41 carries no owner/timestamp: stamp it now so it
    // can travel to the other devices (otherwise its age reads as 0 and it is ignored)
    if (S.runtime) {
      S.runtime.origin = S.runtime.origin || S.installId;
      S.runtime.updatedAt = S.runtime.updatedAt || Date.now();
      S.runtimeAt = Math.max(S.runtimeAt || 0, S.runtime.updatedAt);
      save();
    }
    panelsDirty = true;
    render();
    updateWelcome();
    storageInfo();
    if (S.sessions.length) requestPersist();
    try {
      const after = sessionStorage.getItem('cadence.afterLang');
      if (after) {
        sessionStorage.removeItem('cadence.afterLang');
        const info = JSON.parse(after);
        if (info.settings && $('#settingsDetails')) $('#settingsDetails').open = true;
        window.setTimeout(() => window.scrollTo(0, Number(info.y) || 0), 30);
      }
    } catch {}

    const langSel = $('#setLang');
    if (langSel) {
      langSel.innerHTML = LANGS.map((l) => `<option value="${l.code}">${l.name}</option>`).join('');
      langSel.value = lang;
    }
    const verEl = $('#appVer');
    if (verEl) verEl.textContent = APP_VERSION;
    if (speed > 1) {
      const note = document.createElement('p');
      note.className = 'speed-note';
      note.textContent = '⚡ test speed ×' + speed + ' — reload without ?speed to go back to real time. This tab does not sync.';
      document.body.insertBefore(note, document.body.firstChild);
    }
    if (S.profile && S.profile.avatar) {
      avatarImg = new Image();
      avatarImg.src = S.profile.avatar;
    }
    registerServiceWorker();
    flushOutbox();
    loadCommunity();
    refreshSyncUi();
    // a card published online is re-uploaded once per launch, so a new app version's
    // design reaches the server even if the share dialog is never opened
    if (S.profile && S.profile.cardUrl) window.setTimeout(() => republishCard(drawScorecard('landscape')), 4000);
    if (syncCfg()) syncNow();
    window.setInterval(() => { if (syncCfg() && !follower && !document.hidden) syncNow(); }, 60 * 1000);
    window.addEventListener('focus', () => { if (syncCfg() && !follower) syncNow(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && syncCfg() && !follower) syncNow(); });
  }

  /* ===================== Cuby, the local assistant (rules only, no model) =====================
     Every answer is computed from S.sessions on this device: no network, no download, and
     no number is ever guessed. Questions are understood by keywords (FR / EN / PL). */

  const CUBY_P = [
    { id: 'today', re: /\baujourd ?hui\b|\btoday\b|\bdzis(?:iaj)?\b/ },
    { id: 'yesterday', re: /\bhier\b|\byesterday\b|\bwczoraj\b/ },
    { id: 'lastWeek', re: /\bsemaine derniere\b|\blast week\b|\b(?:zeszly|poprzedni) tydzien\b/ },
    { id: 'thisWeek', re: /\bcette semaine\b|\bthis week\b|\bten tydzien\b/ },
    { id: 'lastMonth', re: /\bmois dernier\b|\blast month\b|\b(?:zeszly|poprzedni) miesiac\b/ },
    { id: 'thisMonth', re: /\bce mois\b|\bdu mois\b|\bthis month\b|\bten miesiac\b|\bmiesiacu\b/ },
    { id: 'thisYear', re: /\bcette annee\b|\bthis year\b|\bten rok\b/ },
    { id: 'all', re: /\bdepuis toujours\b|\ball time\b|\bever\b|\btoujours\b|\bwszystko\b|\bod poczatku\b|\ben tout\b/ },
  ];

  const CW = {
    en: {
      of: 'of focus', poms: (n) => n + ' focus block' + (n === 1 ? '' : 's'), days: (n) => n + ' day' + (n === 1 ? '' : 's'),
      per: { today: 'today', yesterday: 'yesterday', thisWeek: 'this week', lastWeek: 'last week', thisMonth: 'this month', lastMonth: 'last month', thisYear: 'this year', all: 'all time', date: '{d}' },
      project: 'project', task: 'task', everything: 'everything',
      none: 'Nothing recorded there.', unknown: "I can't answer that one yet — tap a suggestion below.",
      which: 'Which one do you mean?', last: 'Last time: {w}.', best: 'Best day: {w} — {d}.',
      streak: 'Streak: {n} day(s) in a row · best {b}.', compare: '{a} → {b} ({d})',
      cubes: (n) => n + ' cube' + (n === 1 ? '' : 's'), state: '{p} · {c} · {t} of {n} trophies collected', quest: 'Collecting {name} · {have}/{need} cubes',
      overflow: 'Overflow in that period: {d}.', top: 'Most time on {name} ({d})', more: '… and {n} more',
      chips: ['How long today?', 'Summary of this month', 'Day by day this month', 'Top tasks this week', 'Where am I?'],
    },
    fr: {
      of: 'de focus', poms: (n) => n + ' ' + (n === 1 ? 'bloc de focus' : 'blocs de focus'), days: (n) => n + ' jour' + (n === 1 ? '' : 's'),
      per: { today: "aujourd'hui", yesterday: 'hier', thisWeek: 'cette semaine', lastWeek: 'la semaine dernière', thisMonth: 'ce mois-ci', lastMonth: 'le mois dernier', thisYear: 'cette année', all: 'depuis toujours', date: '{d}' },
      project: 'projet', task: 'tâche', everything: 'tout',
      none: 'Rien d’enregistré pour ça.', unknown: 'Je ne sais pas encore répondre à ça — essaie une suggestion ci-dessous.',
      which: 'Lequel / laquelle ?', last: 'Dernière fois : {w}.', best: 'Meilleure journée : {w} — {d}.',
      streak: 'Série : {n} jour(s) d’affilée · record {b}.', compare: '{a} → {b} ({d})',
      cubes: (n) => n + ' cube' + (n === 1 ? '' : 's'), state: '{p} · {c} · {t} trophées sur {n}', quest: 'Collecte : {name} · {have}/{need} cubes',
      overflow: 'Overflow sur la période : {d}.', top: 'Le plus de temps : {name} ({d})', more: '… et {n} de plus',
      chips: ["Combien aujourd'hui ?", 'Résumé de ce mois-ci', 'Jour par jour ce mois-ci', 'Top tâches cette semaine', "Où j'en suis ?"],
    },
    pl: {
      of: 'fokusu', poms: (n) => n + ' ' + (n === 1 ? 'blok fokusu' : 'bloki fokusu'), days: (n) => n + ' dzie' + (n === 1 ? 'ń' : 'ni'),
      per: { today: 'dzisiaj', yesterday: 'wczoraj', thisWeek: 'w tym tygodniu', lastWeek: 'w zeszłym tygodniu', thisMonth: 'w tym miesiącu', lastMonth: 'w zeszłym miesiącu', thisYear: 'w tym roku', all: 'od początku', date: '{d}' },
      project: 'projekt', task: 'zadanie', everything: 'wszystko',
      none: 'Brak zapisanych danych.', unknown: 'Jeszcze nie umiem na to odpowiedzieć — dotknij podpowiedzi.',
      which: 'Które?', last: 'Ostatnio: {w}.', best: 'Najlepszy dzień: {w} — {d}.',
      streak: 'Seria: {n} dni z rzędu · rekord {b}.', compare: '{a} → {b} ({d})',
      cubes: (n) => n + ' wolnych kostek', state: '{p} · {c} · {t} z {n} trofeów', quest: 'Kolekcja: {name} · {have}/{need} kostek',
      overflow: 'Przekroczenie w tym okresie: {d}.', top: 'Najwięcej czasu: {name} ({d})', more: '… i {n} więcej',
      chips: ['Ile dzisiaj?', 'Podsumowanie tego miesiąca', 'Dzień po dniu w tym miesiącu', 'Najdłuższe zadania w tym tygodniu', 'Gdzie jestem?'],
    },
  };

  const CUBY_STOP = new Set('combien temps passe sur le la les ce cette mois semaine aujourd hui hier jour jours par resume detail derniere fois quoi quelles taches tache projet projets project projects task tasks dans pour moi mes mon ma du de des avec est que qui comment quand ai je travailler travaille travailed work worked how much time spent on this month week today yesterday all the of in did my and over plan top plus long longest meilleure journee best day streak serie affilee overflow etat ou suis status statut cubes trophees trophies stan ile bloki blokow blok blocs rounds sessions session summary show donne liste list repartition breakdown vs compare comparaison rapport daily per day by row fro today hier wczoraj tydzien miesiac rok czasu ile jak na w i z do od przez dnia dzien'.split(' '));

  function cubyLang() { return (lang === 'fr' || lang === 'pl') ? lang : 'en'; }
  function cubyNorm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2019']/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function cubyDur(sec) {
    const m = Math.round(sec / 60);
    const h = Math.floor(m / 60), mm = m % 60;
    return h ? h + ' h ' + String(mm).padStart(2, '0') : m + ' min';
  }
  function cubyWhen(ts) {
    const l = cubyLang();
    const d = new Date(ts);
    return d.toLocaleDateString(l === 'en' ? 'en-GB' : l, { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString(l === 'en' ? 'en-GB' : l, { hour: '2-digit', minute: '2-digit' });
  }
  function cubyDay(ts) {
    const l = cubyLang();
    return new Date(ts).toLocaleDateString(l === 'en' ? 'en-GB' : l, { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function cubySpan(id) {
    const now = new Date();
    const end = new Date(now); end.setHours(23, 59, 59, 999);
    const mon = (now.getDay() + 6) % 7;
    if (id === 'today') return [dayStart(0), end.getTime()];
    if (id === 'yesterday') return [dayStart(-1), dayStart(0) - 1];
    if (id === 'thisWeek') return [dayStart(-mon), end.getTime()];
    if (id === 'lastWeek') { const s = dayStart(-mon - 7); return [s, s + 7 * 86400000 - 1]; }
    if (id === 'thisMonth') return [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), end.getTime()];
    if (id === 'lastMonth') return [new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), new Date(now.getFullYear(), now.getMonth(), 1).getTime() - 1];
    if (id === 'thisYear') return [new Date(now.getFullYear(), 0, 1).getTime(), end.getTime()];
    return [0, end.getTime()];
  }

  function cubyDate(q) {
    const iso = q.match(/\b(20\d{2}) (\d{1,2}) (\d{1,2})\b/);
    if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
    const dm = q.match(/\b(\d{1,2}) (\d{1,2})\b/);
    const months = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12, stycznia: 1, lutego: 2, marca: 3, kwietnia: 4, maja: 5, czerwca: 6, lipca: 7, sierpnia: 8, wrzesnia: 9, pazdziernika: 10, listopada: 11, grudnia: 12 };
    for (const [name, m] of Object.entries(months)) {
      const r = q.match(new RegExp('\\b(\\d{1,2}) ' + name + '\\b'));
      if (r) return new Date(new Date().getFullYear(), m - 1, Number(r[1])).getTime();
    }
    return null;
  }

  function cubyEntity(q) {
    const qset = new Set(q.split(' '));
    const words = q.split(' ').filter((w) => w.length >= 3 && !CUBY_STOP.has(w));
    if (!words.length) return null;
    const cands = [];
    S.projects.forEach((p) => { if (p.id !== 'none') cands.push({ kind: 'project', id: p.id, name: p.name }); });
    S.tasks.forEach((t) => cands.push({ kind: 'task', id: t.id, name: t.title }));
    const scored = cands.map((c) => {
      const nw = cubyNorm(c.name).split(' ').filter((w) => w.length >= 3 && !CUBY_STOP.has(w));
      let hit = 0;
      nw.forEach((w) => {
        if (qset.has(w)) hit += 1;
        else if (w.length >= 4 && words.some((qw) => qw.length >= 4 && (w.startsWith(qw.slice(0, 4)) || qw.startsWith(w.slice(0, 4))))) hit += 0.5;
      });
      return { kind: c.kind, id: c.id, name: c.name, hit, score: hit / Math.sqrt(nw.length || 1) };
    }).filter((c) => c.hit > 0).sort((a, b) => b.score - a.score);
    if (!scored.length) return null;
    const best = scored[0].score;
    const tie = scored.filter((c) => Math.abs(c.score - best) < 0.02).slice(0, 4);
    return tie.length > 1 ? { ambiguous: tie } : scored[0];
  }

  function cubyEntSecs(s, ent) {
    const hit = (c) => {
      if (ent.kind === 'project') return c.projectId === ent.id;
      const tk = taskOf(c);
      return tk ? tk.id === ent.id : cubyNorm(c.taskTitle) === cubyNorm(ent.name);
    };
    if (s.parts && s.parts.length) return s.parts.reduce((a, c) => a + (hit(c) ? (c.seconds || 0) : 0), 0);
    return hit(s) ? (s.seconds || 0) : 0;
  }

  function cubyRows(list, kind, ent) {
    const map = new Map();
    list.forEach((s) => {
      const chunks = (s.parts && s.parts.length) ? s.parts : [{ projectId: s.projectId, taskId: null, taskTitle: s.taskTitle, seconds: s.seconds || 0 }];
      chunks.forEach((c) => {
        if (ent && ent.kind === 'project' && c.projectId !== ent.id) return;
        const t = taskOf(c);
        if (ent && ent.kind === 'task') {
          const ok = t ? t.id === ent.id : cubyNorm(c.taskTitle || '') === cubyNorm(ent.name);
          if (!ok) return;
        }
        const key = kind === 'project' ? (c.projectId || 'none') : (t ? 'tid:' + t.id : 't:' + cubyNorm(c.taskTitle || ''));
        const label = kind === 'project' ? proj(c.projectId).name : (t ? t.title : (c.taskTitle || '?'));
        const cur = map.get(key) || { label, sec: 0 };
        cur.sec += c.seconds || 0;
        map.set(key, cur);
      });
    });
    return [...map.values()].filter((r) => r.sec > 0).sort((a, b) => b.sec - a.sec);
  }

  function cubyTable(rows) {
    return '<table>' + rows.map((r) => '<tr><td>' + escapeHtml(r[0]) + '</td><td>' + escapeHtml(r[1]) + '</td></tr>').join('') + '</table>';
  }

  function cubyPeriodLabel(pid) {
    const W = CW[cubyLang()];
    return pid === 'date' || pid === 'custom' ? W.per.date.replace('{d}', '') : W.per[pid];
  }

  function cubyAnswer(raw) {
    const L = cubyLang();
    const W = CW[L];
    const q = cubyNorm(raw);
    if (!q) return { html: '<p>' + W.unknown + '</p>', chips: W.chips };

    let pid = '';
    const hitsP = CUBY_P.filter((pr) => pr.re.test(q)).map((pr) => pr.id);
    if (hitsP.length) {
      const prefer = ['today', 'thisWeek', 'thisMonth', 'thisYear'].find((id) => hitsP.includes(id));
      pid = prefer || hitsP[0];
    }
    let from = null, to = null, dateLabel = '';
    if (!pid) {
      const d = cubyDate(q);
      if (d != null) { pid = 'date'; from = d; to = d + 86400000 - 1; dateLabel = cubyDay(d); } else pid = 'all';
    }
    if (from == null) { const sp = cubySpan(pid); from = sp[0]; to = sp[1]; }
    const periodLabel = pid === 'date' ? dateLabel : cubyPeriodLabel(pid);

    const entRes = cubyEntity(q);
    if (entRes && entRes.ambiguous) {
      return {
        html: '<div class="cuby-h">' + W.which + '</div>',
        chips: entRes.ambiguous.map((c) => c.name + ' (' + (c.kind === 'project' ? W.project : W.task) + ')'),
      };
    }
    const ent = entRes || null;
    const all = S.sessions.filter((s) => s.ts >= from && s.ts <= to);
    const list = ent ? all.filter((s) => cubyEntSecs(s, ent) > 0) : all;
    const secs = ent ? list.reduce((a, s) => a + cubyEntSecs(s, ent), 0) : list.reduce((a, s) => a + (s.seconds || 0), 0);
    const head = '<div class="cuby-h">' + escapeHtml((ent ? ent.name + ' — ' : '') + periodLabel) + '</div>';

    const M = {
      daily: /jour par jour|par jour|day by day|per day|po dniu|dzien po dniu/.test(q),
      summary: /resume|summary|synthese|podsumowanie/.test(q),
      last: /derniere fois|last time|last worked|kiedy ostatnio|ostatni raz|when did i/.test(q),
      best: /meilleure journee|best day|najlepszy dzien/.test(q),
      streak: /serie|streak|d affilee|affilee|dni z rzedu/.test(q),
      compare: /compare|comparaison| vs |par rapport|porownaj/.test(q),
      overflow: /overflow|depassement|przekroczen/.test(q),
      top: /top |plus long|longest|najdluzsz|classement|ranking/.test(q),
      list: /sur quoi|quelles taches|what did i work|on what|co robilem|liste|list|repartition|breakdown/.test(q),
      state: /ou j en suis|where am i|etat|statut|status|how am i|stan|trophee|trophies|cube|kostk/.test(q),
      count: /combien de blocs de focus|how many focus blocks|ile blokow fokusu/.test(q),
    };

    const chips = W.chips;
    const anyMetric = Object.values(M).some(Boolean);
    const asksTime = /combien|how long|how much|temps|time|duree|duration|ile|jak dlugo/.test(q);
    if (!anyMetric && !asksTime && !ent) return { html: '<p>' + escapeHtml(W.unknown) + '</p>', chips };

    if (M.daily) {
      const byDay = new Map();
      list.forEach((s) => {
        const k = dayKey(s.ts);
        const sec = ent ? cubyEntSecs(s, ent) : (s.seconds || 0);
        if (!sec) return;
        const cur = byDay.get(k) || { sec: 0, n: 0 };
        cur.sec += sec; cur.n += 1;
        byDay.set(k, cur);
      });
      if (!byDay.size) return { html: head + '<p>' + W.none + '</p>', chips };
      const keys = [...byDay.keys()].sort().reverse();
      const shown = keys.slice(0, 31);
      const rows = shown.map((k) => [cubyDay(new Date(k + 'T12:00:00').getTime()), cubyDur(byDay.get(k).sec) + ' · ' + W.poms(byDay.get(k).n)]);
      const totalRow = [W.of, cubyDur(secs)];
      return {
        html: head + '<div class="cuby-big">' + cubyDur(secs) + ' ' + W.of + '</div>' + cubyTable(rows) + '<p>' + escapeHtml(W.poms(byDay.size ? [...byDay.values()].reduce((a, v) => a + v.n, 0) : 0) + ' · ' + W.days(byDay.size)) + '</p>' + (keys.length > shown.length ? '<p>' + escapeHtml(W.more.replace('{n}', keys.length - shown.length)) + '</p>' : ''),
        chips,
      };
    }

    if (M.compare) {
      const len = to - from + 1;
      const prevList = S.sessions.filter((s) => s.ts >= from - len && s.ts < from);
      const prevSecs = ent ? prevList.reduce((a, s) => a + cubyEntSecs(s, ent), 0) : prevList.reduce((a, s) => a + (s.seconds || 0), 0);
      const d = secs - prevSecs;
      const sign = d >= 0 ? '+' : '−';
      const txt = W.compare.replace('{a}', cubyDur(prevSecs)).replace('{b}', cubyDur(secs)).replace('{d}', sign + ' ' + cubyDur(Math.abs(d)));
      return { html: head + '<div class="cuby-big">' + escapeHtml(txt) + '</div><p>' + escapeHtml(W.poms((ent ? list : list).length) + ' (' + periodLabel + ')') + '</p>', chips };
    }

    if (M.last) {
      const hits = list.filter((s) => (ent ? cubyEntSecs(s, ent) : (s.seconds || 0)) > 0);
      if (!hits.length) return { html: head + '<p>' + W.none + '</p>', chips };
      const s = hits[hits.length - 1];
      return { html: '<div class="cuby-h">' + escapeHtml(ent ? ent.name : W.everything) + '</div><p>' + escapeHtml(W.last.replace('{w}', cubyWhen(s.ts))) + '</p>', chips };
    }

    if (M.best) {
      const byDay = new Map();
      list.forEach((s) => { const k = dayKey(s.ts); byDay.set(k, (byDay.get(k) || 0) + (ent ? cubyEntSecs(s, ent) : (s.seconds || 0))); });
      if (!byDay.size) return { html: head + '<p>' + W.none + '</p>', chips };
      let bk = '', bs = 0;
      byDay.forEach((v, k) => { if (v > bs) { bs = v; bk = k; } });
      return { html: '<div class="cuby-h">' + escapeHtml((ent ? ent.name + ' — ' : '') + periodLabel) + '</div><p>' + escapeHtml(W.best.replace('{w}', cubyDay(new Date(bk + 'T12:00:00').getTime())).replace('{d}', cubyDur(bs))) + '</p>', chips };
    }

    if (M.streak) {
      const days = new Set(S.sessions.map((s) => dayKey(s.ts)));
      const sorted = [...days].sort();
      let best = 0, run = 0, prev = 0;
      sorted.forEach((k) => {
        const t = new Date(k + 'T12:00:00').getTime();
        run = (prev && t - prev === 86400000) ? run + 1 : 1;
        best = Math.max(best, run); prev = t;
      });
      const todayK = dayKey(Date.now()), yestK = dayKey(Date.now() - 86400000);
      let now = 0;
      if (days.has(todayK) || days.has(yestK)) {
        for (let i = 0; i < 400; i += 1) {
          const k = dayKey(Date.now() - i * 86400000);
          if (days.has(k)) now += 1;
          else if (i > 0) break;
        }
      }
      return { html: '<div class="cuby-h">' + escapeHtml(L === 'fr' ? 'Série' : L) + '</div><p>' + escapeHtml(W.streak.replace('{n}', now).replace('{b}', best)) + '</p>', chips };
    }

    if (M.overflow) {
      const ov = list.reduce((a, s) => a + (s.overflowSeconds || 0), 0);
      return { html: head + '<p>' + escapeHtml(ov ? W.overflow.replace('{d}', cubyDur(ov)) : W.none) + '</p>', chips };
    }

    if (M.state) {
      const poms = S.sessions.filter((s) => !s.partial).length;
      const spentCubes = spent();
      const collected = TROPHIES.filter((t) => (S.filled[t.id] || 0) >= trophyCells(t)).length;
      const nowLabel = L === 'fr' ? 'Maintenant' : (L === 'pl' ? 'Teraz' : 'Right now');
      let html = '<div class="cuby-h">' + escapeHtml(nowLabel) + '</div>'
        + '<div class="cuby-big">' + escapeHtml(W.state.replace('{p}', W.poms(poms)).replace('{c}', W.cubes(balance())).replace('{t}', collected).replace('{n}', TROPHIES.length)) + '</div>';
      const t = S.quest ? trophy(S.quest) : null;
      if (t) html += '<p>' + escapeHtml(W.quest.replace('{name}', t.name).replace('{have}', Math.min(S.filled[t.id] || 0, trophyCells(t))).replace('{need}', trophyCells(t))) + '</p>';
      return { html, chips };
    }

    if (M.top || M.list) {
      const kind = ent && ent.kind === 'project' ? 'task' : (ent ? 'project' : 'task');
      const rows = cubyRows(list, kind, ent);
      if (!rows.length) return { html: head + '<p>' + W.none + '</p>', chips };
      const shown = rows.slice(0, M.top ? 5 : 10);
      const tbl = cubyTable(shown.map((r) => [r.label, cubyDur(r.sec) + ' (' + Math.round((r.sec / (secs || 1)) * 100) + '%)']));
      return { html: head + '<div class="cuby-big">' + cubyDur(secs) + ' ' + W.of + '</div>' + tbl + (rows.length > shown.length ? '<p>' + escapeHtml(W.more.replace('{n}', rows.length - shown.length)) + '</p>' : ''), chips };
    }

    if (M.summary) {
      const byDay = new Map();
      list.forEach((s) => { const k = dayKey(s.ts); byDay.set(k, (byDay.get(k) || 0) + (ent ? cubyEntSecs(s, ent) : (s.seconds || 0))); });
      let bk = '', bs = 0;
      byDay.forEach((v, k) => { if (v > bs) { bs = v; bk = k; } });
      const rows = cubyRows(list, 'project', null).slice(0, 4);
      let html = head + '<div class="cuby-big">' + cubyDur(secs) + ' ' + W.of + '</div>'
        + '<p>' + escapeHtml(W.poms(list.length) + ' · ' + W.days(byDay.size)) + '</p>';
      if (bs) html += '<p>' + escapeHtml(W.best.replace('{w}', cubyDay(new Date(bk + 'T12:00:00').getTime())).replace('{d}', cubyDur(bs))) + '</p>';
      if (rows.length) html += cubyTable(rows.map((r) => [r.label, cubyDur(r.sec)]));
      return { html, chips };
    }

    /* default: total time for the entity (or everything) in the period */
    if (!secs) return { html: head + '<p>' + W.none + '</p>', chips };
    const byDay = new Set(list.map((s) => dayKey(s.ts)));
    let html = head + '<div class="cuby-big">' + cubyDur(secs) + ' ' + W.of + '</div>'
      + '<p>' + escapeHtml(W.poms(list.length) + ' · ' + W.days(byDay.size)) + '</p>';
    if (!ent) {
      const rows = cubyRows(list, 'project', null).slice(0, 4);
      if (rows.length > 1) html += cubyTable(rows.map((r) => [r.label, cubyDur(r.sec)]));
    } else if (ent.kind === 'project') {
      const rows = cubyRows(list, 'task', ent).slice(0, 4);
      if (rows.length > 1) html += cubyTable(rows.map((r) => [r.label, cubyDur(r.sec)]));
    }
    return { html, chips };
  }

  /* one-time repair: sessions recorded under a task name that no longer exists (the task
     was renamed with a typo) can be folded back into the one task whose name is almost
     the same — only when that match is unique and the name is long enough to be safe */
  function fixOldTaskNames() {
    const norm = (s) => cubyNorm(s);
    const lev = (a, b) => {
      const m = a.length, n = b.length;
      if (!m || !n) return Math.max(m, n);
      let prev = Array.from({ length: n + 1 }, (_, i) => i);
      for (let i = 1; i <= m; i += 1) {
        const cur = [i];
        for (let j = 1; j <= n; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
      }
      return prev[n];
    };

    const names = new Set();
    S.sessions.forEach((s) => {
      if (s.taskTitle) names.add(s.taskTitle);
      if (Array.isArray(s.parts)) s.parts.forEach((q) => { if (q.taskTitle) names.add(q.taskTitle); });
    });
    const orphans = [...names].filter((n) => !S.tasks.some((t) => t.title === n));
    let merged = 0, touchedSessions = 0;

    orphans.forEach((old) => {
      const near = S.tasks.filter((t) => {
        const a = norm(old), b = norm(t.title);
        return Math.min(a.length, b.length) >= 8 && lev(a, b) <= 2;
      });
      if (near.length !== 1) return;
      const target = near[0];
      S.sessions.forEach((s) => {
        let touched = false;
        if (s.taskTitle === old) { s.taskTitle = target.title; touched = true; }
        if (Array.isArray(s.parts)) s.parts.forEach((q) => {
          if (q.taskTitle === old) { q.taskTitle = target.title; q.taskId = target.id; touched = true; }
        });
        if (touched) touchedSessions += 1;
      });
      merged += 1;
    });

    if (touchedSessions) { save(); panelsDirty = true; render(); }
    return { merged, sessions: touchedSessions };
  }

  if ($('#btnFixNames')) $('#btnFixNames').addEventListener('click', () => {
    const r = fixOldTaskNames();
    const note = $('#fixNamesNote');
    if (!note) return;
    note.hidden = false;
    const L = cubyLang();
    note.textContent = r.merged
      ? (L === 'fr' ? `${r.merged} ancien nom fusionné (${r.sessions} session(s) déplacée(s)).`
         : L === 'pl' ? `Połączono ${r.merged} starych nazw (przeniesiono ${r.sessions} sesji).`
         : `Merged ${r.merged} old name(s), ${r.sessions} session(s) moved.`)
      : (L === 'fr' ? "Rien à fusionner : aucun ancien nom ne ressemble à une tâche existante."
         : L === 'pl' ? 'Nic do połączenia.' : 'Nothing to merge: no old name closely matches an existing task.');
  });

  /* ---------- Cuby UI: panel, chips, bubble, water reminder ---------- */
  let waterLast = 0;
  let bubbleTimer = null;

  let bubbleAck = null;

  function hideCubyBubble(acknowledged) {
    const el = $('#cubyBubble');
    if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = null; }
    if (el) el.hidden = true;
    const cb = bubbleAck;
    bubbleAck = null;
    if (acknowledged && cb) cb();
  }

  // Cuby's speech bubble: the message plus an explicit acknowledgement button, so a
  // reminder (water, …) is closed on purpose and not just because 20 s went by
  function showCubyBubble(text, ms = 20000, onAck = null) {
    const el = $('#cubyBubble');
    if (!el) return;
    const ACK = { en: 'Got it', fr: "C'est noté", pl: 'Rozumiem' };
    el.innerHTML = `<span class="cuby-bubble-text">${escapeHtml(text)}</span>`
      + `<button class="cuby-bubble-ok" type="button">${ACK[cubyLang()] || ACK.en}</button>`;
    bubbleAck = onAck;
    el.hidden = false;
    el.querySelector('.cuby-bubble-ok').addEventListener('click', (e) => { e.stopPropagation(); hideCubyBubble(true); });
    if (window.Notification && Notification.permission === 'granted' && document.hidden) {
      try { new Notification('Cuby', { body: text, silent: true }); } catch {}
    }
    if (bubbleTimer) clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(() => { el.hidden = true; bubbleAck = null; }, ms);
  }

  function waterDue() {
    if (!S.settings.water) return;
    const every = (Number(S.settings.waterMin) || 60) * 60000;
    if (!waterLast) { waterLast = Date.now(); return; }
    if (Date.now() - waterLast < every) return;
    waterLast = Date.now();
    const msg = { en: '💧 A glass of water? Cuby says it is time.', fr: "💧 Un verre d'eau ? Cuby te le rappelle.", pl: '💧 Szklanka wody? Cuby przypomina.' };
    // acknowledging restarts the countdown: the next nudge is a full interval from now
    showCubyBubble(msg[cubyLang()] || msg.en, 20000, () => { waterLast = Date.now(); });
  }

  function cubySetChips(list) {
    const box = $('#cubyChips');
    if (!box) return;
    box.innerHTML = '';
    list.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c;
      b.addEventListener('click', () => {
        const inp = $('#cubyAsk');
        if (inp) inp.value = c;
        cubySubmit(c);
      });
      box.appendChild(b);
    });
  }

  /* the bubble hangs above Cuby; if there is no room above it flips below him */
  function placeCuby() {
    const pnl = $('#cubyPanel');
    const btn = $('#cubyBtn');
    if (!pnl || pnl.hidden || !btn) return;
    const ans = $('#cubyAnswer');
    pnl.classList.remove('is-below');
    if (ans) ans.style.maxHeight = '';
    const br = btn.getBoundingClientRect();
    let r = pnl.getBoundingClientRect();
    if (r.top < 8) {
      // not enough room above: flip under Cuby when that fits better
      const roomBelow = window.innerHeight - (br.bottom + 18) - 8;
      const roomAbove = br.top - 18 - 8;
      // stay above (tail down, over the clock) unless there is really no room there;
      // the answer area shrinks to fit, the bubble itself never covers the Start button
      if (roomAbove < 190 && roomBelow > roomAbove) pnl.classList.add('is-below');
    }
    r = pnl.getBoundingClientRect();
    if (!ans) return;
    const room = pnl.classList.contains('is-below') ? window.innerHeight - r.top - 12 : br.top - 18 - 8;
    const chrome = r.height - ans.offsetHeight;
    ans.style.maxHeight = Math.max(84, Math.round(room - chrome)) + 'px';
  }

  function cubySubmit(text) {
    const out = $('#cubyAnswer');
    if (!out) return;
    try {
      const a = cubyAnswer(text);
      out.innerHTML = a.html;
      cubySetChips(a.chips || CW[cubyLang()].chips);
    } catch (err) {
      out.innerHTML = '<p>' + escapeHtml(String(err && err.message ? err.message : err)) + '</p>';
    }
    placeCuby();
  }

  function cubyShow(open) {
    const pnl = $('#cubyPanel');
    if (!pnl) return;
    pnl.hidden = open === undefined ? !pnl.hidden : !open;
    if (!pnl.hidden) {
      cubySetChips(CW[cubyLang()].chips);
      placeCuby();
      const inp = $('#cubyAsk');
      if (inp) inp.focus({ preventScroll: true });
    }
    renderTimer();   // opening/closing the panel switches Cuby between asleep and awake
  }

  if ($('#cubyBtn')) $('#cubyBtn').addEventListener('click', () => cubyShow());
  if ($('#cubyClose')) $('#cubyClose').addEventListener('click', () => cubyShow(false));
  if ($('#cubyForm')) $('#cubyForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#cubyAsk');
    const v = inp ? inp.value.trim() : '';
    if (v) cubySubmit(v);
  });
  if ($('#cubyBubble')) $('#cubyBubble').addEventListener('click', (e) => { if (!e.target.closest('.cuby-bubble-ok')) hideCubyBubble(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const pnl = $('#cubyPanel');
    if (pnl && !pnl.hidden) { cubyShow(false); const btn = $('#cubyBtn'); if (btn) btn.focus(); }
  });
  document.addEventListener('pointerdown', (e) => {
    const pnl = $('#cubyPanel');
    if (!pnl || pnl.hidden) return;
    if (e.target.closest('#cubyPanel') || e.target.closest('#cubyBtn')) return;
    cubyShow(false);
  });
  if ($('#setWater')) $('#setWater').checked = S.settings.water !== false;

  /* ================================================================== */
  /* Activity log (v1.1.0): focus blocks + breaks, filters, exports      */
  /* ================================================================== */
  const LOG_PERIODS = [{ id: 'day', key: 'today' }, { id: 'week' }, { id: 'month' }, { id: 'year' }, { id: 'all' }];
  const logState = { period: 'week', from: '', to: '', kind: 'all', project: 'all', shown: 40 };
  const logProj = (id) => S.projects.find((x) => x.id === id) || S.projects[0];

  function logDayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function logYmd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function logHM(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function logDur(min) {
    const m = Math.max(0, Math.round(min));
    return m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + pad2(m % 60) : '') : m + ' min';
  }
  function logRows() {
    const out = [];
    for (const s of S.sessions) {
      const sec = Math.max(0, Number(s.seconds) || 0);
      const started = Number.isFinite(s.startedAt) ? s.startedAt : (s.ts - Math.round(sec * 1000));
      const minutes = Math.max(0, Math.round(sec / 60));
      const over = Math.max(0, s.overflowMin != null ? Math.round(Number(s.overflowMin) || 0) : Math.round((Number(s.overflowSeconds) || 0) / 60));
      out.push({ id: s.id, kind: 'focus', start: started, end: started + (minutes + over) * 60000, minutes, overflowMin: over, partial: !!s.partial, projectId: s.projectId, task: s.taskTitle || '' });
    }
    for (const b of (S.breaks || [])) {
      const sec = Math.max(0, Number(b.seconds) || 0);
      const start = Number.isFinite(b.start) ? b.start : ((Number(b.ts) || Date.now()) - sec * 1000);
      out.push({ id: b.id, kind: b.kind === 'long' ? 'long' : 'short', start, end: start + sec * 1000, minutes: Math.round(sec / 60), plannedMin: Math.round((Number(b.planned) || 0) / 60), outcome: b.outcome || 'done', projectId: 'none', task: '' });
    }
    out.sort((a, b) => b.start - a.start);
    return out;
  }
  function logPeriodRange(period) {
    const now = new Date();
    const t0 = logDayStart(now);
    const tomorrow = new Date(t0.getTime() + 86400000);
    if (period === 'day') return [t0, tomorrow];
    if (period === 'week') {
      const offset = (t0.getDay() + 6) % 7;                 // Monday = 0
      return [new Date(t0.getTime() - offset * 86400000), tomorrow];
    }
    if (period === 'month') return [new Date(now.getFullYear(), now.getMonth(), 1), tomorrow];
    if (period === 'year') return [new Date(now.getFullYear(), 0, 1), tomorrow];
    return [new Date(1970, 0, 1), tomorrow];
  }
  function logRangeActive() { return !!(logState.from || logState.to); }
  function logFiltered(ignoreKind = false, ignoreProject = false) {
    let list = logRows();
    if (logRangeActive()) {
      const a = logState.from ? new Date(logState.from + 'T00:00:00') : new Date(1970, 0, 1);
      const b = logState.to ? new Date(logState.to + 'T23:59:59.999') : new Date(8640000000000000);
      list = list.filter((r) => r.start >= a && r.start <= b);
    } else {
      const [a, b] = logPeriodRange(logState.period);
      list = list.filter((r) => r.start >= a && r.start < b);
    }
    if (!ignoreKind && logState.kind !== 'all') list = list.filter((r) => (logState.kind === 'focus' ? r.kind === 'focus' : r.kind !== 'focus'));
    if (!ignoreProject && logState.project !== 'all') list = list.filter((r) => (r.kind === 'focus' ? r.projectId : 'none') === logState.project);
    return list;
  }
  function logPeriodRows(period) {
    const [a, b] = logPeriodRange(period);
    return logRows().filter((r) => r.start >= a && r.start < b);
  }
  function logMetrics(list) {
    const focus = list.filter((r) => r.kind === 'focus');
    const breaks = list.filter((r) => r.kind !== 'focus');
    const focusMin = focus.reduce((n, r) => n + r.minutes + (r.overflowMin || 0), 0);
    const breakMin = breaks.reduce((n, r) => n + r.minutes, 0);
    const days = new Set(focus.map((r) => logYmd(new Date(r.start))));
    return {
      blocks: focus.length, focusMin, focusHours: focusMin / 60,
      breakCount: breaks.length, breakMin, breakHours: breakMin / 60,
      activeDays: days.size, avgMin: days.size ? focusMin / days.size : 0,
    };
  }
  function logLabel() {
    if (logRangeActive()) return (logState.from || '…') + ' → ' + (logState.to || '…');
    return ({ day: 'Today', week: 'This week', month: 'This month', year: 'This year', all: 'All time' })[logState.period] || 'All time';
  }
  function logKindInfo(r) {
    if (r.kind === 'focus') return { cls: 'focus', label: r.partial ? 'Focus · partial' : (r.overflowMin ? 'Focus + over' : 'Focus') };
    return { cls: 'break' + (r.outcome === 'skipped' ? ' skipped' : ''), label: r.kind === 'long' ? 'Long break' : 'Short break' };
  }
  const LOG_KIND_TEXT = { en: { done: 'done', skipped: 'skipped', reset: 'reset', early: 'stopped early' }, fr: { done: 'terminée', skipped: 'passée', reset: 'abandonnée', early: 'arrêté avant la fin' }, pl: { done: 'zrobiona', skipped: 'pominięta', reset: 'przerwana', early: 'przerwany' } };
  const logL10n = () => LOG_KIND_TEXT[cubyLang()] || LOG_KIND_TEXT.en;

  function renderLog() {
    const wrap = $('#logCard');
    if (!wrap) return;
    // chips counts
    document.querySelectorAll('#logPeriods .chip').forEach((c) => {
      const n = logPeriodRows(c.dataset.period).length;
      const i = c.querySelector('i');
      if (i) i.textContent = n;
      const on = !logRangeActive() && logState.period === c.dataset.period;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-selected', String(on));
    });
    // project select
    const sel = $('#logProject');
    if (sel) {
      const want = '<option value="all">All</option>' + S.projects.map((x) => `<option value="${escapeHtml(String(x.id))}">${escapeHtml(x.name)}</option>`).join('') + '<option value="none">No project</option>';
      if (sel.dataset.sig !== want) {
        sel.innerHTML = want;
        sel.dataset.sig = want;
      }
      sel.value = logState.project;
    }

    const list = logFiltered();
    const m = logMetrics(list);
    const bits = [];
    if (logState.kind !== 'breaks') bits.push(`<span>${m.blocks} focus block${m.blocks === 1 ? '' : 's'}</span>`, `<span>${logDur(m.focusMin)} focused</span>`);
    if (logState.kind !== 'focus' && m.breakCount) bits.push(`<span>${m.breakCount} break${m.breakCount === 1 ? '' : 's'}</span>`);
    if (!bits.length) bits.push('<span>0 focus block</span>');
    const sum = $('#logSummary');
    if (sum) sum.innerHTML = `<b>${escapeHtml(logLabel())}</b> · ` + bits.join(' · ');
    const clr = $('#logClearRange');
    if (clr) clr.hidden = !logRangeActive();

    const box = $('#logList');
    if (!box) return;
    box.innerHTML = '';
    if (!list.length) {
      const msg = (logState.kind === 'breaks' && !logRangeActive())
        ? 'No break recorded in this period yet — breaks are logged from the version that brought the log.'
        : 'Nothing matches this filter.';
      const d = document.createElement('div');
      d.className = 'log-empty';
      d.textContent = msg;
      box.appendChild(d);
      const mw = $('#logMoreWrap');
      if (mw) mw.hidden = true;
      return;
    }
    // group by day
    const days = [];
    const seen = new Map();
    for (const r of list) {
      const k = logYmd(new Date(r.start));
      if (!seen.has(k)) { const g = { key: k, date: logDayStart(new Date(r.start)), items: [] }; seen.set(k, g); days.push(g); }
      seen.get(k).items.push(r);
    }
    let drawn = 0;
    const total = list.length;
    const l10 = logL10n();
    const loc = lang === 'fr' ? 'fr-FR' : (lang === 'pl' ? 'pl-PL' : 'en-GB');
    for (const g of days) {
      if (drawn >= logState.shown) break;
      const dayFocus = g.items.filter((r) => r.kind === 'focus');
      const dayMin = dayFocus.reduce((n, r) => n + r.minutes + (r.overflowMin || 0), 0);
      const dayBr = g.items.length - dayFocus.length;
      const dayEl = document.createElement('div');
      dayEl.className = 'log-day';
      const head = document.createElement('div');
      head.className = 'log-day-head';
      const dn = g.date.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' });
      head.innerHTML = `<div class="log-day-name">${escapeHtml(dn)}<span>${g.key}</span></div>`
        + `<div class="log-day-tot"><span>${dayFocus.length} block${dayFocus.length === 1 ? '' : 's'}</span> · <span>${logDur(dayMin)}</span>${dayBr ? ' · <span>' + dayBr + ' break' + (dayBr === 1 ? '' : 's') + '</span>' : ''}</div>`;
      dayEl.appendChild(head);
      for (const r of g.items) {
        if (drawn >= logState.shown) break;
        const ki = logKindInfo(r);
        const row = document.createElement('div');
        row.className = 'log-row' + (r.kind === 'focus' ? '' : ' is-break');
        const endTxt = r.minutes ? ' <small>→ ' + escapeHtml(logHM(new Date(r.end))) + '</small>' : '';
        const durTxt = r.kind === 'focus'
          ? `${escapeHtml(String(r.minutes))} min` + (r.overflowMin ? ` <em title="${r.overflowMin} overflow minutes">+${escapeHtml(String(r.overflowMin))}</em>` : '')
          : (r.minutes ? `${escapeHtml(String(r.minutes))} min` : '—');
        const p = logProj(r.projectId);
        const projCell = r.kind === 'focus'
          ? `<i style="--pc:${safeColor(p.color)}"></i><span>${escapeHtml(p.name)}</span>`
          : '<span class="log-dash">—</span>';
        let note = '';
        if (r.kind === 'focus') note = r.partial ? l10.early : '';
        else note = l10[r.outcome] || r.outcome;
        row.innerHTML = `<div class="log-t">${escapeHtml(logHM(new Date(r.start)))}${endTxt}</div>`
          + `<div class="log-badge ${ki.cls}">${escapeHtml(ki.label)}</div>`
          + `<div class="log-dur">${durTxt}</div>`
          + `<div class="log-proj">${projCell}</div>`
          + `<div class="log-task">${escapeHtml(r.kind === 'focus' ? r.task : (r.kind === 'long' ? 'Long break' : 'Short break'))}</div>`
          + `<div class="log-note">${escapeHtml(note)}</div>`;
        dayEl.appendChild(row);
        drawn++;
      }
      box.appendChild(dayEl);
    }
    const mw = $('#logMoreWrap');
    if (mw) mw.hidden = drawn >= total;
    const mb = $('#logMore');
    if (mb) mb.textContent = `Show more (${total - drawn} left)`;
  }

  /* ---------- log exports (CSV, XLSX, PDF) with a summary block ---------- */
  function logExportRows() { return logFiltered().slice().sort((a, b) => a.start - b.start); }
  function logTable(list) {
    const head = ['Date', 'Start', 'End', 'Kind', 'Minutes', 'OverflowMinutes', 'PlannedMinutes', 'Project', 'Task', 'Note'];
    const l10 = LOG_KIND_TEXT.en;
    const body = list.map((r) => [
      logYmd(new Date(r.start)), logHM(new Date(r.start)), r.minutes ? logHM(new Date(r.end)) : '',
      r.kind === 'focus' ? (r.partial ? 'Focus (partial)' : 'Focus') : (r.kind === 'long' ? 'Long break' : 'Short break'),
      r.minutes, r.kind === 'focus' ? (r.overflowMin || 0) : 0, r.plannedMin || 25,
      r.kind === 'focus' ? logProj(r.projectId).name : '', r.kind === 'focus' ? r.task : '',
      r.kind === 'focus' ? (r.partial ? l10.early : '') : (l10[r.outcome] || r.outcome),
    ]);
    return { head, body };
  }
  function logSummaryLines(list) {
    const m = logMetrics(list);
    return [
      ['Focus blocks', m.blocks],
      ['Focus minutes', m.focusMin],
      ['Focus hours', m.focusHours.toFixed(1)],
      ['Breaks', m.breakCount],
      ['Break minutes', m.breakMin],
      ['Break hours', m.breakHours.toFixed(1)],
      ['Active days', m.activeDays],
      ['Average focus per active day (minutes)', m.avgMin.toFixed(0)],
    ];
  }
  function logFileBase() {
    const r = logRangeActive() ? (logState.from || 'start') + '_' + (logState.to || 'end') : logState.period;
    return 'cadence-log-' + r;
  }
  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function buildLogCsv() {
    const list = logExportRows();
    const { head, body } = logTable(list);
    const cell = (v) => { let x = String(v == null ? '' : v); if (/[";\n\r]/.test(x)) x = '"' + x.replace(/"/g, '""') + '"'; return x; };
    const lines = [];
    lines.push(['Cadence activity log', logLabel(), 'generated ' + new Date().toISOString()].map(cell).join(';'));
    for (const [k, v] of logSummaryLines(list)) lines.push(cell(k) + ';' + cell(v));
    lines.push('');
    lines.push(head.map(cell).join(';'));
    for (const r of body) lines.push(r.map(cell).join(';'));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const te = new TextEncoder();
  const z16 = (n) => [n & 255, (n >> 8) & 255];
  const z32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  function zipStore(files) {
    const chunks = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = te.encode(f.name);
      const crc = crc32(f.data), size = f.data.length;
      const local = [].concat([0x50, 0x4b, 0x03, 0x04], z16(20), z16(0), z16(0), z16(0), z16(0), z32(crc), z32(size), z32(size), z16(name.length), z16(0), Array.from(name));
      chunks.push(new Uint8Array(local), f.data);
      central.push([].concat([0x50, 0x4b, 0x01, 0x02], z16(20), z16(20), z16(0), z16(0), z16(0), z16(0), z32(crc), z32(size), z32(size), z16(name.length), z16(0), z16(0), z16(0), z16(0), z32(0), z32(offset), Array.from(name)));
      offset += local.length + size;
    }
    const cd = central.reduce((acc, c) => acc.concat(c), []);
    const out = [];
    for (const c of chunks) for (let i = 0; i < c.length; i++) out.push(c[i]);
    for (const b of cd) out.push(b);
    out.push(...[0x50, 0x4b, 0x05, 0x06], ...z16(0), ...z16(0), ...z16(central.length), ...z16(central.length), ...z32(cd.length), ...z32(offset), ...z16(0));
    return new Uint8Array(out);
  }
  const xmlEsc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function colName(n) { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function buildLogXlsx() {
    const list = logExportRows();
    const { head, body } = logTable(list);
    const summary = logSummaryLines(list);
    const rowsXml = [];
    let rn = 1;
    rowsXml.push(`<row r="${rn}">` + [`<c r="A${rn}" t="inlineStr" s="1"><is><t>${xmlEsc('Cadence activity log — ' + logLabel())}</t></is></c>`].join('') + '</row>');
    rn++;
    for (const [k, v] of summary) {
      rowsXml.push(`<row r="${rn}"><c r="A${rn}" t="inlineStr"><is><t>${xmlEsc(k)}</t></is></c><c r="B${rn}"><v>${Number(v) || 0}</v></c></row>`);
      rn++;
    }
    rn++;                                         // blank separator row
    const headerRow = rn;
    rowsXml.push(`<row r="${rn}">` + head.map((hv, ci) => `<c r="${colName(ci)}${rn}" t="inlineStr" s="1"><is><t>${xmlEsc(hv)}</t></is></c>`).join('') + '</row>');
    rn++;
    for (const r of body) {
      rowsXml.push(`<row r="${rn}">` + r.map((v, ci) => {
        const ref = colName(ci) + rn;
        return (typeof v === 'number') ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${xmlEsc(v)}</t></is></c>`;
      }).join('') + '</row>');
      rn++;
    }
    const widths = [15, 8, 8, 16, 9, 17, 15, 15, 28, 15];
    const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const lastRow = rn - 1;
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${rowsXml.join('')}</sheetData><autoFilter ref="A${headerRow}:${colName(head.length - 1)}${lastRow}"/></worksheet>`;
    const files = [
      { name: '[Content_Types].xml', data: te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`) },
      { name: '_rels/.rels', data: te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
      { name: 'xl/workbook.xml', data: te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Log" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
      { name: 'xl/_rels/workbook.xml.rels', data: te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
      { name: 'xl/styles.xml', data: te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`) },
      { name: 'xl/worksheets/sheet1.xml', data: te.encode(sheet) },
    ];
    return zipStore(files);
  }

  const PL_FOLD = { 'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z', 'Ą': 'A', 'Ć': 'C', 'Ę': 'E', 'Ł': 'L', 'Ń': 'N', 'Ó': 'O', 'Ś': 'S', 'Ź': 'Z', 'Ż': 'Z' };
  const pdfStr = (v) => String(v == null ? '' : v).replace(/[ąęćłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (c) => PL_FOLD[c] || c)
    .replace(/\u2013|\u2014/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const pdfW = (s, size) => String(s).length * size * 0.5;
  function pdfCrop(s, size, maxW) {
    let t = String(s == null ? '' : s);
    if (pdfW(t, size) <= maxW) return t;
    while (t.length > 1 && pdfW(t + '…', size) > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function buildLogPdf() {
    const list = logExportRows();
    const { head, body } = logTable(list);
    const m = logMetrics(list);
    const PAGE_W = 595.28, PAGE_H = 841.89, M = 36;
    // table = M … PAGE_W − M (523.28 pt); columns must stay inside it, otherwise the
    // rule lines end before the last column and look broken
    const cols = [
      { x: M, w: 54, key: 0, title: 'Date' },
      { x: M + 58, w: 38, key: 1, title: 'Start' },
      { x: M + 100, w: 38, key: 2, title: 'End' },
      { x: M + 142, w: 70, key: 3, title: 'Kind' },
      { x: M + 216, w: 24, key: 4, title: 'Min', right: true },
      { x: M + 244, w: 84, key: 7, title: 'Project' },
      { x: M + 332, w: 132, key: 8, title: 'Task' },
      { x: M + 468, w: 55.28, key: 9, title: 'Note' },
    ];
    const label = logLabel();
    const pages = [];
    let ops = [], y = 0;
    const txt = (size, bold, x, yy, s) => { ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${yy.toFixed(2)} Tm (${pdfStr(s)}) Tj ET`); };
    const line = (x1, y1, x2, y2, gray) => { ops.push(`${gray} ${gray} ${gray} RG 0.6 w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`); };
    function header(first) {
      y = PAGE_H - M;
      if (first) {
        txt(17, true, M, y - 14, 'Cadence - activity log');
        txt(9, false, M, y - 30, `${label}  ·  ${list.length} rows  ·  generated ${new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`);
        txt(8.6, true, M, y - 50, `Focus: ${m.blocks} blocks · ${m.focusMin} min · ${m.focusHours.toFixed(1)} h`);
        txt(8.6, false, M, y - 63, `Breaks: ${m.breakCount} · ${m.breakMin} min (${m.breakHours.toFixed(1)} h)   ·   Active days: ${m.activeDays}   ·   Average per active day: ${Math.round(m.avgMin)} min (${(m.avgMin / 60).toFixed(1)} h)`);
        y -= 82;
      } else {
        txt(9, false, M, y - 6, `Cadence - activity log  ·  ${label} (continued)`);
        y -= 22;
      }
      for (const c of cols) {
        const x = c.right ? c.x + c.w - pdfW(pdfCrop(c.title, 7.6, c.w), 7.6) : c.x;
        txt(7.6, true, x, y, pdfCrop(c.title, 7.6, c.w));
      }
      line(M, y - 4, PAGE_W - M, y - 4, 0.55);
      y -= 14;
    }
    header(true);
    for (const r of body) {
      if (y < M + 26) { pages.push(ops.join('\n')); ops = []; header(false); }
      for (const c of cols) {
        const v = r[c.key] == null ? '' : String(r[c.key]);
        const cropped = pdfCrop(v, 7.4, c.w);
        const x = c.right ? c.x + c.w - pdfW(cropped, 7.4) : c.x;
        txt(7.4, false, x, y, cropped);
      }
      y -= 11.5;
      line(M, y + 4.5, PAGE_W - M, y + 4.5, 0.9);
    }
    if (!body.length) txt(9, false, M, y, 'No row for this filter.');
    pages.push(ops.join('\n'));
    for (let i = 0; i < pages.length; i++) pages[i] += `\nBT /F1 8 Tf 1 0 0 1 ${(PAGE_W / 2 - 22).toFixed(2)} ${(M - 14).toFixed(2)} Tm (page ${i + 1} / ${pages.length}) Tj ET`;
    const objs = [null, null, null, null];
    const add = (v) => { objs.push(v); return objs.length; };
    const pageIds = [];
    for (const content of pages) {
      const stream = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
      const cid = add(stream);
      pageIds.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cid} 0 R >>`));
    }
    objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => id + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`;
    objs[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    const parts = ['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'];
    let len = parts[0].length;
    const offsets = [0];
    objs.forEach((o, i) => { offsets.push(len); const str = `${i + 1} 0 obj\n${o}\nendobj\n`; parts.push(str); len += str.length; });
    const xrefPos = len;
    let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objs.length; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    parts.push(xref);
    parts.push(`trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);
    const pdf = parts.join('');
    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 255;
    return bytes;
  }

  // log controls
  if ($('#logPeriods')) {
    $('#logPeriods').addEventListener('click', (e) => {
      const b = e.target.closest('[data-period]');
      if (!b) return;
      logState.period = b.dataset.period;
      logState.from = ''; logState.to = '';
      if ($('#logFrom')) $('#logFrom').value = '';
      if ($('#logTo')) $('#logTo').value = '';
      logState.shown = 40;
      renderLog();
    });
    if ($('#logFrom')) $('#logFrom').addEventListener('change', (e) => { logState.from = e.target.value; logState.shown = 40; renderLog(); });
    if ($('#logTo')) $('#logTo').addEventListener('change', (e) => { logState.to = e.target.value; logState.shown = 40; renderLog(); });
    if ($('#logClearRange')) $('#logClearRange').addEventListener('click', () => {
      logState.from = ''; logState.to = '';
      if ($('#logFrom')) $('#logFrom').value = '';
      if ($('#logTo')) $('#logTo').value = '';
      logState.shown = 40;
      renderLog();
    });
    if ($('#logKind')) $('#logKind').addEventListener('change', (e) => { logState.kind = e.target.value; logState.shown = 40; renderLog(); });
    if ($('#logProject')) $('#logProject').addEventListener('change', (e) => { logState.project = e.target.value; logState.shown = 40; renderLog(); });
    if ($('#logMore')) $('#logMore').addEventListener('click', () => { logState.shown += 60; renderLog(); });
    if ($('#logCsv')) $('#logCsv').addEventListener('click', () => saveBlob(new Blob([buildLogCsv()], { type: 'text/csv;charset=utf-8' }), logFileBase() + '.csv'));
    if ($('#logXlsx')) $('#logXlsx').addEventListener('click', () => saveBlob(new Blob([buildLogXlsx()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), logFileBase() + '.xlsx'));
    if ($('#logPdf')) $('#logPdf').addEventListener('click', () => saveBlob(new Blob([buildLogPdf()], { type: 'application/pdf' }), logFileBase() + '.pdf'));
  }
  // exposed for the checks (and so the log can be inspected from the console)
  window.__cadLog = { logRows, logFiltered, logMetrics, buildLogCsv, buildLogXlsx, buildLogPdf, logState };

  /* ---------- page views: Timer | Log (hash #log), the Log card is a page of its own ---------- */
  function viewFromHash() { return location.hash === '#log' ? 'log' : 'timer'; }
  function setView(v, push) {
    const log = v === 'log';
    const tv = $('#timerView'); const lv = $('#logView');
    if (tv) tv.hidden = log;
    if (lv) lv.hidden = !log;
    document.body.dataset.view = log ? 'log' : 'timer';
    document.querySelectorAll('#viewNav [data-view]').forEach((b) => {
      const on = b.dataset.view === v;
      b.classList.toggle('is-on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (log) {
      const pnl = $('#cubyPanel');
      if (pnl && !pnl.hidden) cubyShow(false);
      renderLog();
    }
    if (push && (log ? location.hash !== '#log' : location.hash)) {
      history.pushState(null, '', log ? '#log' : location.pathname + location.search);
    }
    window.scrollTo(0, 0);
  }
  if ($('#viewNav')) $('#viewNav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) setView(b.dataset.view, true);
  });
  window.addEventListener('hashchange', () => setView(viewFromHash(), false));
  window.addEventListener('popstate', () => setView(viewFromHash(), false));
  setView(viewFromHash(), false);

  /* ---------- in-app updates: desktop shell only (tauri-plugin-updater + process) ---------- */
  (function initUpdater() {
    const T = window.__TAURI__;
    const block = $('#updatesBlock');
    if (!block || !T || !T.updater || !T.process) return;   // PWA / browser: no update UI
    block.hidden = false;
    const stEl = $('#updStatus'), notesEl = $('#updNotes'), curEl = $('#updCurrent'), badge = $('#updBadge');
    const btnCheck = $('#updCheck'), btnInstall = $('#updInstall');
    if (!stEl || !notesEl || !btnCheck || !btnInstall) return;
    let pending = null;
    const say = (t) => { stEl.textContent = translate(t, lang); };
    if (curEl && T.app && T.app.getVersion) {
      T.app.getVersion().then((v) => { if (curEl) curEl.textContent = 'v' + v; }).catch(() => {});
    }
    async function checkUpdates(announce) {
      if (announce) say('Checking for updates…');
      try {
        const upd = await T.updater.check();
        if (!upd) {
          pending = null; btnInstall.hidden = true; notesEl.hidden = true;
          if (badge) badge.hidden = true;
          say(announce ? 'You are on the latest version.' : '');
          return;
        }
        pending = upd;
        btnInstall.hidden = false;
        notesEl.textContent = upd.body || '';
        notesEl.hidden = !upd.body;
        if (badge) { badge.hidden = false; badge.textContent = translate('Update available', lang); }
        say('Version ' + upd.version + ' is available.');
      } catch (e) {
        if (announce) say('Update check failed — try again later.');
      }
    }
    async function installUpdate() {
      if (!pending) return;
      btnInstall.hidden = true;
      btnCheck.disabled = true;
      say('Downloading the update…');
      try {
        let total = 0, got = 0;
        await pending.downloadAndInstall((ev) => {
          if (ev.event === 'Started') { total = ev.data.contentLength || 0; }
          else if (ev.event === 'Progress') {
            got += ev.data.chunkLength || 0;
            say(total ? 'Downloading the update… ' + Math.round(got / total * 100) + ' %' : 'Downloading the update…');
          } else if (ev.event === 'Finished') { say('Installing the update…'); }
        });
        say('Restarting…');
        await T.process.relaunch();
      } catch (e) {
        btnCheck.disabled = false;
        btnInstall.hidden = false;
        say('Update failed — ' + (e && e.message ? e.message : 'unknown error'));
      }
    }
    btnCheck.addEventListener('click', () => checkUpdates(true));
    btnInstall.addEventListener('click', () => installUpdate());
    // silent check at startup: when an update exists, the Settings header shows the badge
    setTimeout(() => checkUpdates(false), 2500);
  })();

  function bootFailed(err) {
    // A stale HTML paired with a newer script, or a browser that refuses a file: say so
    // instead of leaving a dead page that looks like a design without content.
    const box = document.createElement('p');
    box.className = 'boot-error';
    box.textContent = 'Cadence could not start: ' + (err && err.message ? err.message : String(err))
      + ' — hard-reload the page (Ctrl/Cmd + Shift + R) to pick up the latest files.';
    document.body.insertBefore(box, document.body.firstChild);
  }
  boot().catch(bootFailed);
})();
