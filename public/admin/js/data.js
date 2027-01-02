/**
 * Playverse Admin PWA - Data Management Module
 * Connects to existing SQLite backend via API
 * Uses same data format as SwiftUI app for compatibility
 */

const DataStore = (function() {
  'use strict';

  // API base URL
  const API_BASE = '/api';

  // State
  let games = [];
  let bookings = {};
  let consoles = [];
  let listeners = new Set();
  let isLoading = false;
  let activeCustomers = []; // Walk-in customers (not from SQLite bookings)

  // Default configuration - 10 consoles
  const DEFAULT_CONSOLES_COUNT = 10;
  const CONSOLE_NUMBERS = Array.from({ length: DEFAULT_CONSOLES_COUNT }, (_, i) => i + 1);

  // Generate UUID v4
  function generateId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  // Initialize consoles from games data
  function initializeConsoles() {
    consoles = CONSOLE_NUMBERS.map(number => ({
      id: generateId(),
      number,
      isOccupied: false,
      currentCustomerId: null,
      gameId: null
    }));
    notifyListeners();
  }

  // Sync consoles to ensure all numbers exist
  function syncConsoles() {
    const existingNumbers = new Set(consoles.map(c => c.number));

    CONSOLE_NUMBERS.forEach(number => {
      if (!existingNumbers.has(number)) {
        consoles.push({
          id: generateId(),
          number,
          isOccupied: false,
          currentCustomerId: null,
          gameId: null
        });
      }
    });

    // Sort by number
    consoles.sort((a, b) => a.number - b.number);
    notifyListeners();
  }

  // Notify all listeners
  function notifyListeners() {
    listeners.forEach(callback => {
      try {
        callback(getState());
      } catch (e) {
        console.error('Listener error:', e);
      }
    });
  }

  // Get current state snapshot
  function getState() {
    return {
      customers: getActiveCustomers(),
      consoles: [...consoles],
      stats: getStats(),
      bookings: getAllBookings()
    };
  }

  // Subscribe to changes
  function subscribe(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
  }

  // ========================================
  // API HELPERS
  // ========================================
  async function apiGet(path) {
    const response = await fetch(`${API_BASE}${path}`);
    if (!response.ok) throw new Error(`API error: ${response.status}`);
    return response.json();
  }

  async function apiPost(path, data) {
    const response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) throw new Error(`API error: ${response.status}`);
    return response.json();
  }

  async function apiPut(path, data) {
    const response = await fetch(`${API_BASE}${path}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!response.ok) throw new Error(`API error: ${response.status}`);
    return response.json();
  }

  // ========================================
  // DATA LOADING
  // ========================================
  async function loadAllData() {
    if (isLoading) return;
    isLoading = true;

    try {
      // Load games from backend
      games = await apiGet('/games');

      // Load bookings for today
      const today = new Date().toISOString().split('T')[0];
      await loadBookingsForDate(today);

      // Load walk-in sessions from backend
      await loadWalkinSessions(today);

      // Initialize consoles based on games
      initializeConsolesFromGames();

      notifyListeners();
      return true;
    } catch (e) {
      console.error('Failed to load data:', e);
      // Fallback to empty state
      initializeConsoles();
      return false;
    } finally {
      isLoading = false;
    }
  }

  async function loadWalkinSessions(date) {
    try {
      const sessions = await apiGet(`/admin/walkins/${date}`);
      if (sessions && sessions.length > 0) {
        // Convert backend sessions to activeCustomers format
        sessions.forEach(session => {
          if (session.is_active) {
            const customer = {
              id: session.session_id,
              name: session.customer_name,
              phoneNumber: session.customer_phone,
              entryTime: new Date(session.entry_time),
              exitTime: session.exit_time ? new Date(session.exit_time) : null,
              consoleNumber: session.console_number,
              gameId: session.game_id,
              sessionId: session.session_id,
              isWalkIn: true
            };
            if (!activeCustomers) activeCustomers = [];
            activeCustomers.push(customer);

            // Mark console as occupied
            const console = consoles.find(c => c.number === session.console_number);
            if (console) {
              console.isOccupied = true;
              console.currentCustomerId = session.session_id;
              console.customerName = session.customer_name;
              console.customerPhone = session.customer_phone;
              console.entryTime = new Date(session.entry_time);
            }
          }
        });
      }
    } catch (e) {
      console.warn('Failed to load walk-in sessions:', e);
    }
  }

  // Initialize consoles mapping from games
  function initializeConsolesFromGames() {
    consoles = [];
    let consoleNum = 1;

    games.forEach(game => {
      for (let i = 0; i < game.slots; i++) {
        if (consoleNum > DEFAULT_CONSOLES_COUNT) break;
        consoles.push({
          id: generateId(),
          number: consoleNum,
          isOccupied: false,
          currentCustomerId: null,
          gameId: game.id,
          gameName: game.name,
          gameCategory: game.category
        });
        consoleNum++;
      }
    });

    // Fill remaining with empty consoles
    while (consoleNum <= DEFAULT_CONSOLES_COUNT) {
      consoles.push({
        id: generateId(),
        number: consoleNum,
        isOccupied: false,
        currentCustomerId: null,
        gameId: null,
        gameName: `Console ${consoleNum}`,
        gameCategory: 'Available'
      });
      consoleNum++;
    }

    // Apply booking status to consoles
    applyBookingStatusToConsoles();
    syncConsoles();
  }

  // Load bookings for a specific date
  async function loadBookingsForDate(date) {
    bookings = {};
    for (const game of games) {
      try {
        const gameBookings = await apiGet(`/bookings/${game.id}/${date}`);
        if (gameBookings && Object.keys(gameBookings).length > 0) {
          bookings[game.id] = gameBookings;
        }
      } catch (e) {
        console.warn(`Failed to load bookings for ${game.id}:`, e);
      }
    }
    applyBookingStatusToConsoles();
    notifyListeners();
  }

  // Apply booking status to console objects
  function applyBookingStatusToConsoles() {
    // Reset all consoles
    consoles.forEach(c => {
      c.isOccupied = false;
      c.currentCustomerId = null;
      c.customerName = null;
      c.customerPhone = null;
      c.entryTime = null;
    });

    // Mark occupied consoles based on bookings
    Object.entries(bookings).forEach(([gameId, gameBookings]) => {
      Object.entries(gameBookings).forEach(([slotId, booking]) => {
        // Find console for this game
        const console = consoles.find(c => c.gameId === gameId && !c.isOccupied);
        if (console && booking.booked) {
          console.isOccupied = true;
          console.currentCustomerId = booking.bookingId;
          console.customerName = booking.customerName;
          console.customerPhone = booking.customerPhone;
          console.bookingId = booking.bookingId;
          console.slotId = slotId;
          console.entryTime = new Date(booking.bookedAt);
        }
      });
    });
  }

  // ========================================
  // CUSTOMER OPERATIONS (for walk-in customers)
  // ========================================
  async function addCustomer(name, phoneNumber, consoleNumber) {
    // Validate console available
    const console = consoles.find(c => c.number === consoleNumber);
    if (!console || console.isOccupied) {
      throw new Error('Console not available');
    }

    const now = new Date();
    const customer = {
      id: generateId(),
      name: name.trim(),
      phoneNumber: phoneNumber.trim(),
      entryTime: now,
      exitTime: null,
      consoleNumber: consoleNumber,
      gameId: console.gameId,
      gameName: console.gameName,
      isWalkIn: true
    };

    // Save to backend (SQLite)
    try {
      const response = await apiPost('/admin/walkins', {
        password: await getAdminPassword(),
        customerName: customer.name,
        customerPhone: customer.phoneNumber,
        consoleNumber: consoleNumber,
        gameId: console.gameId
      });
      customer.sessionId = response.session.sessionId;
    } catch (e) {
      console.warn('Failed to save walk-in to backend:', e);
      // Continue locally even if backend fails
    }

    // Add to active customers (in-memory for walk-ins)
    if (!activeCustomers) activeCustomers = [];
    activeCustomers.push(customer);

    // Mark console as occupied
    console.isOccupied = true;
    console.currentCustomerId = customer.id;
    console.customerName = customer.name;
    console.customerPhone = customer.phoneNumber;
    console.entryTime = now;

    notifyListeners();
    return customer;
  }

  function getAdminPassword() {
    // Get admin password from localStorage session (simpler than IndexedDB cross-module)
    try {
      const sessionData = localStorage.getItem('playverse_admin_session');
      if (sessionData) {
        const session = JSON.parse(sessionData);
        if (session && session.adminId && DEMO_PINS[session.adminId]) {
          return DEMO_PINS[session.adminId];
        }
      }
    } catch (e) {
      console.warn('Could not get admin password from session:', e);
    }
    return 'playverse2024'; // fallback
  }

  async function stopSession(customerId) {
    const customer = activeCustomers?.find(c => c.id === customerId);
    if (!customer) throw new Error('Customer not found');
    if (customer.exitTime) throw new Error('Session already stopped');

    const now = new Date();
    customer.exitTime = now;

    // End session on backend if walk-in with sessionId
    if (customer.sessionId) {
      try {
        await apiPost('/admin/walkins/end', {
          password: await getAdminPassword(),
          sessionId: customer.sessionId
        });
      } catch (e) {
        console.warn('Failed to end walk-in on backend:', e);
      }
    }

    // Free up the console
    if (customer.consoleNumber) {
      const console = consoles.find(c => c.number === customer.consoleNumber);
      if (console) {
        console.isOccupied = false;
        console.currentCustomerId = null;
        console.customerName = null;
        console.customerPhone = null;
        console.entryTime = null;
      }
    }

    notifyListeners();
    return customer;
  }

  function getCustomer(customerId) {
    return activeCustomers?.find(c => c.id === customerId) || null;
  }

  function getActiveCustomers() {
    return (activeCustomers || []).filter(c => !c.exitTime).sort((a, b) => a.entryTime - b.entryTime);
  }

  function getCompletedSessions() {
    return (activeCustomers || []).filter(c => c.exitTime).sort((a, b) => b.exitTime - a.entryTime);
  }

  function getAllCustomers() {
    return [...(activeCustomers || [])].sort((a, b) => b.entryTime - a.entryTime);
  }

  // ========================================
  // CONSOLE OPERATIONS
  // ========================================
  function getConsoles() {
    return [...consoles].sort((a, b) => a.number - b.number);
  }

  function getConsole(number) {
    return consoles.find(c => c.number === number) || null;
  }

  function getAvailableConsoles() {
    return consoles.filter(c => !c.isOccupied).sort((a, b) => a.number - b.number);
  }

  function getOccupiedConsoles() {
    return consoles.filter(c => c.isOccupied).sort((a, b) => a.number - b.number);
  }

  function getConsoleCustomer(consoleNumber) {
    const console = consoles.find(c => c.number === consoleNumber);
    if (!console || !console.currentCustomerId) return null;
    return activeCustomers?.find(c => c.id === console.currentCustomerId) || null;
  }

  // ========================================
  // BOOKING DATA ACCESS
  // ========================================
  function getAllBookings() {
    return { ...bookings };
  }

  function getBookingsForGame(gameId) {
    return bookings[gameId] || {};
  }

  // ========================================
  // STATISTICS
  // ========================================
  function getStats() {
    const active = getActiveCustomers();
    const completed = getCompletedSessions();
    const bookedConsoles = consoles.filter(c => c.isOccupied).length;
    const totalConsoles = consoles.length;

    // Calculate revenue from completed sessions (walk-ins only for now)
    const totalDuration = completed.reduce((sum, c) => sum + getDuration(c), 0);
    const avgDuration = completed.length > 0 ? totalDuration / completed.length : 0;

    // Get today's bookings from API
    let totalBookedSlots = 0;
    Object.values(bookings).forEach(gameBookings => {
      totalBookedSlots += Object.values(gameBookings).filter(b => b.booked).length;
    });

    return {
      totalConsoles,
      availableConsoles: totalConsoles - bookedConsoles,
      occupiedConsoles: bookedConsoles,
      activeSessions: active.length,
      totalSessions: (activeCustomers || []).length,
      completedSessions: completed.length,
      totalPlayTime: totalDuration,
      averagePlayTime: avgDuration,
      todayBookings: totalBookedSlots,
      walkInSessions: active.filter(c => c.isWalkIn).length
    };
  }

  function getDuration(customer) {
    const endTime = customer.exitTime || new Date();
    return endTime - customer.entryTime;
  }

  function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
      return `${hours}h ${minutes}m ${secs}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${secs}s`;
    } else {
      return `${secs}s`;
    }
  }

  function formatTime(date) {
    if (!date) return '';
    const d = date instanceof Date ? date : new Date(date);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatTimeShort(date) {
    if (!date) return '';
    const d = date instanceof Date ? date : new Date(date);
    return d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatDate(date) {
    if (!date) return '';
    const d = date instanceof Date ? date : new Date(date);
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  // ========================================
  // REFRESH FUNCTIONS
  // ========================================
  async function refreshBookings(date) {
    await loadBookingsForDate(date);
  }

  async function refreshAll() {
    await loadAllData();
  }

  // Initialize
  loadAllData();

  // Public API
  // Backward compatibility alias
  function loadData() {
    return loadAllData();
  }

  return {
    // Core
    loadData,
    loadAllData,
    refreshAll,
    refreshBookings,
    subscribe,
    getState,

    // Customers (walk-ins)
    addCustomer,
    stopSession,
    getCustomer,
    getActiveCustomers,
    getCompletedSessions,
    getAllCustomers,

    // Consoles
    getConsoles,
    getConsole,
    getAvailableConsoles,
    getOccupiedConsoles,
    getConsoleCustomer,

    // Bookings
    getAllBookings,
    getBookingsForGame,

    // Stats & Formatters
    getStats,
    getDuration,
    formatDuration,
    formatTime,
    formatTimeShort,
    formatDate,

    // Games
    getGames: () => [...games]
  };
})();

// Export for global usage
window.DataStore = DataStore;