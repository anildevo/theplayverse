/**
 * Playverse Admin PWA - Data Management Module
 * Mirrors SwiftUI CustomerManager with localStorage persistence
 * Compatible with existing SwiftUI app data format
 */

const DataStore = (function() {
  'use strict';

  // Storage keys (matching SwiftUI UserDefaults keys)
  const CUSTOMERS_KEY = 'playverse_customers';
  const CONSOLES_KEY = 'playverse_consoles';
  const SETTINGS_KEY = 'playverse_settings';

  // Default configuration
  const DEFAULT_CONSOLES_COUNT = 10;
  const CONSOLE_NUMBERS = Array.from({ length: DEFAULT_CONSOLES_COUNT }, (_, i) => i + 1);

  // State
  let customers = [];
  let consoles = [];
  let listeners = new Set();

  // Safari private browsing fallback - localStorage may be blocked
  let memoryStorage = { customers: [], consoles: [] };
  let useMemoryFallback = false;
  try {
    localStorage.setItem('test', 'test');
    localStorage.removeItem('test');
  } catch (e) {
    useMemoryFallback = true;
    console.warn('localStorage blocked, using memory fallback');
  }

  // Safe localStorage wrapper
  function safeSet(key, val) {
    if (useMemoryFallback) {
      memoryStorage[key] = val;
    } else {
      localStorage.setItem(key, JSON.stringify(val));
    }
  }

  function safeGet(key) {
    if (useMemoryFallback) {
      return memoryStorage[key];
    }
    return localStorage.getItem(key);
  }

  // Generate UUID v4
  function generateId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  // Load data from localStorage
  function loadData() {
    try {
      // Load customers
      const customersData = safeGet(CUSTOMERS_KEY);
      if (customersData) {
        customers = JSON.parse(customersData).map(c => ({
          ...c,
          id: c.id || generateId(),
          entryTime: c.entryTime ? new Date(c.entryTime) : new Date(),
          exitTime: c.exitTime ? new Date(c.exitTime) : null,
          consoleNumber: c.consoleNumber ?? null
        }));
      }

      // Load consoles
      const consolesData = safeGet(CONSOLES_KEY);
      if (consolesData) {
        consoles = JSON.parse(consolesData).map(c => ({
          ...c,
          id: c.id || generateId(),
          number: c.number,
          isOccupied: c.isOccupied ?? false,
          currentCustomerId: c.currentCustomerId ?? null
        }));
      }

      // Initialize if empty
      if (consoles.length === 0) {
        initializeConsoles();
      }

      // Ensure all consoles exist
      syncConsoles();

      notifyListeners();
      return true;
    } catch (e) {
      console.error('Failed to load data:', e);
      initializeDefaults();
      return false;
    }
  }

  // Initialize default consoles
  function initializeConsoles() {
    consoles = CONSOLE_NUMBERS.map(number => ({
      id: generateId(),
      number,
      isOccupied: false,
      currentCustomerId: null
    }));
    saveConsoles();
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
          currentCustomerId: null
        });
      }
    });

    // Sort by number
    consoles.sort((a, b) => a.number - b.number);
    saveConsoles();
  }

  // Initialize all defaults
  function initializeDefaults() {
    customers = [];
    initializeConsoles();
    notifyListeners();
  }

  // Save customers to localStorage
  function saveCustomers() {
    try {
      const data = customers.map(c => ({
        ...c,
        entryTime: c.entryTime instanceof Date ? c.entryTime.toISOString() : c.entryTime,
        exitTime: c.exitTime instanceof Date ? c.exitTime.toISOString() : c.exitTime
      }));
      safeSet(CUSTOMERS_KEY, data);
    } catch (e) {
      console.error('Failed to save customers:', e);
    }
  }

  // Save consoles to localStorage
  function saveConsoles() {
    try {
      safeSet(CONSOLES_KEY, consoles);
    } catch (e) {
      console.error('Failed to save consoles:', e);
    }
  }

  // Save all data
  function saveAll() {
    saveCustomers();
    saveConsoles();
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
      customers: [...customers],
      consoles: [...consoles],
      stats: getStats()
    };
  }

  // Subscribe to changes
  function subscribe(callback) {
    listeners.add(callback);
    // Return unsubscribe function
    return () => listeners.delete(callback);
  }

  // ========================================
  // CUSTOMER OPERATIONS
  // ========================================

  function addCustomer(name, phoneNumber, consoleNumber) {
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
      consoleNumber: consoleNumber
    };

    customers.push(customer);

    // Mark console as occupied
    console.isOccupied = true;
    console.currentCustomerId = customer.id;

    saveAll();
    notifyListeners();

    return customer;
  }

  function stopSession(customerId) {
    const customerIndex = customers.findIndex(c => c.id === customerId);
    if (customerIndex === -1) {
      throw new Error('Customer not found');
    }

    const customer = customers[customerIndex];
    if (customer.exitTime) {
      throw new Error('Session already stopped');
    }

    const now = new Date();
    customer.exitTime = now;

    // Free up the console
    if (customer.consoleNumber) {
      const console = consoles.find(c => c.number === customer.consoleNumber);
      if (console) {
        console.isOccupied = false;
        console.currentCustomerId = null;
      }
    }

    saveAll();
    notifyListeners();

    return customer;
  }

  function getCustomer(customerId) {
    return customers.find(c => c.id === customerId) || null;
  }

  function getActiveCustomers() {
    return customers.filter(c => !c.exitTime).sort((a, b) => a.entryTime - b.entryTime);
  }

  function getCompletedSessions() {
    return customers.filter(c => c.exitTime).sort((a, b) => b.exitTime - a.exitTime);
  }

  function getAllCustomers() {
    return [...customers].sort((a, b) => b.entryTime - a.entryTime);
  }

  function getCustomersByDateRange(startDate, endDate) {
    const start = startDate instanceof Date ? startDate : new Date(startDate);
    const end = endDate instanceof Date ? endDate : new Date(endDate);
    end.setHours(23, 59, 59, 999);

    return customers.filter(c => c.entryTime >= start && c.entryTime <= end)
      .sort((a, b) => b.entryTime - a.entryTime);
  }

  function getTodayCustomers() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    return getCustomersByDateRange(today, tomorrow);
  }

  function getWeekCustomers() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);

    return getCustomersByDateRange(weekAgo, today);
  }

  function getMonthCustomers() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const monthAgo = new Date(today);
    monthAgo.setMonth(monthAgo.getMonth() - 1);

    return getCustomersByDateRange(monthAgo, today);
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
    return customers.find(c => c.id === console.currentCustomerId) || null;
  }

  // ========================================
  // STATISTICS
  // ========================================

  function getStats() {
    const active = getActiveCustomers();
    const completed = getCompletedSessions();

    // Calculate total revenue (placeholder - could add pricing)
    const totalDuration = completed.reduce((sum, c) => sum + getDuration(c), 0);
    const avgDuration = completed.length > 0 ? totalDuration / completed.length : 0;

    return {
      totalConsoles: consoles.length,
      availableConsoles: consoles.filter(c => !c.isOccupied).length,
      occupiedConsoles: consoles.filter(c => c.isOccupied).length,
      activeSessions: active.length,
      totalSessions: customers.length,
      completedSessions: completed.length,
      totalPlayTime: totalDuration,
      averagePlayTime: avgDuration,
      todaySessions: getTodayCustomers().length,
      weekSessions: getWeekCustomers().length,
      monthSessions: getMonthCustomers().length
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
  // UTILITY
  // ========================================

  function clearAllData() {
    if (confirm('This will delete ALL data. Are you sure?')) {
      customers = [];
      initializeConsoles();
      saveAll();
      notifyListeners();
      return true;
    }
    return false;
  }

  function exportData() {
    return {
      customers: customers.map(c => ({
        ...c,
        entryTime: c.entryTime.toISOString(),
        exitTime: c.exitTime ? c.exitTime.toISOString() : null
      })),
      consoles,
      exportedAt: new Date().toISOString(),
      version: '1.0'
    };
  }

  function importData(data) {
    try {
      if (data.customers) {
        customers = data.customers.map(c => ({
          ...c,
          entryTime: new Date(c.entryTime),
          exitTime: c.exitTime ? new Date(c.exitTime) : null
        }));
      }
      if (data.consoles) {
        consoles = data.consoles;
      }
      syncConsoles();
      saveAll();
      notifyListeners();
      return true;
    } catch (e) {
      console.error('Import failed:', e);
      return false;
    }
  }

  // Initialize on load
  loadData();

  // Public API
  return {
    // Core
    loadData,
    subscribe,
    getState,
    saveAll,

    // Customers
    addCustomer,
    stopSession,
    getCustomer,
    getActiveCustomers,
    getCompletedSessions,
    getAllCustomers,
    getTodayCustomers,
    getWeekCustomers,
    getMonthCustomers,
    getCustomersByDateRange,

    // Consoles
    getConsoles,
    getConsole,
    getAvailableConsoles,
    getOccupiedConsoles,
    getConsoleCustomer,

    // Stats & Formatters
    getStats,
    getDuration,
    formatDuration,
    formatTime,
    formatTimeShort,
    formatDate,

    // Utility
    clearAllData,
    exportData,
    importData
  };
})();

// Export for global usage
window.DataStore = DataStore;