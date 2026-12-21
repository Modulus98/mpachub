/* =====================================================================
   BACKENDS — same interface for real Firebase and the in-tab demo
   A collection name may be a sub-collection path, e.g. "activities/ID/tasks".
   ===================================================================== */
const PARAMS = new URLSearchParams(location.search);
// The config block may be pasted as Firebase's snippet ("const firebaseConfig = …") or as FIREBASE_CONFIG.
const FB_CONFIG = (typeof FIREBASE_CONFIG !== 'undefined' && FIREBASE_CONFIG) || (typeof firebaseConfig !== 'undefined' && firebaseConfig) || {};
const IS_CONFIGURED = !!FB_CONFIG.apiKey && !/^PASTE/i.test(FB_CONFIG.apiKey);
const USE_EMULATOR = PARAMS.has('emulator') && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

const FirebaseBackend = {
  mode: 'firebase',
  async init() {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/`;
    for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js']) await loadScript(base + f);
    firebase.initializeApp(FB_CONFIG);
    this.auth = firebase.auth();
    this.db = firebase.firestore();
    if (USE_EMULATOR) { this.auth.useEmulator('http://127.0.0.1:9099'); this.db.useEmulator('127.0.0.1', 8080); }
  },
  _u(u) { return u ? { uid: u.uid, email: (u.email || '').toLowerCase(), emailVerified: !!u.emailVerified } : null; },
  onAuth(cb) { return this.auth.onAuthStateChanged(u => cb(this._u(u))); },
  signIn(email, pw) { return this.auth.signInWithEmailAndPassword(email, pw); },
  async signUp(email, pw) {
    const cred = await this.auth.createUserWithEmailAndPassword(email, pw);
    try { await cred.user.sendEmailVerification(); } catch (_) { /* resend available on next screen */ }
    return cred;
  },
  signOut() { return this.auth.signOut(); },
  resetPassword(email) { return this.auth.sendPasswordResetEmail(email); },
  // Change password while signed in: Firebase asks for the current password again first.
  async changePassword(current, next) {
    const u = this.auth.currentUser;
    if (!u || !u.email) { const e = new Error('Not signed in'); e.code = 'auth/no-current-user'; throw e; }
    await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, current));
    await u.updatePassword(next);
  },
  sendVerification() { return this.auth.currentUser.sendEmailVerification(); },
  // The signed-in person's ID token, for the club's email-notice script (e2-mail.js) to read Firestore as them.
  async idToken() { const u = this.auth.currentUser; return u ? u.getIdToken() : ''; },
  async refreshUser() {
    const u = this.auth.currentUser; if (!u) return null;
    await u.reload(); await u.getIdToken(true);
    return this._u(this.auth.currentUser);
  },
  _q(col, where) { let q = this.db.collection(col); (where || []).forEach(w => { q = q.where(w[0], w[1], w[2]); }); return q; },
  async getDoc(col, id) { const s = await this.db.collection(col).doc(id).get(); return s.exists ? { id: s.id, ...s.data() } : null; },
  async query(col, where) { const s = await this._q(col, where).get(); return s.docs.map(d => ({ id: d.id, ...d.data() })); },
  newId(col) { return this.db.collection(col).doc().id; },
  arrayUnion(...v) { return firebase.firestore.FieldValue.arrayUnion(...v); },
  arrayRemove(...v) { return firebase.firestore.FieldValue.arrayRemove(...v); },
  setDoc(col, id, data) { return this.db.collection(col).doc(id).set(data); },
  async addDoc(col, data) { const r = await this.db.collection(col).add(data); return r.id; },
  updateDoc(col, id, data) { return this.db.collection(col).doc(id).update(data); },
  deleteDoc(col, id) { return this.db.collection(col).doc(id).delete(); },
  batch(ops) {
    const b = this.db.batch();
    for (const o of ops) {
      const ref = this.db.collection(o.col).doc(o.id);
      if (o.op === 'set') b.set(ref, o.data); else if (o.op === 'update') b.update(ref, o.data); else b.delete(ref);
    }
    return b.commit();
  },
  // opts (since 9.0): { order: [field, 'asc'|'desc'], limit: n } for long lists such as a chat's messages.
  watchCol(col, cb, where, onErr, opts) {
    let q = this._q(col, where);
    if (opts && opts.order) q = q.orderBy(opts.order[0], opts.order[1] || 'asc');
    if (opts && opts.limit) q = q.limit(opts.limit);
    return q.onSnapshot(s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), e => onErr && onErr(e));
  },
  watchDoc(col, id, cb, onErr) {
    return this.db.collection(col).doc(id).onSnapshot(s => cb(s.exists ? { id: s.id, ...s.data() } : null), e => onErr && onErr(e));
  },
};

/* ---------------- Demo: sample data in this tab, nothing saved ---------------- */
const DemoBackend = (() => {
  const store = {};
  const listeners = new Set();
  let authCb = null, current = null;
  const wait = (ms = 90) => new Promise(r => setTimeout(r, ms));
  const C = (c) => store[c] || (store[c] = new Map());
  const matches = (d, where) => !where || where.every(([f, op, v]) => op === '==' ? d[f] === v : op === 'array-contains' ? Array.isArray(d[f]) && d[f].includes(v) : true);
  function fire(l) {
    if (l.id) { const d = C(l.col).get(l.id); l.cb(d ? { id: l.id, ...clone(d) } : null); }
    else {
      let list = [...C(l.col)].map(([id, d]) => ({ id, ...clone(d) })).filter(d => matches(d, l.where));
      const o = l.opts || {};
      if (o.order) { const [f, dir] = o.order, k = dir === 'desc' ? -1 : 1; list.sort((x, y) => (x[f] > y[f] ? k : x[f] < y[f] ? -k : 0)); }
      if (o.limit) list = list.slice(0, o.limit);
      l.cb(list);
    }
  }
  const notify = (cols) => listeners.forEach(l => { if (cols.includes(l.col)) fire(l); });
  const put = (col, id, data) => C(col).set(id, clone(data));
  // Firestore-style update: "a.b" keys set nested fields; arrayUnion adds missing items.
  const applyUpdate = (cur, data) => {
    const out = clone(cur);
    Object.entries(clone(data)).forEach(([k, v]) => {
      if (v && typeof v === 'object' && Array.isArray(v.__arrayRemove)) { const now_ = Array.isArray(out[k]) ? out[k] : []; v = now_.filter(x => !v.__arrayRemove.includes(x)); }
      if (v && typeof v === 'object' && Array.isArray(v.__arrayUnion)) { const now_ = Array.isArray(out[k]) ? out[k] : []; v = [...now_, ...v.__arrayUnion.filter(x => !now_.includes(x))]; }
      if (k.includes('.')) setPath(out, k, v); else out[k] = v;
    });
    return out;
  };

  function seed() {
    const t = now(), D = 86400e3;
    const ctx = { t, D, T: todayStr(), put, people: DEMO_PEOPLE, admins: DEMO_ADMINS, get: (c, id) => C(c).get(id), all: (c) => [...C(c)] };
    DEMO_ADMINS.forEach(a => put('admins', a.uid, { name: a.name, email: a.email }));
    DEMO_PEOPLE.forEach((p, i) => {
      put('members', p.uid, { name: p.name, role: p.role, email: p.email, studentId: 'VC2400' + (31 + i), joinedAt: t - (40 - i) * D, inviteEmail: p.email });
      put('pendingMembers', p.email, { name: p.name, role: p.role, email: p.email, studentId: 'VC2400' + (31 + i), claimedBy: p.uid, claimedAt: t - (40 - i) * D, invitedAt: t - (45 - i) * D, invitedBy: DEMO_ADMINS[0].uid, invitedByName: DEMO_ADMINS[0].name, source: 'sheet' });
      put('memberLog', 'log' + i, { action: 'added', memberName: p.name, email: p.email, fromRole: '', toRole: p.role, reason: 'Committee sheet 2025-2026', byUid: DEMO_ADMINS[0].uid, byName: DEMO_ADMINS[0].name, at: t - (45 - i) * D });
    });
    DEMO_FORMERS.forEach(f => put('formers', f.email, { name: f.name, email: f.email, role: f.role, term: f.term, since: t - 200 * D, by: DEMO_ADMINS[0].uid, byName: DEMO_ADMINS[0].name, uid: f.uid }));   // uid kept, as Set terms does
    put('settings', 'links', { termLabel: '2025-2026', termStart: addDays(ctx.T, -200), termStarts: { '2025-2026': addDays(ctx.T, -200) }, advisorName: DEMO_ADMINS[0].name, advisor2Name: DEMO_ADMINS[1].name,
      published: true, previewed: {}, committeeImportedAt: t - 45 * D, updatedAt: t - 45 * D, updatedBy: DEMO_ADMINS[0].uid, updatedByName: DEMO_ADMINS[0].name });
    // Each module adds its own sample data.
    ['seedMeetings', 'seedActivities', 'seedAccounts', 'seedEvaluations', 'seedNotifications'].forEach(fn => { if (typeof window[fn] === 'function') window[fn](ctx); });
    if (typeof HOOKS !== 'undefined') HOOKS.seed.forEach(f => { try { f(ctx); } catch (e) { console.error('seed', e); } });   // feature modules' demo data
  }

  return {
    mode: 'demo',
    async init() { seed(); },
    arrayUnion(...v) { return { __arrayUnion: v }; },
    arrayRemove(...v) { return { __arrayRemove: v }; },
    personas() {
      return [
        ...DEMO_ADMINS.map(a => ({ uid: a.uid, name: a.name, role: 'Admin' })),
        ...DEMO_PEOPLE.map(p => ({ uid: p.uid, name: p.name, role: p.role })),
        ...DEMO_CREW.map(c => ({ uid: c.uid, name: c.name, role: 'Event crew' })),
        ...DEMO_FORMERS.map(f => ({ uid: f.uid, name: f.name, role: `View only (former ${f.role})` })),
        ...DEMO_CLUB.map(c => ({ uid: c.uid, name: c.name, role: 'Club member' })),
      ];
    },
    onAuth(cb) { authCb = cb; setTimeout(() => cb(current), 0); return () => {}; },
    async signInAs(uid) {
      await wait(120);
      const a = C('admins').get(uid) || C('members').get(uid) || DEMO_CREW.find(c => c.uid === uid) || DEMO_FORMERS.find(f => f.uid === uid) || DEMO_CLUB.find(c => c.uid === uid) || DEMO_PEOPLE.find(p => p.uid === uid);
      current = { uid, email: a ? a.email : uid + '@example.edu', emailVerified: true };
      authCb && authCb(current);
    },
    async signOut() { current = null; authCb && authCb(null); },
    async resetPassword() { await wait(); },
    async changePassword(current, next) { await wait(); if (!current) { const e = new Error('wrong'); e.code = 'auth/wrong-password'; throw e; } },
    async sendVerification() { await wait(); },
    async refreshUser() { return current; },
    async idToken() { return current ? 'demo' : ''; },
    async getDoc(col, id) { await wait(30); const d = C(col).get(id); return d ? { id, ...clone(d) } : null; },
    async query(col, where) { await wait(30); return [...C(col)].map(([id, d]) => ({ id, ...clone(d) })).filter(d => matches(d, where)); },
    newId() { return rid(); },
    async setDoc(col, id, data) { await wait(); C(col).set(id, clone(data)); notify([col]); },
    async addDoc(col, data) { const id = rid(); await this.setDoc(col, id, data); return id; },
    async updateDoc(col, id, data) {
      await wait();
      const cur = C(col).get(id);
      if (!cur) { const e = new Error('not-found'); e.code = 'not-found'; throw e; }
      C(col).set(id, applyUpdate(cur, data)); notify([col]);
    },
    async deleteDoc(col, id) { await wait(); C(col).delete(id); notify([col]); },
    async batch(ops) {
      await wait();
      for (const o of ops) if (o.op === 'update' && !C(o.col).has(o.id)) { const e = new Error('not-found'); e.code = 'not-found'; throw e; }
      for (const o of ops) {
        if (o.op === 'set') C(o.col).set(o.id, clone(o.data));
        else if (o.op === 'update') C(o.col).set(o.id, applyUpdate(C(o.col).get(o.id), o.data));
        else C(o.col).delete(o.id);
      }
      notify([...new Set(ops.map(o => o.col))]);
    },
    watchCol(col, cb, where, onErr, opts) { const l = { col, cb, where, opts }; listeners.add(l); setTimeout(() => listeners.has(l) && fire(l), 0); return () => listeners.delete(l); },
    watchDoc(col, id, cb) { const l = { col, id, cb }; listeners.add(l); setTimeout(() => listeners.has(l) && fire(l), 0); return () => listeners.delete(l); },
  };
})();

// Sample people for demo mode (made-up names, not the real committee).
const DEMO_ADMINS = [
  { uid: 'demo-adv1', name: 'Dr. Aminah Yusof', email: 'advisor1@example.edu' },
  { uid: 'demo-adv2', name: 'Mr. Daniel Lau', email: 'advisor2@example.edu' },
];
const DEMO_PEOPLE = [
  { uid: 'demo-pres', name: 'Tan Jia Hui', role: 'President' },
  { uid: 'demo-vp', name: 'Muhammad Irfan', role: 'Vice President' },
  { uid: 'demo-sec', name: 'Lee Xin Yi', role: 'Secretary' },
  { uid: 'demo-tre', name: 'Kavitha Raman', role: 'Treasurer' },
  { uid: 'demo-pub', name: 'Nur Aisyah', role: 'Publicity Exco' },
  { uid: 'demo-mm', name: 'Ong Zhi Wei', role: 'Multimedia Exco' },
  { uid: 'demo-pr', name: 'Arjun Nair', role: 'Event Coordinator Exco' },
].map(p => ({ ...p, email: p.name.toLowerCase().replace(/[^a-z]+/g, '.') + '@students.example.edu' }));
const DEMO_CREW = [{ uid: 'demo-crew', name: 'Chloe Wong', email: 'chloe.wong@students.example.edu' }];
// A former committee member with view-only access (formers/{email}, 5-admin.js). Made up.
// A club member on the Club members list who signs in to their own pages (y-memberportal.js). Made up.
const DEMO_CLUB = [{ uid: 'demo-cm', name: 'Lim Jun Hao', email: 'lim.jun.hao@students.example.edu' }];
const DEMO_FORMERS = [{ uid: 'demo-old', name: 'Hafiz Rahman', email: 'hafiz.rahman@students.example.edu', role: 'Secretary', term: '2024-2025' }];

// Admin preview ("View as") is read-only: every write is refused before it reaches the database. So is a former
// committee member with view-only access (the rules refuse their writes too); their own password stays theirs.
const Backend = (() => {
  const real = (IS_CONFIGURED && !PARAMS.has('demo')) ? FirebaseBackend : DemoBackend;
  // A view-only former committee member may still write their handover notes (x-formeredit.js; the rules check the rest).
  // A club member (y-memberportal.js) writes only their own "I'm going" (the rules check it is theirs).
  const rsvpOnly = (k, a) => (['setDoc', 'deleteDoc'].includes(k) && /^memberPosts\/[^/]+\/rsvps$/.test(String(a[0])))
    || (['setDoc', 'updateDoc', 'deleteDoc'].includes(k) && (a[0] === 'pushDevices' || a[0] === 'pushTokens'))   // and their own phone (y5-phoneapp.js, since 5.2)
    // and registering for an event or cancelling (y8-eventreg.js, since 6.0): their registration with the event's counts
    || (k === 'batch' && Array.isArray(a[0]) && a[0].length > 0 && a[0].every(o => o && (/^regs\/[^/]+\/list$/.test(String(o.col)) || o.col === 'publicEvents')))
    // and the brainstorm wall and split bills (c3-wall.js, c4-splits.js, since 8.0): the rules check what is theirs
    || (['setDoc', 'updateDoc', 'deleteDoc'].includes(k) && WL_OPEN_COLS(a[0]))
    || (k === 'batch' && Array.isArray(a[0]) && a[0].length > 0 && a[0].every(o => o && WL_OPEN_COLS(o.col)));
  function WL_OPEN_COLS(c) { return ['wallNotes', 'wallReplies', 'splits'].includes(String(c)) || /^splits\/[^/]+\/receipts$/.test(String(c)); }
  const handoverOnly = (k, a) => (['setDoc', 'updateDoc', 'deleteDoc'].includes(k) && a[0] === 'handovers')
    || (k === 'batch' && Array.isArray(a[0]) && a[0].length > 0 && a[0].every(o => o && o.col === 'handovers'));
  const guard = (fn, k) => function (...a) {
    if (typeof S !== 'undefined' && S.viewAs) { const e = new Error('preview'); e.code = 'preview'; return Promise.reject(e); }
    if (typeof S !== 'undefined' && S.me && S.me.type === 'former' && k !== 'changePassword' && !handoverOnly(k, a) && !rsvpOnly(k, a)) { const e = new Error('viewonly'); e.code = 'viewonly'; return Promise.reject(e); }
    if (typeof S !== 'undefined' && S.me && S.me.type === 'clubmember' && k !== 'changePassword' && !rsvpOnly(k, a)) { const e = new Error('viewonly'); e.code = 'viewonly'; return Promise.reject(e); }
    return fn.apply(this, a);
  };
  const wrapped = Object.create(real);
  ['setDoc', 'addDoc', 'updateDoc', 'deleteDoc', 'batch', 'changePassword'].forEach(k => { wrapped[k] = guard(real[k], k); });
  return wrapped;
})();
