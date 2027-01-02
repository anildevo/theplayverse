/**
 * Playverse Admin PWA - Authentication Module
 * Handles secure admin login for 2 authorized admins
 */

const Auth = (function() {
  'use strict';

  // Configuration - Only 2 authorized admins
  // In production, these should be stored securely (env vars, secure backend)
  // For demo: Admin IDs and PINs (SHA-256 hashed in production)
  const ADMINS = {
    'admin1': {
      id: 'admin1',
      name: 'Admin One',
      initials: 'A1',
      pinHash: 'sha256:1234', // In production: use proper hash
      role: 'superadmin'
    },
    'admin2': {
      id: 'admin2',
      name: 'Admin Two',
      initials: 'A2',
      pinHash: 'sha256:5678', // In production: use proper hash
      role: 'admin'
    }
  };

  // Demo PINs (in production: never store plaintext)
  const DEMO_PINS = {
    'admin1': '1234',
    'admin2': '5678'
  };

  // Session configuration
  const SESSION_KEY = 'playverse_admin_session';
  const SESSION_DURATION = 24 * 60 * 60 * 1000; // 24 hours
  const MAX_ATTEMPTS = 5;
  const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutes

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
  const loginBtn = document.getElementById('login-btn');
  const logoutBtn = document.getElementById('logout-btn');
  const adminAvatar = document.getElementById('admin-avatar');
  const adminNameElements = document.querySelectorAll('.admin-name');
  const avatarTextElements = document.querySelectorAll('.avatar-text');

  // Initialize
  function init() {
    checkSession();
    bindEvents();
  }

  function bindEvents() {
    loginForm.addEventListener('submit', handleLogin);
    logoutBtn.addEventListener('click', handleLogout);
    adminIdInput.addEventListener('input', clearErrors);
    pinInput.addEventListener('input', clearErrors);

    // Prevent pin input non-numeric
    pinInput.addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
    });
  }

  function checkSession() {
    try {
      const sessionData = localStorage.getItem(SESSION_KEY);
      if (sessionData) {
        const session = JSON.parse(sessionData);
        const now = Date.now();

        if (session.expiresAt > now && ADMINS[session.adminId]) {
          currentAdmin = ADMINS[session.adminId];
          showApp();
          return;
        } else {
          // Session expired or invalid
          clearSession();
        }
      }
    } catch (e) {
      console.error('Session check failed:', e);
      clearSession();
    }

    showLogin();
  }

  function createSession(adminId) {
    const session = {
      adminId,
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_DURATION
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    currentAdmin = null;
  }

  async function handleLogin(e) {
    e.preventDefault();

    const adminId = adminIdInput.value.trim().toLowerCase();
    const pin = pinInput.value.trim();

    // Clear previous errors
    clearErrors();

    // Check lockout
    if (Date.now() < lockoutUntil) {
      const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000 / 60);
      showError('admin-id', `Too many attempts. Try again in ${remaining} minutes.`);
      return;
    }

    // Validate admin exists
    if (!ADMINS[adminId]) {
      showError('admin-id', 'Invalid Admin ID');
      recordFailedAttempt();
      return;
    }

    // Validate PIN (in production: use constant-time comparison with hashed PIN)
    if (pin !== DEMO_PINS[adminId]) {
      showError('admin-pin', 'Incorrect PIN');
      recordFailedAttempt();
      return;
    }

    // Success
    currentAdmin = ADMINS[adminId];
    createSession(adminId);
    loginAttempts = 0;
    lockoutUntil = 0;

    // Update UI
    updateAdminUI();

    // Animate transition
    await animateTransition();
    showApp();

    // Clear form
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

  function handleLogout() {
    clearSession();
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
    // Force reflow
    appScreen.offsetHeight;
    appScreen.classList.add('active');
    loginScreen.classList.remove('active');
  }

  async function animateTransition() {
    // Simple cross-fade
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
    // This will be overridden by app.js toast system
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

// Export for module usage
window.Auth = Auth;