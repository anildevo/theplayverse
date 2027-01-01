// ========================================
// THE PLAYVERSE - ADMIN PANEL
// ========================================

const adminState = {
  games: [],
  timeSlots: [],
  bookings: {},
  selectedDate: null,
  socket: null,
  isAuthenticated: false,
  operatingHours: {},
  password: null
};

const adminElements = {
  authForm: document.getElementById('authForm'),
  loginForm: document.getElementById('loginForm'),
  adminPassword: document.getElementById('adminPassword'),
  dashboard: document.getElementById('dashboard'),
  selectedDateDisplay: document.getElementById('selectedDateDisplay'),
  adminDate: document.getElementById('adminDate'),
  adminGames: document.getElementById('adminGames'),
  statTotal: document.getElementById('statTotal'),
  statBooked: document.getElementById('statBooked'),
  statAvailable: document.getElementById('statAvailable'),
  statRevenue: document.getElementById('statRevenue'),
  // Games management
  adminGamesList: document.getElementById('adminGamesList'),
  addGameBtn: document.getElementById('addGameBtn'),
  gameModal: document.getElementById('gameModal'),
  gameForm: document.getElementById('gameForm'),
  gameModalTitle: document.getElementById('gameModalTitle'),
  gameId: document.getElementById('gameId'),
  gameName: document.getElementById('gameName'),
  gameCategory: document.getElementById('gameCategory'),
  gameDescription: document.getElementById('gameDescription'),
  gameImage: document.getElementById('gameImage'),
  gameSlots: document.getElementById('gameSlots'),
  gamePrice: document.getElementById('gamePrice'),
  gameFeatures: document.getElementById('gameFeatures'),
  cancelGameForm: document.getElementById('cancelGameForm'),
  saveGameBtn: document.getElementById('saveGameBtn'),
  // Delete modal
  deleteGameModal: document.getElementById('deleteGameModal'),
  deleteGameName: document.getElementById('deleteGameName'),
  cancelDeleteGame: document.getElementById('cancelDeleteGame'),
  confirmDeleteGame: document.getElementById('confirmDeleteGame'),
  // Operating hours
  operatingHoursList: document.getElementById('operatingHoursList'),
  hoursModal: document.getElementById('hoursModal'),
  hoursForm: document.getElementById('hoursForm'),
  hoursModalTitle: document.getElementById('hoursModalTitle'),
  hoursDay: document.getElementById('hoursDay'),
  hoursDayDisplay: document.getElementById('hoursDayDisplay'),
  hoursOpen: document.getElementById('hoursOpen'),
  hoursClose: document.getElementById('hoursClose'),
  hoursEnabled: document.getElementById('hoursEnabled'),
  hoursDefaultNote: document.getElementById('hoursDefaultNote'),
  cancelHoursForm: document.getElementById('cancelHoursForm'),
  saveHoursBtn: document.getElementById('saveHoursBtn'),
  // Tabs
  tabBtns: document.querySelectorAll('.admin-tab-btn'),
  tabContents: document.querySelectorAll('.admin-tab-content')
};

// Initialize Admin Panel
document.addEventListener('DOMContentLoaded', async () => {
  // Set default date to today
  const today = new Date().toISOString().split('T')[0];
  adminElements.adminDate.value = today;
  adminState.selectedDate = today;
  adminElements.selectedDateDisplay.textContent = formatDate(today);

  await loadAdminData();
  setupAdminEventListeners();
  setupAdminSocket();

  // Initialize tabs
  setupTabs();

  // Poll for new bookings / payment updates every 5 seconds
  setInterval(async () => {
    if (!adminState.isAuthenticated) return;
    try {
      const response = await fetch(`/api/admin/bookings/${adminState.selectedDate}?password=${adminState.password || 'playverse2024'}`);
      const data = await response.json();
      if (data.bookings) {
        const prev = adminState.bookings || {};
        const changed = JSON.stringify(data.bookings) !== JSON.stringify(prev);

        if (changed && adminState.isAuthenticated) {
          // Detect new bookings and payment-submitted events
          Object.keys(data.bookings).forEach(gameId => {
            const newGame = data.bookings[gameId] || {};
            const prevGame = prev[gameId] || {};
            Object.keys(newGame).forEach(slotId => {
              const nb = newGame[slotId];
              const pb = prevGame[slotId];
              if (!pb && nb.booked) {
                showAdminPopup(`🎮 New Booking!`, `${nb.customerName} booked a slot.`, 'info');
              } else if (pb && nb.paymentStatus === 'paid' && pb.paymentStatus !== 'paid') {
                showAdminPopup(`💰 Payment Submitted!`, `${nb.customerName} paid ₹${nb.advanceAmount || 0}. Please verify.`, 'warning');
              }
            });
          });

          adminState.bookings = data.bookings;
          adminState.games = data.games || adminState.games;
          renderAdminDashboard();
        }
      }
    } catch (e) { /* ignore polling errors */ }
  }, 5000);
});

// Admin attention popup (booking / payment notification)
function showAdminPopup(title, message, type = 'info') {
  // Avoid duplicate popups for the same message within 10s
  window._adminPopups = window._adminPopups || {};
  const now = Date.now();
  const key = title + '|' + message;
  if (window._adminPopups[key] && now - window._adminPopups[key] < 10000) return;
  window._adminPopups[key] = now;

  const colors = {
    info: '#00a3ff',
    success: '#00ffc8',
    warning: '#ffb020',
    error: '#ff4d6d'
  };
  const icons = { info: 'ℹ', success: '✓', warning: '💰', error: '✕' };
  const color = colors[type] || colors.info;

  const popup = document.createElement('div');
  popup.style.cssText = `position:fixed;top:24px;right:24px;max-width:340px;background:#1a1a2e;border-left:5px solid ${color};border-radius:14px;padding:16px 20px;box-shadow:0 10px 40px rgba(0,0,0,.6);z-index:10000;animation:slideIn .3s ease;`;
  popup.innerHTML = `
    <div style="display:flex;gap:12px;align-items:flex-start;">
      <div style="width:38px;height:38px;border-radius:50%;background:${color};color:#0f0f1a;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:bold;flex-shrink:0;">${icons[type] || 'ℹ'}</div>
      <div style="flex:1;">
        <div style="color:${color};font-weight:700;font-size:1rem;margin-bottom:4px;">${title}</div>
        <div style="color:#ddd;font-size:.9rem;line-height:1.4;">${message}</div>
      </div>
      <button style="background:none;border:none;color:#888;font-size:1.3rem;cursor:pointer;line-height:1;padding:0;">&times;</button>
    </div>
  `;
  popup.querySelector('button').addEventListener('click', () => popup.remove());
  document.body.appendChild(popup);

  // Play a subtle sound (if allowed)
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = type === 'warning' ? 880 : 660;
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    o.start(); o.stop(ctx.currentTime + 0.35);
  } catch(e) {}

  setTimeout(() => { popup.style.opacity = '0'; popup.style.transition = 'opacity .4s'; setTimeout(() => popup.remove(), 400); }, 8000);
}

// ========================================
// TABS
// ========================================
function setupTabs() {
  adminElements.tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchTab(tab);
    });
  });
}

function switchTab(tab) {
  adminElements.tabBtns.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  adminElements.tabContents.forEach(content => {
    content.classList.toggle('active', content.id === `tab${tab.charAt(0).toUpperCase() + tab.slice(1)}`);
  });

  if (tab === 'games') {
    renderGamesList();
  } else if (tab === 'hours') {
    renderOperatingHours();
  }
}

// ========================================
// DATA LOADING
// ========================================
async function loadAdminData() {
  try {
    const [gamesRes, slotsRes, hoursRes] = await Promise.all([
      fetch('/api/games'),
      fetch('/api/slots'),
      fetch('/api/operating-hours')
    ]);
    adminState.games = await gamesRes.json();
    adminState.timeSlots = await slotsRes.json();
    adminState.operatingHours = await hoursRes.json();

    // Don't load bookings until authenticated
    if (adminState.isAuthenticated) {
      await loadBookingsForDate(adminState.selectedDate);
    }
  } catch (error) {
    console.error('Failed to load admin data:', error);
    showAdminNotification('Failed to load data', 'error');
  }
}

async function loadBookingsForDate(date) {
  adminState.selectedDate = date;
  adminElements.selectedDateDisplay.textContent = formatDate(date);

  try {
    const response = await fetch(`/api/admin/bookings/${date}?password=${adminState.password || 'playverse2024'}`);
    const data = await response.json();

    if (data.bookings) {
      adminState.bookings = data.bookings;
      adminState.games = data.games || adminState.games;
      renderAdminDashboard();
    }
  } catch (error) {
    console.error('Failed to load bookings:', error);
    showAdminNotification('Failed to load bookings', 'error');
  }
}

// ========================================
// WEBSOCKET CONNECTION (Native WebSocket API)
// Works with both Node.js (Socket.io) and Python (native WS) servers
// ========================================
function setupAdminSocket() {
  // Detect protocol and host
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? `${protocol}//${window.location.hostname}:3001`  // Python WS server port
    : `${protocol}//${window.location.host}/socket.io/?EIO=4&transport=websocket`;  // Socket.io

  // Try native WebSocket first (for Python server)
  try {
    adminState.socket = new WebSocket(wsHost);
    adminState.socketType = 'native';

    adminState.socket.onopen = () => {
      console.log('Admin connected to WebSocket server (native)');
      adminState.wsConnected = true;
      // Send auth for admin
      adminState.socket.send(JSON.stringify({ type: 'joinAdmin', password: adminState.password }));
    };

    adminState.socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleAdminSocketMessage(data);
      } catch (e) {
        // Might be Socket.io protocol messages, ignore
      }
    };

    adminState.socket.onclose = () => {
      console.log('Admin disconnected from WebSocket server');
      adminState.wsConnected = false;
      // Try to reconnect after 3 seconds
      setTimeout(setupAdminSocket, 3000);
    };

    adminState.socket.onerror = (error) => {
      console.log('Admin WebSocket error, will try Socket.io fallback');
      adminState.socket.close();
      trySocketIo();
    };
  } catch (e) {
    trySocketIo();
  }

  // Fallback to Socket.io (for Node.js server)
  function trySocketIo() {
    if (typeof io !== 'undefined') {
      adminState.socket = io();
      adminState.socketType = 'socketio';

      adminState.socket.on('connect', () => {
        console.log('Admin connected to server (Socket.io)');
        adminState.wsConnected = true;
        adminState.socket.emit('joinAdmin', 'playverse2024');
      });

      adminState.socket.on('adminAuth', (data) => {
        if (data.success) console.log('Admin authenticated');
      });

      adminState.socket.on('slotBooked', (data) => handleAdminSocketMessage({ type: 'slotBooked', ...data }));
      adminState.socket.on('slotCancelled', (data) => handleAdminSocketMessage({ type: 'slotCancelled', ...data }));
      adminState.socket.on('adminNotification', (data) => handleAdminSocketMessage({ type: 'adminNotification', ...data }));

      adminState.socket.on('disconnect', () => {
        console.log('Admin disconnected from server');
        adminState.wsConnected = false;
      });
    } else {
      console.log('No WebSocket or Socket.io available - real-time features disabled');
    }
  }
}

function handleAdminSocketMessage(data) {
  switch (data.type) {
    case 'slotBooked':
      if (data.date === adminState.selectedDate) {
        loadBookingsForDate(adminState.selectedDate);
      }
      showAdminNotification(`New booking: ${data.customerName}`, 'success');
      break;
    case 'slotCancelled':
      if (data.date === adminState.selectedDate) {
        loadBookingsForDate(adminState.selectedDate);
      }
      showAdminNotification('Booking cancelled', 'info');
      break;
    case 'adminNotification':
      if (data.type === 'new_booking' && data.date === adminState.selectedDate) {
        loadBookingsForDate(adminState.selectedDate);
      }
      break;
    case 'gamesUpdated':
      // Reload games list and bookings
      loadAdminData();
      if (document.getElementById('tabGames').classList.contains('active')) {
        renderGamesList();
      }
      showAdminNotification(`Game ${data.action}: ${data.game?.name || data.gameId}`, 'info');
      break;
    case 'paymentUpdate':
      // Reload bookings if on bookings tab
      if (data.date === adminState.selectedDate) {
        loadBookingsForDate(adminState.selectedDate);
      }
      // Show notification based on status
      if (data.status === 'paid') {
        showAdminNotification(`💰 Payment received: ${data.customerName} paid ₹${data.advanceAmount} for ${data.bookingId}`, 'warning');
      } else if (data.status === 'verified') {
        showAdminNotification(`✅ Payment verified: ${data.customerName} - ${data.bookingId}`, 'success');
      } else if (data.status === 'failed') {
        showAdminNotification(`❌ Payment failed/rejected: ${data.customerName} - ${data.bookingId}`, 'error');
      }
      break;
  }
}

// ========================================
// GAMES MANAGEMENT
// ========================================
async function renderGamesList() {
  try {
    const response = await fetch('/api/games');
    adminState.games = await response.json();

    adminElements.adminGamesList.innerHTML = adminState.games.map(game => `
      <div class="admin-game-item">
        <div class="admin-game-item-header">
          <div>
            <div class="admin-game-item-name">${game.name}</div>
            <span class="admin-game-item-category">${game.category}</span>
          </div>
          <div class="admin-game-item-price">₹${game.pricePerHour}/hr</div>
        </div>
        <div class="admin-game-item-details">
          <div class="admin-game-item-detail">
            <span class="admin-game-item-detail-label">Slots</span>
            <span class="admin-game-item-detail-value">${game.slots}</span>
          </div>
          <div class="admin-game-item-detail">
            <span class="admin-game-item-detail-label">Features</span>
            <span class="admin-game-item-detail-value">${game.features?.length || 0}</span>
          </div>
        </div>
        <div class="admin-game-item-features">
          ${(game.features || []).slice(0, 4).map(f => `<span class="feature-tag">${f}</span>`).join('')}
          ${game.features?.length > 4 ? `<span class="feature-tag">+${game.features.length - 4} more</span>` : ''}
        </div>
        <div class="admin-game-item-actions">
          <button class="btn btn-secondary" onclick="editGame('${game.id}')">Edit</button>
          <button class="btn btn-delete" onclick="confirmDeleteGame('${game.id}', '${game.name}')">Delete</button>
        </div>
      </div>
    `).join('');

    if (adminState.games.length === 0) {
      adminElements.adminGamesList.innerHTML = '<div class="admin-empty">No games added yet. Click "Add Game" to get started.</div>';
    }
  } catch (error) {
    console.error('Failed to render games list:', error);
    showAdminNotification('Failed to load games', 'error');
  }
}

// ========================================
// OPERATING HOURS MANAGEMENT
// ========================================
async function renderOperatingHours() {
  try {
    const hours = adminState.operatingHours;
    const dayOrder = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

    adminElements.operatingHoursList.innerHTML = dayOrder.map(day => {
      const h = hours[day] || { open: '10:00', close: '22:00', enabled: true, is_default: true };
      const isDefault = h.is_default !== false;
      const dayLabel = day.charAt(0).toUpperCase() + day.slice(1);

      // Check if overnight (close time <= open time)
      const isOvernight = h.close <= h.open;

      return `
        <div class="admin-game-item">
          <div class="admin-game-item-header">
            <div>
              <div class="admin-game-item-name">${dayLabel}</div>
              <span class="admin-game-item-category">${isDefault ? 'Default (IPUDU)' : 'Custom'}</span>
            </div>
            <div class="admin-game-item-price">${h.open} - ${h.close} ${isOvernight ? '(Overnight)' : ''}</div>
          </div>
          <div class="admin-game-item-details">
            <div class="admin-game-item-detail">
              <span class="admin-game-item-detail-label">Status</span>
              <span class="admin-game-item-detail-value">${h.enabled ? 'Enabled' : 'Disabled'}</span>
            </div>
          </div>
          <div class="admin-game-item-actions">
            <button class="btn btn-secondary" onclick="editOperatingHours('${day}')">Edit</button>
            ${!isDefault ? `<button class="btn btn-delete" onclick="deleteOperatingHours('${day}')">Delete</button>` : '<span style="color: var(--fg-muted); font-size: 0.75rem;">Cannot delete default</span>'}
          </div>
        </div>
      `;
    }).join('');

    if (Object.keys(hours).length === 0) {
      adminElements.operatingHoursList.innerHTML = '<div class="admin-empty">No operating hours configured.</div>';
    }
  } catch (error) {
    console.error('Failed to render operating hours:', error);
    showAdminNotification('Failed to load operating hours', 'error');
  }
}

function editOperatingHours(day) {
  const hours = adminState.operatingHours;
  const h = hours[day] || { open: '10:00', close: '22:00', enabled: true, is_default: true };
  const isDefault = h.is_default !== false;
  const dayLabel = day.charAt(0).toUpperCase() + day.slice(1);

  adminElements.hoursModalTitle.textContent = `Edit ${dayLabel} Hours`;
  adminElements.hoursDay.value = day;
  adminElements.hoursDayDisplay.value = dayLabel;
  adminElements.hoursOpen.value = h.open;
  adminElements.hoursClose.value = h.close;
  adminElements.hoursEnabled.checked = h.enabled;
  adminElements.hoursDefaultNote.style.display = isDefault ? 'block' : 'none';
  adminElements.hoursEnabled.disabled = isDefault;

  adminElements.hoursModal.classList.add('show');
}

function closeHoursModal() {
  adminElements.hoursModal.classList.remove('show');
  adminElements.hoursForm.reset();
  adminElements.hoursEnabled.disabled = false;
}

async function saveHours(e) {
  e.preventDefault();

  const day = adminElements.hoursDay.value;
  const open_time = adminElements.hoursOpen.value;
  const close_time = adminElements.hoursClose.value;
  const enabled = adminElements.hoursEnabled.checked;

  if (!day || !open_time || !close_time) {
    showAdminNotification('All fields are required', 'error');
    return;
  }

  try {
    adminElements.saveHoursBtn.disabled = true;
    adminElements.saveHoursBtn.textContent = 'Saving...';

    const response = await fetch('/api/admin/operating-hours', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminState.password, day, open_time, close_time, enabled })
    });

    const result = await response.json();

    if (result.success) {
      showAdminNotification(`Operating hours for ${day} updated`, 'success');
      closeHoursModal();
      // Reload operating hours
      const hoursRes = await fetch('/api/operating-hours');
      adminState.operatingHours = await hoursRes.json();
      renderOperatingHours();
    } else {
      showAdminNotification(result.error || 'Failed to save hours', 'error');
    }
  } catch (error) {
    console.error('Save hours error:', error);
    showAdminNotification('Network error', 'error');
  } finally {
    adminElements.saveHoursBtn.disabled = false;
    adminElements.saveHoursBtn.textContent = 'Save Hours';
  }
}

async function deleteOperatingHours(day) {
  if (!confirm(`Delete custom operating hours for ${day.charAt(0).toUpperCase() + day.slice(1)}? This will revert to default IPUDU timings.`)) return;

  try {
    // Just reset to default by disabling the custom entry
    const response = await fetch('/api/admin/operating-hours', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminState.password, day, open_time: '10:00', close_time: '22:00', enabled: false })
    });

    const result = await response.json();

    if (result.success) {
      showAdminNotification(`Operating hours for ${day} reset to default`, 'success');
      // Reload operating hours
      const hoursRes = await fetch('/api/operating-hours');
      adminState.operatingHours = await hoursRes.json();
      renderOperatingHours();
    } else {
      showAdminNotification(result.error || 'Failed to delete', 'error');
    }
  } catch (error) {
    console.error('Delete hours error:', error);
    showAdminNotification('Network error', 'error');
  }
}

// Make functions globally accessible
window.editOperatingHours = editOperatingHours;
window.deleteOperatingHours = deleteOperatingHours;

function openGameModal(game = null) {
  if (game) {
    // Edit mode
    adminElements.gameModalTitle.textContent = 'Edit Game';
    adminElements.gameId.value = game.id;
    adminElements.gameName.value = game.name;
    adminElements.gameCategory.value = game.category;
    adminElements.gameDescription.value = game.description || '';
    adminElements.gameImage.value = game.image || '';
    adminElements.gameSlots.value = game.slots;
    adminElements.gamePrice.value = game.pricePerHour;
    adminElements.gameFeatures.value = (game.features || []).join(', ');
  } else {
    // Add mode
    adminElements.gameModalTitle.textContent = 'Add New Game';
    adminElements.gameForm.reset();
    adminElements.gameId.value = '';
    adminElements.gameSlots.value = 1;
    adminElements.gamePrice.value = 100;
  }
  adminElements.gameModal.classList.add('show');
}

function closeGameModal() {
  adminElements.gameModal.classList.remove('show');
  adminElements.gameForm.reset();
}

async function saveGame(e) {
  e.preventDefault();

  const gameId = adminElements.gameId.value;
  const isEdit = !!gameId;

  const gameData = {
    name: adminElements.gameName.value.trim(),
    category: adminElements.gameCategory.value,
    description: adminElements.gameDescription.value.trim(),
    image: adminElements.gameImage.value.trim() || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400&h=300&fit=crop',
    slots: parseInt(adminElements.gameSlots.value),
    pricePerHour: parseInt(adminElements.gamePrice.value),
    features: adminElements.gameFeatures.value.split(',').map(f => f.trim()).filter(f => f)
  };

  if (!gameData.name) {
    showAdminNotification('Game name is required', 'error');
    return;
  }

  const url = isEdit ? `/api/admin/games/${gameId}` : '/api/admin/games';
  const method = isEdit ? 'PUT' : 'POST';

  try {
    adminElements.saveGameBtn.disabled = true;
    adminElements.saveGameBtn.textContent = 'Saving...';

    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminState.password, game: gameData })
    });

    const result = await response.json();

    if (result.success) {
      showAdminNotification(`Game ${isEdit ? 'updated' : 'created'} successfully`, 'success');
      closeGameModal();
      // Reload games (will be triggered by WebSocket too, but do it anyway)
      loadAdminData();
    } else {
      showAdminNotification(result.error || 'Failed to save game', 'error');
    }
  } catch (error) {
    console.error('Save game error:', error);
    showAdminNotification('Network error', 'error');
  } finally {
    adminElements.saveGameBtn.disabled = false;
    adminElements.saveGameBtn.textContent = 'Save Game';
  }
}

let gameToDelete = null;

function confirmDeleteGame(gameId, gameName) {
  gameToDelete = gameId;
  adminElements.deleteGameName.textContent = gameName;
  adminElements.deleteGameModal.classList.add('show');
}

function closeDeleteModal() {
  adminElements.deleteGameModal.classList.remove('show');
  gameToDelete = null;
}

async function deleteGame() {
  if (!gameToDelete) return;

  try {
    adminElements.confirmDeleteGame.disabled = true;
    adminElements.confirmDeleteGame.textContent = 'Deleting...';

    const response = await fetch(`/api/admin/games/${gameToDelete}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminState.password })
    });

    const result = await response.json();

    if (result.success) {
      showAdminNotification('Game deleted successfully', 'success');
      closeDeleteModal();
      loadAdminData();
    } else {
      showAdminNotification(result.error || 'Failed to delete game', 'error');
    }
  } catch (error) {
    console.error('Delete game error:', error);
    showAdminNotification('Network error', 'error');
  } finally {
    adminElements.confirmDeleteGame.disabled = false;
    adminElements.confirmDeleteGame.textContent = 'Delete';
  }
}

// Make functions globally accessible
window.editGame = function(gameId) {
  const game = adminState.games.find(g => g.id === gameId);
  if (game) openGameModal(game);
};

window.confirmDeleteGame = confirmDeleteGame;

// ========================================
// RENDERING
// ========================================
async function renderAdminDashboard() {
  const { games, bookings, selectedDate } = adminState;

  // Fetch time slots for the selected date
  const slotsRes = await fetch(`/api/slots/${selectedDate}`);
  const timeSlots = await slotsRes.json();

  // Calculate stats
  let totalSlots = 0;
  let bookedSlots = 0;
  let totalRevenue = 0;

  games.forEach(game => {
    const gameBookings = bookings[game.id] || {};
    timeSlots.forEach(slot => {
      totalSlots++;
      const booking = gameBookings[slot.id];
      if (booking && booking.booked) {
        bookedSlots++;
        // Revenue = total advance from all booked slots
        totalRevenue += booking.advanceAmount || 0;
      }
    });
  });

  adminElements.statTotal.textContent = totalSlots;
  adminElements.statBooked.textContent = bookedSlots;
  adminElements.statAvailable.textContent = totalSlots - bookedSlots;
  adminElements.statRevenue.textContent = `₹${totalRevenue}`;

  // Render game cards
  adminElements.adminGames.innerHTML = games.map(game => {
    const gameBookings = bookings[game.id] || {};
    const gameSlots = timeSlots.map(slot => {
      const booking = gameBookings[slot.id] || { booked: false };
      return { slot, booking };
    }); // Removed .filter(({ booking }) => booking) - show all slots!

    if (gameSlots.length === 0) {
      return `
        <div class="admin-game-card">
          <div class="admin-game-header">
            <h3>${game.name}</h3>
            <span style="color: var(--fg-muted); font-size: 0.875rem;">₹${game.pricePerHour}/hr</span>
          </div>
          <div class="admin-empty">No slots configured for this date</div>
        </div>
      `;
    }

    return `
      <div class="admin-game-card">
        <div class="admin-game-header">
          <h3>${game.name}</h3>
          <span style="color: var(--accent-primary); font-family: var(--font-display);">₹${game.pricePerHour}/hr</span>
        </div>
        <div class="admin-slots">
          ${gameSlots.map(({ slot, booking }) => `
            <div class="admin-slot-row">
              <span class="admin-slot-time">${slot.label}</span>
              <div class="admin-slot-status ${booking.booked ? 'booked' : ''}">
                ${booking.booked ? `
                  <button class="admin-slot-btn booked" onclick="cancelBooking('${game.id}', '${adminState.selectedDate}', '${slot.id}')">
                    Booked
                  </button>
                  <span class="admin-slot-info">
                    ${booking.customerName} • ${booking.customerPhone} • ID: ${booking.bookingId}
                    <br><span style="color: var(--accent-primary);">Paid: ₹${booking.advanceAmount || 0} / ₹${booking.fullAmount || game.pricePerHour} (Advance)</span>
                    ${booking.paymentStatus ? `<br><span class="payment-badge ${booking.paymentStatus}">${booking.paymentStatus.toUpperCase()}</span>` : ''}
                    ${booking.paymentStatus === 'paid' && !booking.paymentVerifiedAt ? `
                      <br>
                      <button class="btn btn-primary" style="padding: 0.25rem 0.5rem; font-size: 0.6875rem; margin-top: 0.25rem;" onclick="verifyPayment('${booking.bookingId}', 'verify')">Verify Payment</button>
                      <button class="btn btn-delete" style="padding: 0.25rem 0.5rem; font-size: 0.6875rem; margin-top: 0.25rem;" onclick="verifyPayment('${booking.bookingId}', 'reject')">Reject</button>
                    ` : ''}
                    ${booking.paymentVerifiedAt ? `<br><small style="color: var(--green);">Verified: ${new Date(booking.paymentVerifiedAt).toLocaleString()}</small>` : ''}
                  </span>
                ` : `
                  <button class="admin-slot-btn available" disabled>Available</button>
                `}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');
}

// ========================================
// BOOKING ACTIONS
// ========================================
async function cancelBooking(gameId, date, slotId) {
  if (!confirm('Are you sure you want to cancel this booking?')) return;

  try {
    const response = await fetch(`/api/bookings/${gameId}/${date}/${slotId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminState.password })
    });

    const result = await response.json();

    if (result.success) {
      showAdminNotification('Booking cancelled successfully', 'success');
      loadBookingsForDate(date);
    } else {
      showAdminNotification(result.error || 'Failed to cancel booking', 'error');
    }
  } catch (error) {
    console.error('Cancel booking error:', error);
    showAdminNotification('Network error', 'error');
  }
}

// Make cancelBooking globally accessible
window.cancelBooking = cancelBooking;

// Payment verification
window.verifyPayment = async function(bookingId, action) {
  if (action === 'reject' && !confirm('Reject this payment? Slot will be released.')) return;

  try {
    const response = await fetch('/api/admin/payment/verify', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminState.password, bookingId, action })
    });
    const result = await response.json();

    if (result.success) {
      showAdminNotification(result.message, action === 'verify' ? 'success' : 'error');

      // Send WhatsApp notification if verified
      if (action === 'verify') {
        sendWhatsAppNotification(bookingId);
      }

      loadBookingsForDate(adminState.selectedDate);
    } else {
      showAdminNotification(result.error || 'Failed', 'error');
    }
  } catch (error) {
    console.error('Payment verification error:', error);
    showAdminNotification('Network error', 'error');
  }
};

// Send WhatsApp notification (opens WhatsApp Web with pre-filled message)
function sendWhatsAppNotification(bookingId) {
  // Find booking details
  let booking = null;
  for (const g_id in adminState.bookings) {
    for (const date in adminState.bookings[g_id]) {
      for (const slot_id in adminState.bookings[g_id][date]) {
        const b = adminState.bookings[g_id][date][slot_id];
        if (b.bookingId === bookingId) {
          booking = { ...b, gameId: g_id, date, slotId: slot_id };
          break;
        }
      }
      if (booking) break;
    }
    if (booking) break;
  }

  if (!booking) return;

  // Find game details
  const game = adminState.games.find(g => g.id === booking.gameId);
  const slot = adminState.timeSlots.find(s => s.id === booking.slotId);

  // Format WhatsApp message
  const message = `🎮 *The Playverse - Payment Confirmed*\n\n` +
    `✅ Booking Verified!\n\n` +
    `📋 *Booking Details:*\n` +
    `• Booking ID: ${booking.bookingId}\n` +
    `• Customer: ${booking.customerName}\n` +
    `• Phone: ${booking.customerPhone}\n` +
    `• Game: ${game?.name || booking.gameId}\n` +
    `• Date: ${new Date(booking.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })}\n` +
    `• Time: ${slot?.label || booking.slotId}\n` +
    `• Advance Paid: ₹${booking.advanceAmount}\n` +
    `• Remaining: ₹${(game?.pricePerHour || 0) - (booking.advanceAmount || 0)} (pay at counter)\n\n` +
    `📍 *Location:* The Playverse, Whitefield, Bengaluru\n` +
    `🕐 *Timing:* Please arrive 10 mins before slot\n\n` +
    `Thank you for choosing The Playverse! 🎮`;

  // Encode for URL
  const encodedMessage = encodeURIComponent(message);
  // Send to the customer's own phone number
  let phoneNumber = (booking.customerPhone || '').replace(/\D/g, '');
  if (phoneNumber.length === 10) phoneNumber = '91' + phoneNumber;

  if (!phoneNumber) {
    showAdminNotification('No phone number on this booking', 'error');
    return;
  }

  // Open WhatsApp Web
  const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodedMessage}`;
  window.open(whatsappUrl, '_blank');

  // Also show local notification
  showAdminNotification(`WhatsApp opened for ${booking.customerName}`, 'success');
}

// ========================================
// EVENT LISTENERS
// ========================================
function setupAdminEventListeners() {
  // Login form
  adminElements.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = adminElements.adminPassword.value.trim();
    if (!password) {
      showAdminNotification('Please enter password', 'error');
      return;
    }

    try {
      const response = await fetch(`/api/admin/bookings/${adminState.selectedDate}?password=${encodeURIComponent(password)}`);
      if (response.status === 401) {
        showAdminNotification('Invalid password', 'error');
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.bookings) {
        showAdminNotification('Login failed. Please try again.', 'error');
        return;
      }

      adminState.isAuthenticated = true;
      adminState.password = password;
      adminElements.authForm.style.display = 'none';
      adminElements.dashboard.classList.add('active');
      showAdminNotification('Welcome to Admin Dashboard', 'success');

      adminState.bookings = data.bookings;
      adminState.games = data.games || adminState.games;
      renderAdminDashboard();
    } catch (err) {
      showAdminNotification('Network error. Please try again.', 'error');
    }
  });

  // Date picker
  adminElements.adminDate.addEventListener('change', (e) => {
    loadBookingsForDate(e.target.value);
  });

  // Games management
  adminElements.addGameBtn.addEventListener('click', () => openGameModal());
  adminElements.gameForm.addEventListener('submit', saveGame);
  adminElements.cancelGameForm.addEventListener('click', closeGameModal);
  adminElements.cancelDeleteGame.addEventListener('click', closeDeleteModal);
  adminElements.confirmDeleteGame.addEventListener('click', deleteGame);

  // Operating hours management
  adminElements.hoursForm.addEventListener('submit', saveHours);
  adminElements.cancelHoursForm.addEventListener('click', closeHoursModal);

  // Close modals on overlay click
  [adminElements.gameModal, adminElements.deleteGameModal, adminElements.hoursModal].forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        if (modal === adminElements.gameModal) closeGameModal();
        if (modal === adminElements.deleteGameModal) closeDeleteModal();
        if (modal === adminElements.hoursModal) closeHoursModal();
      }
    });
  });

  // Close modals on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeGameModal();
      closeDeleteModal();
      // Also close other modals
      document.getElementById('confirmationModal')?.classList.remove('show');
      document.getElementById('errorModal')?.classList.remove('show');
    }
  });
}

// ========================================
// HELPERS
// ========================================
function formatDate(dateStr) {
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

function showAdminNotification(message, type = 'info') {
  const container = getOrCreateNotificationContainer();
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;

  const icons = {
    success: '✓',
    error: '✕',
    info: 'ℹ',
    warning: '⚠'
  };

  notification.innerHTML = `
    <span class="notification-icon">${icons[type]}</span>
    <div class="notification-content">
      <div class="notification-title">${type.charAt(0).toUpperCase() + type.slice(1)}</div>
      <div class="notification-message">${message}</div>
    </div>
    <button class="notification-close">&times;</button>
  `;

  notification.querySelector('.notification-close').addEventListener('click', () => {
    notification.remove();
  });

  container.appendChild(notification);

  setTimeout(() => {
    if (notification.parentNode) {
      notification.style.animation = 'slideIn 0.3s ease reverse';
      setTimeout(() => notification.remove(), 300);
    }
  }, 5000);
}

function getOrCreateNotificationContainer() {
  let container = document.querySelector('.notification-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'notification-container';
    document.body.appendChild(container);
  }
  return container;
}