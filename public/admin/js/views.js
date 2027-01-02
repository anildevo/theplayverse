/**
 * Playverse Admin PWA - Views Module
 * Handles all UI rendering and view management
 */

const Views = (function() {
  'use strict';

  // DOM Elements Cache
  let elements = {};

  // Current state
  let currentView = 'dashboard';
  let selectedConsole = null;
  let customerToStop = null;

  // Initialize DOM references
  function cacheElements() {
    elements = {
      // Navigation
      menuToggle: document.getElementById('menu-toggle'),
      sidebar: document.getElementById('sidebar'),
      sidebarOverlay: document.getElementById('sidebar-overlay'),
      navItems: document.querySelectorAll('.nav-item[data-view]'),
      logoutBtn: document.getElementById('logout-btn'),
      refreshBtn: document.getElementById('refresh-btn'),

      // Views
      views: document.querySelectorAll('.view'),
      mainContent: document.getElementById('main-content'),

      // Dashboard
      statsGrid: document.getElementById('stats-grid'),
      statAvailable: document.getElementById('stat-available'),
      statOccupied: document.getElementById('stat-occupied'),
      statActive: document.getElementById('stat-active'),
      statTotal: document.getElementById('stat-total'),
      activeCount: document.getElementById('active-count'),
      activeSessionsList: document.getElementById('active-sessions-list'),
      noActiveSessions: document.getElementById('no-active-sessions'),
      recentSessionsList: document.getElementById('recent-sessions-list'),
      noRecentSessions: document.getElementById('no-recent-sessions'),
      quickEntryBtn: document.getElementById('quick-entry-btn'),

      // Customer Entry
      entryForm: document.getElementById('entry-form'),
      customerName: document.getElementById('customer-name'),
      customerPhone: document.getElementById('customer-phone'),
      consolePicker: document.getElementById('console-picker'),
      consoleHint: document.getElementById('console-hint'),
      submitEntry: document.getElementById('submit-entry'),

      // Console Manager
      consoleManagerGrid: document.getElementById('console-manager-grid'),
      activeSessionCards: document.getElementById('active-session-cards'),
      noActiveDetail: document.getElementById('no-active-detail'),

      // History
      historyFilter: document.getElementById('history-filter'),
      historyList: document.getElementById('history-list'),

      // FAB
      fabEntry: document.getElementById('fab-entry'),

      // Modal
      confirmModal: document.getElementById('confirm-modal'),
      modalTitle: document.getElementById('modal-title'),
      modalMessage: document.getElementById('modal-message'),
      modalCancel: document.getElementById('modal-cancel'),
      modalConfirm: document.getElementById('modal-confirm'),

      // Toast
      toastContainer: document.getElementById('toast-container')
    };
  }

  // Initialize views
  function init() {
    cacheElements();
    bindEvents();
    renderAll();
  }

  function bindEvents() {
    // Navigation
    elements.menuToggle.addEventListener('click', toggleSidebar);
    elements.sidebarOverlay.addEventListener('click', closeSidebar);
    elements.navItems.forEach(item => {
      item.addEventListener('click', () => switchView(item.dataset.view));
    });
    elements.logoutBtn.addEventListener('click', () => window.Auth.logout());
    elements.refreshBtn.addEventListener('click', refreshData);

    // View-specific
    elements.quickEntryBtn.addEventListener('click', () => switchView('entry'));
    elements.fabEntry.addEventListener('click', () => switchView('entry'));

    // Entry form
    elements.entryForm.addEventListener('submit', handleEntrySubmit);
    elements.customerName.addEventListener('input', validateEntryForm);
    elements.customerPhone.addEventListener('input', validateEntryForm);

    // History filter
    elements.historyFilter.addEventListener('change', renderHistory);

    // Modal
    elements.modalCancel.addEventListener('click', closeModal);
    elements.confirmModal.addEventListener('click', (e) => {
      if (e.target === elements.confirmModal) closeModal();
    });
    elements.modalConfirm.addEventListener('click', confirmAction);

    // Keyboard shortcuts
    document.addEventListener('keydown', handleKeydown);

    // Listen for data changes
    window.DataStore.subscribe(renderAll);
  }

  function handleKeydown(e) {
    // Escape to close sidebar/modal
    if (e.key === 'Escape') {
      if (elements.confirmModal.open) {
        closeModal();
      } else if (elements.sidebar.classList.contains('open')) {
        closeSidebar();
      }
    }

    // Ctrl/Cmd + K for quick entry
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      switchView('entry');
      setTimeout(() => elements.customerName.focus(), 100);
    }
  }

  // ========================================
  // NAVIGATION
  // ========================================

  function toggleSidebar() {
    const isOpen = elements.sidebar.classList.toggle('open');
    elements.sidebarOverlay.classList.toggle('visible', isOpen);
    elements.menuToggle.setAttribute('aria-expanded', isOpen);
    document.body.style.overflow = isOpen ? 'hidden' : '';
  }

  function closeSidebar() {
    elements.sidebar.classList.remove('open');
    elements.sidebarOverlay.classList.remove('visible');
    elements.menuToggle.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }

  function switchView(viewName) {
    if (viewName === currentView) {
      closeSidebar();
      return;
    }

    // Update nav items
    elements.navItems.forEach(item => {
      const isActive = item.dataset.view === viewName;
      item.classList.toggle('active', isActive);
      item.setAttribute('aria-current', isActive ? 'page' : 'false');
    });

    // Update views
    elements.views.forEach(view => {
      view.classList.toggle('active', view.id === `view-${viewName}`);
    });

    currentView = viewName;
    closeSidebar();

    // Scroll to top
    elements.mainContent.scrollTop = 0;

    // Focus management
    if (viewName === 'entry') {
      setTimeout(() => elements.customerName.focus(), 100);
    }
  }

  // ========================================
  // RENDER FUNCTIONS
  // ========================================

  function renderAll() {
    renderDashboard();
    renderEntry();
    renderConsoles();
    renderHistory();
  }

  function refreshData() {
    window.DataStore.loadData();
    showToast('Data refreshed', 'info');
  }

  // Dashboard
  function renderDashboard() {
    const stats = window.DataStore.getStats();
    const activeCustomers = window.DataStore.getActiveCustomers();
    const completedSessions = window.DataStore.getCompletedSessions();

    // Stat cards
    elements.statAvailable.textContent = stats.availableConsoles;
    elements.statOccupied.textContent = stats.occupiedConsoles;
    elements.statActive.textContent = stats.activeSessions;
    elements.statTotal.textContent = stats.totalSessions;
    elements.activeCount.textContent = stats.activeSessions;

    // Active sessions list (max 5)
    renderSessionList(activeCustomers.slice(0, 5), elements.activeSessionsList, elements.noActiveSessions, true);

    // Recent completed (max 5)
    renderSessionList(completedSessions.slice(0, 5), elements.recentSessionsList, elements.noRecentSessions, false);
  }

  function renderSessionList(sessions, container, emptyState, isActive) {
    if (sessions.length === 0) {
      container.innerHTML = '';
      emptyState.style.display = 'flex';
      return;
    }

    emptyState.style.display = 'none';
    container.innerHTML = sessions.map(session => createSessionItemHTML(session, isActive)).join('');

    // Bind stop buttons
    container.querySelectorAll('.session-stop-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const customerId = btn.dataset.customerId;
        confirmStopSession(customerId);
      });
    });
  }

  function createSessionItemHTML(session, isActive) {
    const consoleNum = session.consoleNumber || '?';
    const duration = isActive
      ? window.DataStore.formatDuration(window.DataStore.getDuration(session))
      : window.DataStore.formatDuration(window.DataStore.getDuration(session));

    return `
      <article class="session-item" role="listitem">
        <div class="session-console">${consoleNum}</div>
        <div class="session-info">
          <div class="session-name">${escapeHtml(session.name)}</div>
          <div class="session-meta">
            <span class="session-meta-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              ${window.DataStore.formatTimeShort(session.entryTime)}
            </span>
            ${session.phoneNumber ? `
              <span class="session-meta-item">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                ${escapeHtml(session.phoneNumber)}
              </span>
            ` : ''}
          </div>
        </div>
        <span class="session-duration">${duration}</span>
        ${isActive ? `
          <button class="session-stop-btn" data-customer-id="${session.id}" aria-label="Stop session for ${escapeHtml(session.name)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
          </button>
        ` : ''}
      </article>
    `;
  }

  // Customer Entry View
  function renderEntry() {
    renderConsoleGrid();
    validateEntryForm();
  }

  function renderConsoleGrid() {
    const consoles = window.DataStore.getConsoles();
    elements.consolePicker.innerHTML = consoles.map(console => `
      <button type="button"
        class="console-pick ${console.isOccupied ? 'occupied' : ''}"
        data-console="${console.number}"
        role="radio"
        aria-checked="false"
        ${console.isOccupied ? 'disabled aria-disabled="true"' : ''}
        aria-label="Console ${console.number} ${console.isOccupied ? '(Occupied)' : '(Available)'}"
      >
        <span class="console-pick-number">${console.number}</span>
        ${console.isOccupied ? '<span class="console-pick-badge">Busy</span>' : ''}
      </button>
    `).join('');

    // Bind console buttons
    elements.consolePicker.querySelectorAll('.console-pick:not(.occupied)').forEach(btn => {
      btn.addEventListener('click', () => selectConsole(parseInt(btn.dataset.console, 10)));
    });
  }

  function selectConsole(consoleNumber) {
    selectedConsole = consoleNumber;
    elements.consolePicker.querySelectorAll('.console-pick').forEach(btn => {
      const isSelected = parseInt(btn.dataset.console, 10) === consoleNumber;
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-checked', isSelected);
    });
    elements.consoleHint.textContent = `Console ${consoleNumber} selected`;
    elements.consoleHint.className = 'form-hint';
    validateEntryForm();
  }

  function validateEntryForm() {
    const name = elements.customerName.value.trim();
    const phone = elements.customerPhone.value.trim();
    const canSubmit = name && phone && selectedConsole;
    elements.submitEntry.disabled = !canSubmit;
  }

  function handleEntrySubmit(e) {
    e.preventDefault();
    if (elements.submitEntry.disabled) return;

    const name = elements.customerName.value.trim();
    const phone = elements.customerPhone.value.trim();

    try {
      const customer = window.DataStore.addCustomer(name, phone, selectedConsole);
      showToast(`Customer "${customer.name}" registered on Console ${selectedConsole}`, 'success');

      // Reset form
      elements.entryForm.reset();
      selectedConsole = null;
      renderConsoleGrid();
      validateEntryForm();

      // Switch to console manager view
      switchView('consoles');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // Console Manager View
  function renderConsoles() {
    renderConsoleManagerGrid();
    renderActiveSessionCards();
  }

  function renderConsoleManagerGrid() {
    const consoles = window.DataStore.getConsoles();
    elements.consoleManagerGrid.innerHTML = consoles.map(console => {
      const customer = window.DataStore.getConsoleCustomer(console.number);
      return createConsoleCardHTML(console, customer);
    }).join('');

    // Bind stop buttons
    elements.consoleManagerGrid.querySelectorAll('.console-stop-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const consoleNum = parseInt(btn.dataset.console, 10);
        const customer = window.DataStore.getConsoleCustomer(consoleNum);
        if (customer) confirmStopSession(customer.id);
      });
    });
  }

  function createConsoleCardHTML(console, customer) {
    const isOccupied = console.isOccupied;
    return `
      <article class="console-card ${isOccupied ? 'occupied' : ''}" role="listitem">
        <div class="console-card-header">
          <div class="console-number-large">${console.number}</div>
          <span class="console-status ${isOccupied ? 'occupied' : 'available'}">
            ${isOccupied ? 'Occupied' : 'Available'}
          </span>
        </div>
        ${customer ? `
          <div class="console-customer">
            <span class="console-customer-name">${escapeHtml(customer.name)}</span>
            <span class="console-customer-duration">${window.DataStore.formatDuration(window.DataStore.getDuration(customer))}</span>
            <button class="btn btn-danger console-stop-btn" data-console="${console.number}" style="padding: 8px 16px; font-size: 0.75rem;">
              Stop Session
            </button>
          </div>
        ` : ''}
      </article>
    `;
  }

  function renderActiveSessionCards() {
    const activeCustomers = window.DataStore.getActiveCustomers();

    if (activeCustomers.length === 0) {
      elements.activeSessionCards.innerHTML = '';
      elements.noActiveDetail.style.display = 'flex';
      return;
    }

    elements.noActiveDetail.style.display = 'none';
    elements.activeSessionCards.innerHTML = activeCustomers.map(customer => createSessionCardHTML(customer)).join('');

    // Bind stop buttons
    elements.activeSessionCards.querySelectorAll('.session-card-stop').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const customerId = btn.dataset.customerId;
        confirmStopSession(customerId);
      });
    });
  }

  function createSessionCardHTML(customer) {
    const consoleNum = customer.consoleNumber || '?';
    return `
      <article class="session-card" role="listitem">
        <div class="session-card-console">${consoleNum}</div>
        <div class="session-card-info">
          <div class="session-card-name">${escapeHtml(customer.name)}</div>
          <div class="session-card-phone">${escapeHtml(customer.phoneNumber)}</div>
          <div class="session-card-meta">
            <span class="session-card-meta-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              ${window.DataStore.formatTime(customer.entryTime)}
            </span>
            <span class="session-card-meta-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4M12 18v4"/></svg>
              <span class="session-card-duration">${window.DataStore.formatDuration(window.DataStore.getDuration(customer))}</span>
            </span>
          </div>
        </div>
        <button class="session-card-stop" data-customer-id="${customer.id}" aria-label="Stop session for ${escapeHtml(customer.name)}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
        </button>
      </article>
    `;
  }

  // History View
  function renderHistory() {
    const filter = elements.historyFilter.value;
    let sessions;

    switch (filter) {
      case 'today':
        sessions = window.DataStore.getTodayCustomers();
        break;
      case 'week':
        sessions = window.DataStore.getWeekCustomers();
        break;
      case 'month':
        sessions = window.DataStore.getMonthCustomers();
        break;
      default:
        sessions = window.DataStore.getCompletedSessions();
    }

    if (sessions.length === 0) {
      elements.historyList.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <p>No sessions found</p>
          <span>${filter === 'all' ? 'Completed sessions will appear here' : `No sessions for ${filter}`}</span>
        </div>
      `;
      return;
    }

    elements.historyList.innerHTML = sessions.map(session => createHistoryItemHTML(session)).join('');
  }

  function createHistoryItemHTML(session) {
    return `
      <article class="history-item" role="listitem">
        <div class="history-console">${session.consoleNumber || '?'}</div>
        <div class="history-info">
          <div class="history-name">${escapeHtml(session.name)}</div>
          <div class="history-phone">${escapeHtml(session.phoneNumber)}</div>
        </div>
        <div class="history-meta">
          <span class="history-duration">${window.DataStore.formatDuration(window.DataStore.getDuration(session))}</span>
          <span class="history-time">${window.DataStore.formatTime(session.exitTime)}</span>
        </div>
      </article>
    `;
  }

  // Modal
  function confirmStopSession(customerId) {
    const customer = window.DataStore.getCustomer(customerId);
    if (!customer) return;

    customerToStop = customerId;
    elements.modalTitle.textContent = 'Stop Session';
    elements.modalMessage.textContent = `Stop session for ${customer.name} on Console ${customer.consoleNumber || '?'}?\nCurrent duration: ${window.DataStore.formatDuration(window.DataStore.getDuration(customer))}`;
    elements.confirmModal.showModal();
  }

  function closeModal() {
    elements.confirmModal.close();
    customerToStop = null;
  }

  function confirmAction() {
    if (customerToStop) {
      try {
        const customer = window.DataStore.stopSession(customerToStop);
        showToast(`Session stopped for ${customer.name}. Duration: ${window.DataStore.formatDuration(window.DataStore.getDuration(customer))}`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
      customerToStop = null;
    }
    closeModal();
  }

  // Toast Notifications
  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'polite');

    const icons = {
      success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
      error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
      warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
    };

    toast.innerHTML = `
      <span class="toast-icon">${icons[type] || icons.info}</span>
      <span class="toast-message">${escapeHtml(message)}</span>
      <button class="toast-close" aria-label="Dismiss">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    `;

    toast.querySelector('.toast-close').addEventListener('click', () => toast.remove());
    elements.toastContainer.appendChild(toast);

    // Auto-dismiss
    setTimeout(() => {
      if (toast.parentNode) {
        toast.style.animation = 'slideUp 0.2s ease reverse';
        setTimeout(() => toast.remove(), 200);
      }
    }, 4000);
  }

  // Utility
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // Public API
  return {
    init,
    showToast,
    switchView,
    renderAll
  };
})();

// Auto-initialize
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => Views.init());
} else {
  Views.init();
}

window.Views = Views;