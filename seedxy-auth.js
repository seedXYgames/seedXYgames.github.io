/**
 * SeedXY Games: one player account and cloud save for every game.
 * Firebase Auth (Google or GitHub, same account) + Cloud Firestore, one document per player: users/{uid}.
 * Each player picks one permanent, unique username: usernames/{lowercase name}. firestore.rules enforces both.
 *
 * This is the only copy. Games load it from https://seedxygames.github.io/seedxy-auth.js,
 * so a fix here reaches every game. See README.md for how to add a game.
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  GithubAuthProvider, 
  signOut, 
  linkWithPopup,
  linkWithCredential,
  onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { 
  getFirestore, 
  doc, 
  getDoc, 
  setDoc, 
  writeBatch,
  onSnapshot 
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCqjKORWUioWuX308pgjl3UcYHFcDoKqWA",
  authDomain: "seedxy-games.firebaseapp.com",
  projectId: "seedxy-games",
  storageBucket: "seedxy-games.firebasestorage.app",
  messagingSenderId: "729097052879",
  appId: "1:729097052879:web:a1959498df0eb988a60dba"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const googleProvider = new GoogleAuthProvider();
const githubProvider = new GithubAuthProvider();

/** Every game that saves progress. `id` is the field in the player's document, `key` the localStorage key. */
const GAMES = [
  { id: 'tds', key: 'tds.progress.v1', path: 'the-dark-seed', name: 'The Dark Seed', icon: '🌲' },
  { id: 'ths', key: 'ths.progress.v1', path: 'the-hospital-seed', name: 'The Hospital Seed', icon: '🏥' },
];

const LS_USER = 'seedxy.user';
/** uid the progress on this device belongs to; absent while playing as a guest. */
const LS_OWNER = 'seedxy.owner';

const IN_GAME = GAMES.some((g) => location.pathname.split('/').includes(g.path));

// State
let currentUser = null;
let cloudData = null;
/** True once the server (not the offline cache) has told us what the cloud holds. */
let cloudReady = false;
let syncError = false;
/** The player's permanent username; null until the cloud, or this device's copy, tells us. */
let username = null;
/** True while a username is being saved: Firestore shows the write here before the server accepts it. */
let claiming = false;
let panelOpen = false;
/** GitHub or Google sign-in refused because the email already has an account: linked at the next sign-in. */
let pendingLink = null;
let unsubscribeFirestore = null;

/** A game keeps the player's language on its UI root; the site keeps it on <html>. */
const language = () => document.getElementById('ui-root')?.lang || document.documentElement.lang;
const tr = (it, en) => (language().startsWith('it') ? it : en);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function readLocal(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return isObject(v) ? v : null;
  } catch { return null; }
}

// ── Merge ───────────────────────────────────────────────────────────────────

/**
 * Joins two saves of the same game without losing anything: counters keep the higher value,
 * lists and maps are united. Works for any plain JSON save, so new games need no code here.
 */
function merge(local, cloud, name = '') {
  if (local === undefined || local === null) return cloud;
  if (cloud === undefined || cloud === null) return local;
  if (typeof local === 'number' && typeof cloud === 'number') return Math.max(local, cloud);
  if (Array.isArray(local) && Array.isArray(cloud)) {
    const all = [...new Set([...local, ...cloud])];
    return name === 'recent' ? all.slice(0, 12) : all.slice(-500);
  }
  if (isObject(local) && isObject(cloud)) {
    const out = {};
    for (const k of new Set([...Object.keys(cloud), ...Object.keys(local)])) {
      // An achievement keeps the details of the first time it was recorded.
      out[k] = name === 'unlocked' ? cloud[k] ?? local[k] : merge(local[k], cloud[k], k);
    }
    return out;
  }
  return local;
}

/**
 * Does `next` hold progress that `base` lacks? Order is ignored and so is `recent`, otherwise two
 * open devices with a different order would keep overwriting each other.
 */
function addsTo(next, base, name = '') {
  if (name === 'recent' || next === undefined || next === null) return false;
  if (base === undefined || base === null) return true;
  if (typeof next === 'number' && typeof base === 'number') return next > base;
  if (Array.isArray(next) && Array.isArray(base)) return base.length < 500 && next.some((v) => !base.includes(v));
  if (isObject(next) && isObject(base)) return Object.keys(next).some((k) => (name === 'unlocked' ? !(k in base) : addsTo(next[k], base[k], k)));
  return next !== base;
}

// ── Sync ────────────────────────────────────────────────────────────────────

/** Brings this device and the cloud to the same progress. Resolves to false if the upload failed. */
async function reconcile() {
  if (!currentUser || !cloudReady) return false;
  const uid = currentUser.uid;
  const owner = localStorage.getItem(LS_OWNER);
  // Progress left here by another account must not end up in this one. A guest's does.
  const foreign = !!owner && owner !== uid;
  const upload = {};
  for (const g of GAMES) {
    const cloud = cloudData?.[g.id];
    const local = foreign ? null : readLocal(g.key);
    const merged = merge(local, cloud);
    if (!merged) { if (foreign) localStorage.removeItem(g.key); continue; }
    if (foreign || !local || addsTo(merged, local)) localStorage.setItem(g.key, JSON.stringify(merged));
    if (addsTo(merged, cloud)) upload[g.id] = merged;
  }
  localStorage.setItem(LS_OWNER, uid);
  broadcastState();
  if (!Object.keys(upload).length) { syncError = false; return true; }
  try {
    await setDoc(doc(db, 'users', uid), {
      updatedAt: Date.now(),
      ...upload,
    }, { merge: true });
    syncError = false;
    return true;
  } catch (err) {
    console.warn('SeedXY sync:', err);
    syncError = true;
    refreshPanel();
    return false;
  }
}

/** Firestore waits for the network instead of failing, so give up after a few seconds. */
const withTimeout = (promise, ms = 6000) => Promise.race([promise, new Promise((r) => setTimeout(() => r(false), ms))]);

// ── Username ────────────────────────────────────────────────────────────────

/** Same limits as firestore.rules. */
const USERNAME = /^[A-Za-z0-9_]{3,16}$/;

/** Signed in, and the cloud says no username was chosen yet. */
const needsUsername = () => !!currentUser && cloudReady && !username;

/** Remembered with its uid, so another account on this device never shows the wrong name. */
function rememberedUsername(uid) {
  try {
    const u = JSON.parse(localStorage.getItem(LS_USER) || 'null');
    return u?.uid === uid && u.name ? u.name : null;
  } catch { return null; }
}

/** Resolves to null when the name was saved, or to the message to show. */
async function claimUsername(name) {
  if (!USERNAME.test(name)) return tr('Usa da 3 a 16 caratteri: lettere, numeri o _.', 'Use 3 to 16 characters: letters, numbers or _.');
  const uid = currentUser.uid;
  const ref = doc(db, 'usernames', name.toLowerCase());
  const taken = tr('Questo nome è già preso. Provane un altro.', 'That name is taken. Try another one.');
  claiming = true;
  try {
    if ((await getDoc(ref)).exists()) return taken;
    // Both or neither: the rules refuse a name without its player, and a second name.
    const batch = writeBatch(db);
    batch.set(ref, { uid, name });
    batch.set(doc(db, 'users', uid), { username: name }, { merge: true });
    await batch.commit();
  } catch (err) {
    console.warn('SeedXY username:', err);
    // Someone may have taken it in the meantime.
    const now = await getDoc(ref).catch(() => null);
    if (now?.exists() && now.data().uid !== uid) return taken;
    if (!now?.exists()) return tr('Non riesco a salvare il nome. Riprova tra poco.', 'Could not save the name. Try again in a moment.');
  } finally {
    claiming = false;
  }
  username = name;
  saveUser();
  return null;
}

/** What the site and the games see. `name` is the username, never the Google or GitHub name. */
function publicUser() {
  return currentUser ? { uid: currentUser.uid, name: username ?? tr('Giocatore', 'Player'), username, avatar: currentUser.photoURL || '' } : null;
}

function broadcastState() {
  const progress = Object.fromEntries(GAMES.map((g) => [g.id, readLocal(g.key)]));
  window.dispatchEvent(new CustomEvent('seedxy:state-changed', {
    detail: { isLoggedIn: !!currentUser, user: publicUser(), progress, tdsProgress: progress.tds, thsProgress: progress.ths },
  }));
}

// ── Sign-in ─────────────────────────────────────────────────────────────────

function loginErrorMessage(code) {
  switch (code) {
    case 'auth/popup-blocked':
      return tr('Il browser ha bloccato la finestra di accesso. Consenti i popup e riprova.', 'Your browser blocked the sign-in window. Allow pop-ups and try again.');
    case 'auth/network-request-failed':
      return tr('Nessuna connessione. Riprova tra poco.', 'No connection. Try again in a moment.');
    case 'auth/credential-already-in-use':
    case 'auth/email-already-in-use':
      return tr('Questo accesso è già collegato a un altro account SeedXY.', 'This sign-in already belongs to another SeedXY account.');
    default:
      return tr('Accesso non disponibile al momento. I progressi restano su questo dispositivo.', 'Sign-in is unavailable right now. Your progress stays on this device.');
  }
}

/** The player closed the window or pressed the button twice: nothing to report. */
const isCancelled = (err) => err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request';

async function login(provider) {
  try {
    const res = await signInWithPopup(auth, provider);
    if (pendingLink) await linkPending(res.user);
    togglePanel(false);
  } catch (err) {
    if (isCancelled(err)) return;
    if (err.code === 'auth/account-exists-with-different-credential') {
      // Same email, other provider. Never open a second account: ask for the first one and link this to it.
      pendingLink = {
        credential: (provider === githubProvider ? GithubAuthProvider : GoogleAuthProvider).credentialFromError(err),
        email: err.customData?.email,
        use: provider === githubProvider ? 'google' : 'github',
      };
      togglePanel(true);
      return;
    }
    console.error('SeedXY sign-in:', err.code, err.message);
    showToast(loginErrorMessage(err.code));
  }
}

async function linkPending(user) {
  const { credential, email } = pendingLink;
  pendingLink = null;
  // Only for the account the refused sign-in was about, not whichever account signs in next.
  if (!credential || !email || user.email !== email) return;
  try {
    await linkWithCredential(user, credential);
  } catch (err) {
    console.warn('SeedXY link:', err.code);
  }
}

/** Adds the other provider to the signed-in account, for players whose two emails differ. */
async function link(provider) {
  if (!currentUser) return;
  try {
    await linkWithPopup(currentUser, provider);
    showToast(tr('Collegato: ora puoi accedere in entrambi i modi.', 'Linked: you can now sign in either way.'));
    refreshPanel();
  } catch (err) {
    if (isCancelled(err)) return;
    console.error('SeedXY link:', err.code, err.message);
    showToast(loginErrorMessage(err.code));
  }
}

function saveUser() {
  if (!currentUser) return;
  if (username) localStorage.setItem(LS_USER, JSON.stringify({ uid: currentUser.uid, name: username, avatar: currentUser.photoURL || '' }));
  else localStorage.removeItem(LS_USER);
  refreshPanel();
  broadcastState();
}

// Global API
const SeedXY = {
  loginWithGoogle: () => login(googleProvider),
  loginWithGithub: () => login(githubProvider),
  linkGoogle: () => link(googleProvider),
  linkGithub: () => link(githubProvider),

  async logout() {
    const saved = await withTimeout(reconcile());
    try {
      await signOut(auth);
    } catch (err) {
      console.error('SeedXY sign-out:', err);
      showToast(tr('Disconnessione non riuscita. Riprova.', 'Could not sign out. Try again.'));
      return;
    }
    if (saved) {
      // It is all in the account: leave the device clean for the next player.
      for (const g of GAMES) localStorage.removeItem(g.key);
      localStorage.removeItem(LS_OWNER);
    }
    broadcastState();
    showToast(saved
      ? tr('Disconnesso. I progressi sono salvati nel tuo account.', 'Signed out. Your progress is saved in your account.')
      : tr('Disconnesso. I progressi non ancora salvati restano su questo dispositivo.', 'Signed out. Progress not saved yet stays on this device.'));
    togglePanel(false);
  },

  /** Games call this after saving to localStorage. It is silent. */
  async syncLocalProgress() { await reconcile(); },

  /** The "sync now" button: same thing, but tells the player how it went. */
  async syncNow() {
    const ok = await withTimeout(reconcile());
    showToast(ok ? tr('Progressi salvati nel tuo account.', 'Progress saved to your account.')
      : tr('Salvataggio online non riuscito. I progressi restano su questo dispositivo.', 'Could not save online. Your progress stays on this device.'));
  },

  /** { uid, name, username, avatar } or null. `username` is null until the player has chosen it. */
  getUser: publicUser,
  /** Firebase ID token, for a game server that must verify who is connecting. Null when signed out. */
  async getIdToken() { return currentUser ? currentUser.getIdToken() : null; },
  isLoggedIn() { return !!currentUser; },
  togglePanel(force) { togglePanel(force); },
};

window.SeedXY = SeedXY;

onAuthStateChanged(auth, (user) => {
  if (unsubscribeFirestore) { unsubscribeFirestore(); unsubscribeFirestore = null; }
  currentUser = user;
  cloudData = null;
  cloudReady = false;
  syncError = false;
  username = user ? rememberedUsername(user.uid) : null;
  if (user) {
    saveUser();
    unsubscribeFirestore = onSnapshot(doc(db, 'users', user.uid), (snap) => {
      // Offline, the cache answers "no document": acting on it could overwrite a better cloud save.
      if (snap.metadata.fromCache && !cloudReady) return;
      cloudData = snap.data() ?? null;
      cloudReady = true;
      if (!claiming) username = cloudData?.username ?? null;
      saveUser();
      reconcile().then(refreshPanel);
    }, (err) => {
      console.warn('SeedXY cloud save:', err);
      syncError = true;
      refreshPanel();
    });
  } else {
    localStorage.removeItem(LS_USER);
  }
  refreshPanel();
  broadcastState();
});

// A game running in another tab saved.
window.addEventListener('storage', (e) => {
  if (GAMES.some((g) => g.key === e.key)) reconcile();
});

// ── UI Modal & Panel ────────────────────────────────────────────────────────
const CSS = `
  :where(#seedxy-root) * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }

  #seedxy-root {
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 999999;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 12px;
    pointer-events: none;
  }

  #seedxy-panel {
    background: rgba(10,10,24,0.97);
    border: 1px solid rgba(255,255,255,0.14);
    border-radius: 20px;
    width: 340px;
    max-height: 80vh;
    overflow-y: auto;
    pointer-events: all;
    backdrop-filter: blur(18px);
    box-shadow: 0 20px 50px rgba(0,0,0,0.7);
    transition: opacity 0.2s, transform 0.2s;
    scrollbar-width: thin;
    scrollbar-color: rgba(255,255,255,0.1) transparent;
  }
  #seedxy-panel.hidden { visibility: hidden; opacity: 0; transform: translateY(10px) scale(0.96); pointer-events: none; }

  .sx-panel-head {
    padding: 16px 20px;
    border-bottom: 1px solid rgba(255,255,255,0.08);
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .sx-avatar {
    width: 44px; height: 44px;
    border-radius: 50%;
    border: 2px solid rgba(255,255,255,0.25);
    flex-shrink: 0;
    object-fit: cover;
  }
  .sx-avatar-ph {
    width: 44px; height: 44px;
    border-radius: 50%;
    background: linear-gradient(135deg, rgba(124,58,237,0.4), rgba(14,165,233,0.4));
    display: flex; align-items: center; justify-content: center;
    font-size: 22px; flex-shrink: 0;
  }
  .sx-user-name { color: #fff; font-weight: 700; font-size: 1rem; }
  .sx-user-sub  { color: rgba(255,255,255,0.45); font-size: 0.78rem; margin-top: 2px; }
  .sx-panel-head-info { flex: 1; min-width: 0; }

  .sx-section { padding: 16px 20px; }
  .sx-section + .sx-section { border-top: 1px solid rgba(255,255,255,0.06); }
  .sx-section-title {
    color: rgba(255,255,255,0.4);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-bottom: 10px;
    display: flex;
    justify-content: space-between;
  }

  .sx-stat-row {
    display: flex;
    justify-content: space-between;
    color: rgba(255,255,255,0.7);
    font-size: 0.84rem;
    padding: 4px 0;
  }
  .sx-stat-val { color: #fff; font-weight: 600; }

  .sx-login-box { padding: 22px 20px; display: flex; flex-direction: column; gap: 14px; }
  .sx-login-title { color: #fff; font-weight: 800; font-size: 1.15rem; }
  .sx-login-desc  { color: rgba(255,255,255,0.55); font-size: 0.84rem; line-height: 1.5; }

  .sx-btn {
    display: flex; align-items: center; justify-content: center; gap: 10px;
    padding: 12px 16px; border-radius: 12px; border: none; cursor: pointer;
    font-size: 0.9rem; font-weight: 700; transition: opacity 0.15s, transform 0.1s;
    text-decoration: none; pointer-events: all; width: 100%;
  }
  .sx-btn:hover { opacity: 0.9; }
  .sx-btn:active { transform: scale(0.98); }
  
  .sx-btn-google {
    background: #ffffff;
    color: #1f1f1f;
    box-shadow: 0 4px 14px rgba(255,255,255,0.15);
  }
  
  .sx-btn-github {
    background: #24292f;
    color: #ffffff;
    border: 1px solid rgba(255,255,255,0.15);
  }

  .sx-btn-gen { background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16); color: #fff; }
  .sx-btn-out { background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.6); }
  .sx-btn-out:hover { background: rgba(255,80,80,0.15); color: #ff6b6b; }

  #seedxy-fab {
    width: 48px; height: 48px; border-radius: 50%;
    background: rgba(10,10,24,0.92);
    border: 1px solid rgba(255,255,255,0.18);
    display: flex; align-items: center; justify-content: center;
    padding: 0; cursor: pointer; pointer-events: all;
    backdrop-filter: blur(12px);
    box-shadow: 0 8px 24px rgba(0,0,0,0.6);
    transition: transform 0.15s, border-color 0.15s;
    flex-shrink: 0;
  }
  #seedxy-fab:hover { transform: scale(1.08); border-color: rgba(255,255,255,0.35); }
  #seedxy-fab img { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
  #seedxy-fab .sx-fab-icon { display: block; width: 28px; height: 28px; font-size: 0; background: url('https://seedxygames.github.io/assets/favicon.svg') center/contain no-repeat; }

  #seedxy-toast {
    position: fixed; bottom: 84px; right: 24px;
    background: rgba(14,14,28,0.97);
    border: 1px solid rgba(255,255,255,0.18);
    border-radius: 12px; padding: 12px 18px;
    color: #fff; font-size: 0.88rem; font-weight: 500;
    z-index: 9999999; pointer-events: none;
    display: flex; align-items: center; gap: 10px;
    backdrop-filter: blur(14px);
    box-shadow: 0 10px 30px rgba(0,0,0,0.7);
    transition: opacity 0.25s, transform 0.25s;
    max-width: 340px;
  }
  #seedxy-toast.hidden { opacity: 0; transform: translateY(6px); }

  .sx-input {
    width: 100%; padding: 12px 14px !important; border-radius: 12px;
    background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.3);
    color: #fff; font-size: 1rem; pointer-events: all; user-select: text;
  }
  /* First sign-in: nothing else can be used until the username is chosen. */
  #seedxy-root.sx-locked { inset: 0; align-items: center; justify-content: center; background: rgba(0,0,0,0.75); pointer-events: all; max-width: none !important; }
  #seedxy-root.sx-locked #seedxy-fab { display: none; }

  /* In a game the account button only shows on the menu, profile and end-of-shift screens
     (the games put data-screen on their UI root), never while playing. */
  body.sx-in-game:not(:has([data-screen="menu"], [data-screen="achievements"], [data-screen="summary"])) #seedxy-root { display: none; }
`;

function inject() {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  document.body.classList.toggle('sx-in-game', IN_GAME);

  const root = document.createElement('div');
  root.id = 'seedxy-root';

  const panel = document.createElement('div');
  panel.id = 'seedxy-panel';
  panel.className = 'hidden';
  panel.addEventListener('click', (e) => {
    const action = e.target.closest('[data-sx]')?.dataset.sx;
    if (action === 'close') togglePanel(false);
    else if (action) SeedXY[action]();
  });
  root.appendChild(panel);

  const fab = document.createElement('button');
  fab.id = 'seedxy-fab';
  fab.type = 'button';
  fab.addEventListener('click', () => togglePanel());
  root.appendChild(fab);

  const toast = document.createElement('div');
  toast.id = 'seedxy-toast';
  toast.className = 'hidden';
  toast.setAttribute('role', 'status');
  document.body.append(toast, root);
  refreshPanel();
}

function refreshPanel() {
  renderFAB();
  renderMainPanel();
}

function avatar(cls, fallback) {
  const url = currentUser?.photoURL;
  return url ? `<img class="${cls}" src="${esc(url)}" alt="" referrerpolicy="no-referrer">` : fallback;
}

function renderFAB() {
  const fab = document.getElementById('seedxy-fab');
  if (!fab) return;
  fab.innerHTML = avatar('', '<span class="sx-fab-icon">🌱</span>');
  fab.title = currentUser ? publicUser().name : tr('Accedi e salva i progressi', 'Sign in and save your progress');
  fab.setAttribute('aria-label', fab.title);
}

const PROVIDERS = {
  google: { id: 'google.com', name: 'Google', login: 'loginWithGoogle', link: 'linkGoogle', icon: `<svg width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg>` },
  github: { id: 'github.com', name: 'GitHub', login: 'loginWithGithub', link: 'linkGithub', icon: `<svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>` },
};

function renderMainPanel() {
  const panel = document.getElementById('seedxy-panel');
  if (!panel) return;
  const mustChoose = needsUsername();
  document.getElementById('seedxy-root').classList.toggle('sx-locked', mustChoose);
  panel.className = panelOpen || mustChoose ? '' : 'hidden';
  if (mustChoose) { renderUsernameForm(panel); return; }
  if (!panelOpen) { panel.replaceChildren(); return; }
  const close = `<button data-sx="close" aria-label="${tr('Chiudi', 'Close')}" style="background:none;border:none;color:rgba(255,255,255,0.6);cursor:pointer;font-size:1.2rem">&times;</button>`;

  if (!currentUser) {
    const choices = pendingLink ? [PROVIDERS[pendingLink.use]] : Object.values(PROVIDERS);
    const text = pendingLink
      ? tr(`Hai già un account SeedXY con questa email. Entra con ${choices[0].name}: da qui in poi funzioneranno entrambi.`, `You already have a SeedXY account with this email. Continue with ${choices[0].name}: from then on both will work.`)
      : tr('Un account per tutti i giochi SeedXY. Quello che hai già giocato su questo dispositivo viene aggiunto al tuo account.', 'One account for every SeedXY game. What you have already played on this device is added to your account.');
    panel.innerHTML = `
      <div class="sx-login-box">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div class="sx-login-title">SeedXY Passport</div>
          ${close}
        </div>
        <div class="sx-login-desc">${text}</div>
        ${choices.map((p) => `<button class="sx-btn sx-btn-gen" data-sx="${p.login}">${p.icon} ${tr('Continua con', 'Continue with')} ${p.name}</button>`).join('')}
      </div>`;
    return;
  }

  const status = syncError
    ? tr('Salvataggio online non disponibile', 'Online save unavailable')
    : cloudReady ? tr('Progressi salvati online', 'Progress saved online') : tr('Sincronizzazione…', 'Syncing…');

  const linked = currentUser.providerData.map((d) => d.providerId);
  const unlinked = Object.values(PROVIDERS).filter((p) => !linked.includes(p.id));

  panel.innerHTML = `
    <div class="sx-panel-head">
      ${avatar('sx-avatar', '<div class="sx-avatar-ph">👤</div>')}
      <div class="sx-panel-head-info">
        <div class="sx-user-name">${esc(publicUser().name)}</div>
        <div class="sx-user-sub">${status}</div>
      </div>
      ${close}
    </div>
    ${GAMES.map((g) => {
      const p = readLocal(g.key);
      return `
    <div class="sx-section">
      <div class="sx-section-title"><span>${g.icon} ${g.name}</span></div>
      <div class="sx-stat-row"><span>${tr('Turni completati', 'Shifts completed')}</span><span class="sx-stat-val">${Number(p?.completed) || 0}</span></div>
      <div class="sx-stat-row"><span>${tr('Obiettivi', 'Achievements')}</span><span class="sx-stat-val">${Object.keys(p?.unlocked || {}).length}</span></div>
    </div>`;
    }).join('')}
    ${unlinked.length ? `<div class="sx-section">${unlinked.map((p) => `<button class="sx-btn sx-btn-gen" data-sx="${p.link}">${p.icon} ${tr('Collega', 'Link')} ${p.name}</button>`).join('')}</div>` : ''}
    <div class="sx-section" style="display:flex;gap:8px">
      <button class="sx-btn sx-btn-gen" style="flex:1" data-sx="syncNow">${tr('Salva ora', 'Save now')}</button>
      <button class="sx-btn sx-btn-out" style="flex:1" data-sx="logout">${tr('Esci', 'Sign out')}</button>
    </div>`;
}

/** First sign-in: the only ways out are choosing a username or signing out. */
function renderUsernameForm(panel) {
  if (panel.querySelector('#sx-username')) return; // keep what the player is typing
  panel.innerHTML = `
    <form class="sx-login-box" novalidate>
      <label class="sx-login-title" for="sx-username">${tr('Scegli il tuo nome utente', 'Choose your username')}</label>
      <div class="sx-login-desc">${tr('È il nome che gli altri vedranno in tutti i giochi SeedXY. Sceglilo bene: non potrai più cambiarlo.', 'It is the name others will see in every SeedXY game. Choose well: you cannot change it later.')}</div>
      <input id="sx-username" class="sx-input" maxlength="16" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="sx-username-msg">
      <div id="sx-username-msg" class="sx-login-desc" role="alert">${tr('Da 3 a 16 caratteri: lettere, numeri o _.', '3 to 16 characters: letters, numbers or _.')}</div>
      <button class="sx-btn sx-btn-gen" type="submit">${tr('Conferma per sempre', 'Confirm for good')}</button>
      <button class="sx-btn sx-btn-out" type="button" data-sx="logout">${tr('Esci', 'Sign out')}</button>
    </form>`;
  const input = panel.querySelector('#sx-username');
  const submit = panel.querySelector('[type=submit]');
  panel.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    submit.disabled = true;
    const error = await claimUsername(input.value.trim());
    if (error) {
      panel.querySelector('#sx-username-msg').textContent = error;
      submit.disabled = false;
      input.focus();
      return;
    }
    togglePanel(false);
    showToast(tr('Ciao, ', 'Welcome, ') + username + '!');
  });
  input.focus();
}

function togglePanel(force) {
  panelOpen = typeof force === 'boolean' ? force : !panelOpen;
  if (!panelOpen) pendingLink = null;
  renderMainPanel();
}

let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('seedxy-toast');
  if (!t) return;
  t.textContent = msg;
  t.className = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'hidden'; }, 4000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', inject);
} else {
  inject();
}
