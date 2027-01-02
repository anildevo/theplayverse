/**
 * Playverse Admin PWA - Main Application Entry Point
 * Initializes all modules and handles global app state
 */

const App = (function() {
  'use strict';

  // App state
  let isInitialized = false;
  let updateInterval = null;

  // Initialize the application
  async function init() {
    if (isInitialized) return;

    try {
      // Initialize core modules (order matters)
      window.Auth.init();
      await window.DataStore.loadData();
      window.Views.init();

      // Setup periodic updates for active session durations
      startDurationUpdates();

      // Setup PWA install handling
      setupPWAInstall();

      // Setup visibility change handling
      setupVisibilityHandling();

      // Setup online/offline handling
      setupNetworkHandling();

      // Handle URL deep links
      handleDeepLinks();

      isInitialized = true;
      console.log('Playverse Admin PWA initialized');

      // Show welcome toast for new sessions
      const sessionData = localStorage.getItem('playverse_admin_session');
      if (sessionData) {
        try {
          const session = JSON.parse(sessionData);
          const now = Date.now();
          if (session.createdAt > now - 60000) { // Created within last minute
            const admin = window.Auth.getCurrentAdmin();
            if (admin) {
              setTimeout(() => showToast(`Welcome back, ${admin.name}!`, 'success'), 500);
            }
          }
        } catch (e) {
          // Ignore parse errors
        }
      }
    } catch (error) {
      console.error('Failed to initialize app:', error);
      showToast('Failed to initialize app. Please refresh.', 'error');
    }
  }

  // Start periodic duration updates for active sessions
  function startDurationUpdates() {
    // Update every second for live duration display
    updateInterval = setInterval(() => {
      if (document.visibilityState === 'visible' && window.Auth.isAuthenticated()) {
        window.Views.renderDashboard();
        window.Views.renderConsoles();
      }
    }, 1000);
  }

  function stopDurationUpdates() {
    if (updateInterval) {
      clearInterval(updateInterval);
      updateInterval = null;
    }
  }

  // PWA Install Handling
  function setupPWAInstall() {
    let deferredPrompt = null;

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      // Could show custom install button here
      console.log('PWA install prompt available');
    });

    window.addEventListener('appinstalled', () => {
      console.log('PWA installed successfully');
      deferredPrompt = null;
      showToast('App installed! You can now access it from your home screen.', 'success');
    });

    // Expose install function for manual trigger
    window.installPWA = async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          showToast('Installing...', 'info');
        }
        deferredPrompt = null;
      } else {
        showToast('Install not available. Use browser menu to add to home screen.', 'info');
      }
    };
  }

  // Visibility Change Handling
  function setupVisibilityHandling() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        // App became visible - refresh data
        if (window.Auth.isAuthenticated()) {
          await window.DataStore.loadData();
        }
      } else {
        // App hidden - could pause updates
      }
    });
  }

  // Network Status Handling
  function setupNetworkHandling() {
    window.addEventListener('online', () => {
      showToast('Back online', 'success');
      if (window.Auth.isAuthenticated()) {
        await window.DataStore.loadData();
      }
    });

    window.addEventListener('offline', () => {
      showToast('You\'re offline. Changes will sync when reconnected.', 'warning');
    });
  }

  // Handle Deep Links / URL Parameters
  function handleDeepLinks() {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');

    if (view && ['dashboard', 'entry', 'consoles', 'history'].includes(view)) {
      // Wait for auth check
      const checkAuth = setInterval(() => {
        if (window.Auth.isAuthenticated()) {
          clearInterval(checkAuth);
          window.Views.switchView(view);
        }
      }, 100);

      // Timeout after 5 seconds
      setTimeout(() => clearInterval(checkAuth), 5000);
    }
  }

  // Toast notification (global)
  function showToast(message, type = 'info') {
    if (window.Views && window.Views.showToast) {
      window.Views.showToast(message, type);
    }
  }

  // Global error handler
  function handleError(error, context = '') {
    console.error(`[App Error${context ? ' - ' + context : ''}]`, error);
    showToast('An unexpected error occurred', 'error');
  }

  // Setup global error handlers
  window.addEventListener('error', (e) => {
    handleError(e.error, 'window.error');
  });

  window.addEventListener('unhandledrejection', (e) => {
    handleError(e.reason, 'unhandledrejection');
  });

  // Public API
  return {
    init,
    showToast,
    handleError
  };
})();

// Auto-initialize when DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => App.init());
} else {
  App.init();
}

// Export for global usage
window.App = App;

// Handle page unload
window.addEventListener('beforeunload', () => {
  if (window.App) {
    // Cleanup if needed
  }
});