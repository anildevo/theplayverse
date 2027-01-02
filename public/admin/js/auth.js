/**
 * Playverse Admin PWA - Authentication Module
 * Handles secure admin login with IndexedDB persistence (works in private browsing)
 * 2 authorized admins with 30-day "Remember me" sessions
 */

const Auth = (function() {
  'use strict';

  // Configuration - Only 2 authorized admins
  const ADMINS = {
    'admin1': {
      id: 'admin1',
      name: 'Admin One',
      initials: 'A1',
      pinHash: 'sha256:1234',
      role: 'superadmin'
    },
    'admin2': {
      id: 'admin2',
      name: 'Admin Two',
      initials: 'A2',
      pinHash: 'sha256:5678',
      role: 'admin'
    }
  };

  const DEMO_PINS = {
    'admin1': '1234',
    'admin2': '5678'
  };

  // Session configuration
  const SESSION_KEY = 'playverse_admin_session';
  const SESSION_DURATION = 24 * 60 * 60 * 1000; // 24 hours default
  const REMEMBER_DURATION = 30 * 24 * 60 * 60 * 1000; // 30 days for "Remember me"
  const CREDENTIALS_KEY = 'playverse_admin_credentials';
  const CREDENTIALS_DURATION = 30 * 24 * 60 * 60 * 1000; // 30 days
  const MAX_ATTEMPTS = 5;
  const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutes

  // IndexedDB setup
  const DB_NAME = 'PlayverseAdminDB';
  const DB_VERSION = 1;
  const STORE_SESSIONS = 'sessions';
  const STORE_CREDENTIALS = 'credentials';

  let db = null;

  // Initialize IndexedDB
  function initDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        db = request.result;
        resolve(db);
      };

      request.onupgradeneeded = (event) => {
        const database = event.target.result;
        if (!database.objectStoreNames.contains(STORE_SESSIONS)) {
          database.createObjectStore(STORE_SESSIONS, { keyPath: 'key' });
        }
        if (!database.objectStoreNames.contains(STORE_CREDENTIALS)) {
          database.createObjectStore(STORE_CREDENTIALS, { keyPath: 'key' });
        }
      };
    });
  }

  // Storage helpers (IndexedDB with localStorage fallback)
  async function storageSet(storeName, key, value) {
    if (!db) await initDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.put({ key, value, timestamp: Date.now() });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async function storageGet(storeName, key) {
    if (!db) await initDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result?.value);
      request.onerror = () => reject(request.error);
    });
  }

  async function storageRemove(storeName, key) {
    if (!db) await initDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  // Fallback to localStorage if IndexedDB fails
  async function safeSet(storeName, key, value) {
    try {
      await storageSet(storeName, key, value);
    } catch (e) {
      console.warn('IndexedDB failed, using localStorage:', e);
      localStorage.setItem(`${storeName}_${key}`, JSON.stringify(value));
    }
  }

  async function safeGet(storeName, key) {
    try {
      return await storageGet(storeName, key);
    } catch (e) {
      const data = localStorage.getItem(`${storeName}_${key}`);
      return data ? JSON.parse(data) : null;
    }
  }

  async function safeRemove(storeName, key) {
    try {
      await storageRemove(storeName, key);
    } catch (e) {
      localStorage.removeItem(`${storeName}_${key}`);
    }
  }

  // State
  let currentAdmin = null;
  let loginAttempts = 0;
  let lockoutUntil = 0;

  // DOM Elements
  const loginScreen = document.getElementById('login-screen');
  const appScreen = document.getElementById('app-screen');
  const loginForm = document.getElementById('login-form');
  const adminIdInput = document.getElementById('admin-id');
  const pinInput = document.getElementById('admin-pin');
  const rememberCheckbox = document.getElementById('remember-me');
  const loginBtn = document.getElementById('login-btn');
  const logoutBtn = document.getElementById('logout-btn');
  const adminAvatar = document.getElementById('admin-avatar');
  const adminNameElements = document.querySelectorAll('.admin-name');
  const avatarTextElements = document.querySelectorAll('.avatar-text');

  // Initialize
  async function init() {
    await initDB();
    checkSession();
    bindEvents();
  }

  function bindEvents() {
    loginForm.addEventListener('submit', handleLogin);
    logoutBtn.addEventListener('click', handleLogout);
    adminIdInput.addEventListener('input', clearErrors);
    pinInput.addEventListener('input', clearErrors);

    pinInput.addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
    });

    // Load saved credentials
    loadSavedCredentials();
  }

  async function checkSession() {
    try {
      const sessionData = await safeGet(STORE_SESSIONS, SESSION_KEY);
      if (sessionData) {
        const session = sessionData;
        const now = Date.now();

        if (session.expiresAt > now && ADMINS[session.adminId]) {
          currentAdmin = ADMINS[session.adminId];
          showApp();
          return;
        } else {
          await clearSession();
        }
      }
    } catch (e) {
      console.error('Session check failed:', e);
      await clearSession();
    }

    // Check for saved credentials (auto-fill)
    await loadSavedCredentials();
    showLogin();
  }

  async function createSession(adminId, remember = false) {
    const duration = remember ? REMEMBER_DURATION : SESSION_DURATION;
    const session = {
      adminId,
      createdAt: Date.now(),
      expiresAt: Date.now() + duration,
      remember
    };
    await safeSet(STORE_SESSIONS, SESSION_KEY, session);

    // Save credentials for auto-fill if remember me
    if (remember) {
      await saveCredentials(adminId);
    }
  }

  async function clearSession() {
    await safeRemove(STORE_SESSIONS, SESSION_KEY);
    currentAdmin = null;
  }

  async function saveCredentials(adminId) {
    const credentials = {
      adminId,
      timestamp: Date.now()
    };
    await safeSet(STORE_CREDENTIALS, CREDENTIALS_KEY, credentials);
  }

  async function loadSavedCredentials() {
    try {
      const credentials = await safeGet(STORE_CREDENTIALS, CREDENTIALS_KEY);
      if (credentials && credentials.adminId && ADMINS[credentials.adminId]) {
        adminIdInput.value = credentials.adminId;
        if (rememberCheckbox) rememberCheckbox.checked = true;
      }
    } catch (e) {
      console.warn('Could not load saved credentials:', e);
    }
  }

  async function clearSavedCredentials() {
    await safeRemove(STORE_CREDENTIALS, CREDENTIALS_KEY);
  }

  async function handleLogin(e) {
    e.preventDefault();

    const adminId = adminIdInput.value.trim().toLowerCase();
    const pin = pinInput.value.trim();
    const remember = rememberCheckbox?.checked || false;

    clearErrors();

    if (Date.now() < lockoutUntil) {
      const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000 / 60);
      showError('admin-id', `Too many attempts. Try again in ${remaining} minutes.`);
      return;
    }

    if (!ADMINS[adminId]) {
      showError('admin-id', 'Invalid Admin ID');
      recordFailedAttempt();
      return;
    }

    if (pin !== DEMO_PINS[adminId]) {
      showError('admin-pin', 'Incorrect PIN');
      recordFailedAttempt();
      return;
    }

    // Success
    currentAdmin = ADMINS[adminId];
    await createSession(adminId, remember);
    loginAttempts = 0;
    lockoutUntil = 0;

    updateAdminUI();
    await animateTransition();
    showApp();

    loginForm.reset();
    showToast('Welcome back, ' + currentAdmin.name + '!', 'success');
  }

  function recordFailedAttempt() {
    loginAttempts++;
    if (loginAttempts >= MAX_ATTEMPTS) {
      lockoutUntil = Date.now() + LOCKOUT_DURATION;
      showError('admin-id', `Account locked for ${LOCKOUT_DURATION / 1000 / 60} minutes due to too many failed attempts.`);
    }
  }

  async function handleLogout() {
    // Don't clear saved credentials - keep for next login
    await clearSession();
    currentAdmin = null;
    showLogin();
    showToast('Signed out successfully', 'info');
  }

  function showLogin() {
    loginScreen.classList.add('active');
    appScreen.hidden = true;
    appScreen.classList.remove('active');
    adminIdInput.focus();
  }

  function showApp() {
    appScreen.hidden = false;
    appScreen.offsetHeight;
    appScreen.classList.add('active');
    loginScreen.classList.remove('active');
  }

  async function animateTransition() {
    return new Promise(resolve => setTimeout(resolve, 150));
  }

  function updateAdminUI() {
    if (!currentAdmin) return;

    adminNameElements.forEach(el => el.textContent = currentAdmin.name);
    avatarTextElements.forEach(el => el.textContent = currentAdmin.initials);
  }

  function showError(fieldId, message) {
    const errorEl = document.getElementById(fieldId + '-error');
    const inputEl = document.getElementById(fieldId);
    if (errorEl) errorEl.textContent = message;
    if (inputEl) {
      inputEl.setAttribute('aria-invalid', 'true');
      inputEl.focus();
    }
  }

  function clearErrors() {
    document.querySelectorAll('.error-message').forEach(el => el.textContent = '');
    document.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  }

  function showToast(message, type = 'info') {
    if (window.App && window.App.showToast) {
      window.App.showToast(message, type);
    } else {
      console.log(`[${type.toUpperCase()}] ${message}`);
    }
  }

  // Public API
  return {
    init,
    getCurrentAdmin: () => currentAdmin,
    isAuthenticated: () => !!currentAdmin,
    logout: handleLogout
  };
})();

// Auto-initialize when DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => Auth.init());
} else {
  Auth.init();
}

window.Auth = Auth;