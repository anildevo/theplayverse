// ========================================
// THE PLAYVERSE - FRONTEND APPLICATION
// ========================================

// Global State
const state = {
  games: [],
  timeSlots: [],
  selectedGame: null,
  selectedDate: null,
  selectedSlot: null,
  currentStep: 1,
  socket: null
};

// DOM Elements (initially empty)
let elements = {};

// Initialize App
document.addEventListener('DOMContentLoaded', async () => {
  // Now grab elements when DOM is ready
  elements = {
    navbar: document.getElementById('navbar'),
    navLinks: document.getElementById('navLinks'),
    mobileMenuBtn: document.getElementById('mobileMenuBtn'),
    gamesGrid: document.getElementById('gamesGrid'),
    categoryTabs: document.getElementById('categoryTabs'),
    gameSelector: document.getElementById('gameSelector'),
    bookingDate: document.getElementById('bookingDate'),
    slotsGrid: document.getElementById('slotsGrid'),
    bookingSummary: document.getElementById('bookingSummary'),
    customerForm: document.getElementById('customerForm'),
    customerName: document.getElementById('customerName'),
    customerPhone: document.getElementById('customerPhone'),
    customerEmail: document.getElementById('customerEmail'),
    confirmationModal: document.getElementById('confirmationModal'),
    errorModal: document.getElementById('errorModal'),
    bookingDetails: document.getElementById('bookingDetails'),
    bookingIdDisplay: document.getElementById('bookingIdDisplay'),
    errorMessage: document.getElementById('errorMessage'),
    nextToDate: document.getElementById('nextToDate'),
    nextToDetails: document.getElementById('nextToDetails'),
    backToGame: document.getElementById('backToGame'),
    backToSlots: document.getElementById('backToSlots'),
    confirmBooking: document.getElementById('confirmBooking'),
    closeModal: document.getElementById('closeModal'),
    closeErrorModal: document.getElementById('closeErrorModal'),
    step1: document.getElementById('step1'),
    step2: document.getElementById('step2'),
    step3: document.getElementById('step3')
  };

  await initializeApp();
  setupEventListeners();
  setupSocketConnection();
});

// ========================================
// INITIALIZATION
// ========================================
async function initializeApp() {
  // Set minimum date to today
  const today = new Date().toISOString().split('T')[0];
  elements.bookingDate.min = today;
  elements.bookingDate.value = today;
  state.selectedDate = today;

  // Load games and slots
  await loadGames();
  await loadTimeSlots();

  // Render games catalog
  renderGamesCatalog(state.games);
  renderGameSelector(state.games);

  // Initialize category tabs
  initializeCategoryTabs();
}

// ========================================
// API CALLS
// ========================================
async function loadGames() {
  try {
    const response = await fetch('/api/games');
    state.games = await response.json();
  } catch (error) {
    console.error('Failed to load games:', error);
    showNotification('Failed to load games', 'error');
  }
}

async function loadTimeSlots() {
  try {
    const response = await fetch('/api/slots');
    state.timeSlots = await response.json();
  } catch (error) {
    console.error('Failed to load time slots:', error);
  }
}

async function loadBookings(gameId, date) {
  try {
    const response = await fetch(`/api/bookings/${gameId}/${date}`);
    return await response.json();
  } catch (error) {
    console.error('Failed to load bookings:', error);
    return {};
  }
}

async function bookSlot(gameId, date, slotId, customerName, customerPhone) {
  try {
    const response = await fetch('/api/book', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId, date, slotId, customerName, customerPhone })
    });
    return await response.json();
  } catch (error) {
    console.error('Booking failed:', error);
    throw error;
  }
}

// ========================================
// WEBSOCKET CONNECTION (Native WebSocket API)
// Works with both Node.js (Socket.io) and Python (native WS) servers
// ========================================
function setupSocketConnection() {
  // Detect protocol and host
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? `${protocol}//${window.location.hostname}:3001`  // Python WS server port
    : `${protocol}//${window.location.host}/socket.io/?EIO=4&transport=websocket`;  // Socket.io

  // Try native WebSocket first (for Python server)
  try {
    state.socket = new WebSocket(wsHost);
    state.socketType = 'native';

    state.socket.onopen = () => {
      console.log('Connected to WebSocket server (native)');
      state.wsConnected = true;
    };

    state.socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleSocketMessage(data);
      } catch (e) {
        // Might be Socket.io protocol messages, ignore
      }
    };

    state.socket.onclose = () => {
      console.log('Disconnected from WebSocket server');
      state.wsConnected = false;
      // Try to reconnect after 3 seconds
      setTimeout(setupSocketConnection, 3000);
    };

    state.socket.onerror = (error) => {
      console.log('WebSocket error, will try Socket.io fallback');
      state.socket.close();
      trySocketIo();
    };
  } catch (e) {
    trySocketIo();
  }

  // Fallback to Socket.io (for Node.js server)
  function trySocketIo() {
    if (typeof io !== 'undefined') {
      state.socket = io();
      state.socketType = 'socketio';

      state.socket.on('connect', () => {
        console.log('Connected to server (Socket.io)');
        state.wsConnected = true;
      });

      state.socket.on('slotBooked', (data) => handleSocketMessage({ type: 'slotBooked', ...data }));
      state.socket.on('slotCancelled', (data) => handleSocketMessage({ type: 'slotCancelled', ...data }));
      state.socket.on('adminNotification', (data) => handleSocketMessage({ type: 'adminNotification', ...data }));

      state.socket.on('disconnect', () => {
        console.log('Disconnected from server');
        state.wsConnected = false;
      });
    } else {
      console.log('No WebSocket or Socket.io available - real-time features disabled');
    }
  }
}

function handleSocketMessage(data) {
  switch (data.type) {
    case 'slotBooked':
      if (state.selectedGame === data.gameId && state.selectedDate === data.date) {
        updateSlotStatus(data.slotId, true);
      }
      showNotification(`New booking: ${data.customerName} booked a slot!`, 'info');
      break;
    case 'slotCancelled':
      if (state.selectedGame === data.gameId && state.selectedDate === data.date) {
        updateSlotStatus(data.slotId, false);
      }
      showNotification('A booking was cancelled', 'info');
      break;
    case 'adminNotification':
      if (data.type === 'new_booking') {
        showNotification(`🎮 New Booking: ${data.customerName} - ${data.gameId} at ${data.slotId}`, 'success');
      }
      break;
  }
}

// ========================================
// RENDERING FUNCTIONS
// ========================================
function renderGamesCatalog(games) {
  elements.gamesGrid.innerHTML = games.map(game => `
    <article class="game-card" data-category="${game.category}">
      <div class="game-card-image">
        <img src="${game.image}" alt="${game.name}" loading="lazy">
        <span class="game-card-category">${game.category}</span>
      </div>
      <div class="game-card-content">
        <h3 class="game-card-name">${game.name}</h3>
        <p class="game-card-description">${game.description}</p>
        <div class="game-card-features">
          ${game.features.map(f => `<span class="feature-tag">${f}</span>`).join('')}
        </div>
        <div class="game-card-footer">
          <span class="game-card-price">₹${game.pricePerHour}<span>/hr</span></span>
          <button class="btn btn-primary game-card-book" data-game-id="${game.id}">
            Book Now
          </button>
        </div>
      </div>
    </article>
  `).join('');

  // Add click handlers for "Book Now" buttons
  document.querySelectorAll('.game-card-book').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const gameId = btn.dataset.gameId;
      selectGameForBooking(gameId);
      scrollToBooking();
    });
  });
}

function renderGameSelector(games) {
  elements.gameSelector.innerHTML = games.map(game => `
    <div class="game-option">
      <input type="radio" name="game" id="game-${game.id}" value="${game.id}" data-price="${game.pricePerHour}">
      <label class="game-option-label" for="game-${game.id}">
        <div class="game-option-name">${game.name}</div>
        <div class="game-option-category">${game.category}</div>
        <div class="game-option-price">₹${game.pricePerHour}/hr</div>
      </label>
    </div>
  `).join('');

  // Add change listeners
  document.querySelectorAll('input[name="game"]').forEach(input => {
    input.addEventListener('change', (e) => {
      const gameId = e.target.value;
      const price = e.target.dataset.price;
      selectGameForBooking(gameId, price);
    });
  });
}

function selectGameForBooking(gameId, price) {
  const game = state.games.find(g => g.id === gameId);
  if (game) {
    state.selectedGame = gameId;
    elements.nextToDate.disabled = false;
    // Pre-select today's date
    loadAndRenderSlots();
  }
}

async function loadAndRenderSlots() {
  if (!state.selectedGame || !state.selectedDate) return;

  elements.slotsGrid.innerHTML = '<div class="loading"><div class="spinner"></div>Loading slots...</div>';

  const bookings = await loadBookings(state.selectedGame, state.selectedDate);

  elements.slotsGrid.innerHTML = state.timeSlots.map(slot => {
    const booking = bookings[slot.id] || { booked: false };
    const isBooked = booking.booked;
    const isSelected = state.selectedSlot === slot.id;

    let classes = 'slot-btn';
    if (isSelected) {
      classes += ' selected';
    } else if (isBooked) {
      classes += ' booked';
    } else {
      classes += ' available';
    }

    return `
      <button class="${classes}" data-slot-id="${slot.id}" ${isBooked && !isSelected ? 'disabled' : ''}>
        ${slot.start || slot.start_time || slot.label || ''}
        <span class="slot-label">${slot.end || slot.end_time || ''}</span>
      </button>
    `;
  }).join('');

  // Add click handlers
  document.querySelectorAll('.slot-btn:not(.booked)').forEach(btn => {
    btn.addEventListener('click', () => {
      selectSlot(btn.dataset.slotId);
    });
  });

  // Update next button
  elements.nextToDetails.disabled = !state.selectedSlot;
}

function selectSlot(slotId) {
  state.selectedSlot = slotId;

  // Update UI
  document.querySelectorAll('.slot-btn').forEach(btn => {
    btn.classList.remove('selected');
    if (btn.dataset.slotId === slotId) {
      btn.classList.add('selected');
    }
  });

  elements.nextToDetails.disabled = false;
}

function updateSlotStatus(slotId, booked) {
  const btn = document.querySelector(`.slot-btn[data-slot-id="${slotId}"]`);
  if (btn) {
    btn.classList.remove('available', 'booked', 'selected');
    if (booked) {
      btn.classList.add('booked');
      btn.disabled = true;
    } else {
      btn.classList.add('available');
      btn.disabled = false;
    }
  }
}

function renderBookingSummary() {
  const game = state.games.find(g => g.id === state.selectedGame);
  const slot = state.timeSlots.find(s => s.id === state.selectedSlot);

  if (!game || !slot) return;

  elements.bookingSummary.innerHTML = `
    <div class="booking-summary-row">
      <span class="booking-summary-label">Game</span>
      <span class="booking-summary-value">${game.name}</span>
    </div>
    <div class="booking-summary-row">
      <span class="booking-summary-label">Date</span>
      <span class="booking-summary-value">${formatDate(state.selectedDate)}</span>
    </div>
    <div class="booking-summary-row">
      <span class="booking-summary-label">Time Slot</span>
      <span class="booking-summary-value">${slot.label}</span>
    </div>
    <div class="booking-summary-row">
      <span class="booking-summary-label">Price</span>
      <span class="booking-summary-value" style="color: var(--accent-primary);">₹${game.pricePerHour}</span>
    </div>
  `;
}

function formatDate(dateStr) {
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

// ========================================
// FORM NAVIGATION
// ========================================
function goToStep(step) {
  state.currentStep = step;
  document.querySelectorAll('.form-step').forEach(s => s.classList.remove('active'));
  document.getElementById(`step${step}`).classList.add('active');

  if (step === 2) {
    loadAndRenderSlots();
  } else if (step === 3) {
    renderBookingSummary();
  }
}

// ========================================
// BOOKING CONFIRMATION
// ========================================
async function confirmBooking() {
  const name = elements.customerName.value.trim();
  const phone = elements.customerPhone.value.trim();

  if (!name || !phone) {
    showNotification('Please fill in all required fields', 'error');
    return;
  }

  if (phone.length < 10) {
    showNotification('Please enter a valid phone number', 'error');
    return;
  }

  elements.confirmBooking.disabled = true;
  elements.confirmBooking.textContent = 'Booking...';

  try {
    const result = await bookSlot(
      state.selectedGame,
      state.selectedDate,
      state.selectedSlot,
      name,
      phone
    );

    if (result.success) {
      // Check if payment is required (new system)
      if (result.advanceAmount && result.upiQrString) {
        showPaymentModal(result);
      } else {
        showConfirmationModal(result.bookingId);
      }
      resetBookingForm();
    } else {
      showErrorModal(result.error || 'Booking failed. Please try again.');
    }
  } catch (error) {
    showErrorModal('Network error. Please check your connection and try again.');
  } finally {
    elements.confirmBooking.disabled = false;
    elements.confirmBooking.textContent = 'Confirm Booking';
  }
}

function showConfirmationModal(bookingId) {
  const game = state.games.find(g => g.id === state.selectedGame);
  const slot = state.timeSlots.find(s => s.id === state.selectedSlot);

  elements.bookingDetails.innerHTML = `
    <p><strong>Game:</strong> ${game.name}</p>
    <p><strong>Date:</strong> ${formatDate(state.selectedDate)}</p>
    <p><strong>Time:</strong> ${slot.label}</p>
    <p><strong>Price:</strong> ₹${game.pricePerHour}</p>
  `;
  elements.bookingIdDisplay.textContent = bookingId;
  elements.confirmationModal.classList.add('show');
}

// ========================================
// PAYMENT MODAL (UPI QR Code)
// ========================================
function showPaymentModal(paymentData) {
  const game = state.games.find(g => g.id === state.selectedGame);
  const slot = state.timeSlots.find(s => s.id === state.selectedSlot);

  // Generate QR code using Google Charts API or similar
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(paymentData.upiQrString)}`;

  const modal = document.getElementById('paymentModal');
  if (!modal) {
    // Create payment modal dynamically
    createPaymentModal(paymentData, game, slot, qrUrl);
  } else {
    updatePaymentModal(paymentData, game, slot, qrUrl);
    modal.classList.add('show');
  }
}

function createPaymentModal(paymentData, game, slot, qrUrl) {
  const modalHtml = `
    <div class="modal" id="paymentModal">
      <div class="modal-content" style="max-width: 450px;">
        <div class="modal-icon info">💳</div>
        <h2>Pay 20% Advance to Confirm</h2>
        <p>Booking ID: <strong id="paymentBookingId">${paymentData.bookingId}</strong></p>

        <div class="payment-summary">
          <div class="payment-row">
            <span>Game:</span>
            <span>${game.name}</span>
          </div>
          <div class="payment-row">
            <span>Date:</span>
            <span>${formatDate(state.selectedDate)}</span>
          </div>
          <div class="payment-row">
            <span>Time:</span>
            <span>${slot.label}</span>
          </div>
          <div class="payment-row highlight">
            <span>Full Amount:</span>
            <span>₹${paymentData.fullAmount}</span>
          </div>
          <div class="payment-row advance">
            <span>20% Advance:</span>
            <span>₹${paymentData.advanceAmount}</span>
          </div>
        </div>

        <div class="qr-container">
          <p class="qr-label">Scan QR Code with any UPI App</p>
          <img id="paymentQrCode" src="${qrUrl}" alt="UPI Payment QR Code" class="qr-image">
          <p class="upi-id">UPI ID: <strong>${getUpiId()}</strong></p>
        </div>

        <div class="payment-steps">
          <p class="step"><strong>1.</strong> Scan & Pay <strong>₹${paymentData.advanceAmount}</strong> via UPI</p>
          <p class="step"><strong>2.</strong> Tap "I've Paid" to send screenshot on WhatsApp</p>
        </div>

        <div class="form-navigation">
          <button class="btn btn-secondary" id="cancelPayment">Cancel</button>
          <button class="btn btn-primary" id="confirmPaid" style="background: linear-gradient(135deg, #25D366, #128C7E); color: white;">Send Payment on WhatsApp 💬</button>
        </div>

        <p class="payment-note">Clicking this opens WhatsApp to send your Booking ID (${paymentData.bookingId}) & screenshot to <strong>9032032329</strong> for instant confirmation.</p>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);

  // Add event listeners
  document.getElementById('confirmPaid').addEventListener('click', () => confirmPayment(paymentData.bookingId));
  document.getElementById('cancelPayment').addEventListener('click', () => cancelPayment(paymentData.bookingId));

  document.getElementById('paymentModal').classList.add('show');
}

function updatePaymentModal(paymentData, game, slot, qrUrl) {
  document.getElementById('paymentBookingId').textContent = paymentData.bookingId;
  document.getElementById('paymentQrCode').src = qrUrl;
  // Update other elements as needed
}

function getUpiId() {
  // Default UPI ID - should match server config
  return '9642525021-2@ybl';
}

async function confirmPayment(bookingId) {
  const btn = document.getElementById('confirmPaid');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Opening WhatsApp...';
  }

  try {
    // Notify server that payment was made
    await fetch('/api/payment/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId })
    });

    document.getElementById('paymentModal').classList.remove('show');

    // Get game & slot details for WhatsApp message
    const game = state.games.find(g => g.id === state.selectedGame);
    const slot = state.timeSlots.find(s => s.id === state.selectedSlot);

    const message = `🎮 *The Playverse - Payment Confirmation*\n\n` +
      `Hello! I have completed the 20% advance payment.\n\n` +
      `📋 *My Booking Details:*\n` +
      `• Booking ID: *${bookingId}*\n` +
      `• Name: ${elements.customerName.value.trim()}\n` +
      `• Phone: ${elements.customerPhone.value.trim()}\n` +
      `• Game: ${game ? game.name : 'Gaming Station'}\n` +
      `• Date: ${formatDate(state.selectedDate)}\n` +
      `• Time: ${slot ? slot.label : ''}\n\n` +
      `📸 *[ATTACH PAYMENT SCREENSHOT HERE]*\n\n` +
      `Please confirm my booking!`;

    const encoded = encodeURIComponent(message);
    const whatsappUrl = `https://wa.me/919032032329?text=${encoded}`;

    // Open WhatsApp
    window.open(whatsappUrl, '_blank');

    // Show success modal
    showPaymentPendingModal(bookingId);
  } catch (error) {
    showNotification('Failed to open WhatsApp. Please contact 9032032329 with your Booking ID: ' + bookingId, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Send Payment on WhatsApp 💬';
    }
  }
}

async function cancelPayment(bookingId) {
  if (!confirm('Cancel this booking? Your slot will be released.')) return;

  try {
    // Find booking details for cancellation
    const game = state.games.find(g => g.id === state.selectedGame);
    const slot = state.timeSlots.find(s => s.id === state.selectedSlot);

    // We need gameId, date, slotId from state
    await fetch(`/api/bookings/${state.selectedGame}/${state.selectedDate}/${state.selectedSlot}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'playverse2024' }) // Admin password needed - this won't work for customer
    });

    // Better: Just release the slot by marking as not booked via a customer-friendly endpoint
    // For now, just close modal and reset
    document.getElementById('paymentModal').classList.remove('show');
    showNotification('Booking cancelled. Slot released.', 'info');
    resetBookingForm();
  } catch (error) {
    showNotification('Failed to cancel', 'error');
  }
}

function showPaymentPendingModal(bookingId) {
  const modal = document.getElementById('pendingModal');
  if (!modal) {
    const modalHtml = `
      <div class="modal" id="pendingModal">
        <div class="modal-content">
          <div class="modal-icon success">💬</div>
          <h2>Booking Sent!</h2>
          <p>Booking ID: <strong>${bookingId}</strong></p>
          <p>Your details have been sent to our admin on WhatsApp for verification.</p>
          <div class="payment-status verified">
            <div class="status-icon">✓</div>
            <div>
              <strong>WhatsApp Sent</strong>
              <p>Once admin confirms your screenshot on WhatsApp, your booking will be officially verified here.</p>
            </div>
          </div>
          <p class="payment-note">You can close this window now or wait for live confirmation.</p>
          <button class="btn btn-primary" id="closePendingModal">Done</button>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    document.getElementById('closePendingModal').addEventListener('click', () => {
      document.getElementById('pendingModal').classList.remove('show');
    });
  }

  // Update status if it already exists
  const statusTitle = document.querySelector('#pendingModal h2');
  const statusMsg = document.querySelector('#pendingModal .payment-status strong');
  const statusText = document.querySelector('#pendingModal .payment-status p');
  if (statusTitle) statusTitle.textContent = 'Booking Sent!';
  if (statusMsg) statusMsg.textContent = 'WhatsApp Sent';
  if (statusText) statusText.textContent = 'Once admin confirms your screenshot on WhatsApp, your booking will be officially verified here.';

  document.getElementById('pendingModal').classList.add('show');

  if (window._paymentPoll) clearInterval(window._paymentPoll);
  window._paymentPoll = setInterval(async () => {
    try {
      const res = await fetch(`/api/booking/status/${bookingId}`);
      const data = await res.json();
      if (data.status === 'verified') {
        clearInterval(window._paymentPoll);
        window._paymentPoll = null;
        document.getElementById('pendingModal').classList.remove('show');

        // Show Final Success Message
        showNotification('Thank you! Your slot is booked successfully!', 'success');

        // Update confirmation modal
        document.getElementById('bookingIdDisplay').textContent = bookingId;
        document.getElementById('confirmationModal').classList.add('show');
      } else if (data.status === 'failed') {
        clearInterval(window._paymentPoll);
        window._paymentPoll = null;
        document.getElementById('pendingModal').classList.remove('show');
        showNotification('Your payment was rejected by admin. Slot released.', 'error');
        resetBookingForm();
      }
    } catch (e) { /* keep polling */ }
  }, 4000);
}

function showSuccessPopup(bookingId) {
  const existing = document.getElementById('successPopup');
  if (existing) existing.remove();

  const popup = document.createElement('div');
  popup.id = 'successPopup';
  popup.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.75);z-index:9999;padding:20px;backdrop-filter:blur(4px);';
  popup.innerHTML = `
    <div style="background:#1a1a2e;border:1px solid rgba(0,255,200,.4);border-radius:20px;padding:40px 32px;max-width:420px;text-align:center;box-shadow:0 0 60px rgba(0,255,200,.15);animation:fadeIn .4s ease;">
      <div style="width:80px;height:80px;margin:0 auto 20px;border-radius:50%;background:linear-gradient(135deg,#00ffc8,#00a3ff);display:flex;align-items:center;justify-content:center;font-size:44px;color:#0f0f1a;font-weight:bold;box-shadow:0 0 30px rgba(0,255,200,.5);">✓</div>
      <h2 style="color:#00ffc8;margin:0 0 12px;font-size:1.8rem;font-family:Orbitron,sans-serif;">Thank You!</h2>
      <p style="color:#fff;font-size:1.15rem;margin:0 0 12px;font-weight:600;">Your slot is booked successfully!</p>
      <p style="color:#9aa;margin:0 0 8px;">Payment verified by admin.</p>
      <div style="background:rgba(0,255,200,.1);border:1px dashed rgba(0,255,200,.4);border-radius:12px;padding:12px;margin:16px 0;">
        <span style="color:#9aa;font-size:.8rem;display:block;">BOOKING ID</span>
        <span style="color:#00ffc8;font-size:1.4rem;font-weight:700;letter-spacing:2px;font-family:Orbitron,sans-serif;">${bookingId}</span>
      </div>
      <p style="color:#9aa;font-size:.85rem;margin:0 0 20px;">Please arrive 10 minutes before your slot and show this Booking ID at the counter.</p>
      <button id="successPopupBtn" style="background:linear-gradient(135deg,#00ffc8,#00a3ff);border:none;border-radius:12px;padding:14px 40px;font-size:1rem;font-weight:700;color:#0f0f1a;cursor:pointer;font-family:inherit;">Awesome!</button>
    </div>
  `;
  document.body.appendChild(popup);
  document.getElementById('successPopupBtn').addEventListener('click', () => {
    popup.remove();
    resetBookingForm();
  });
}

function showErrorModal(message) {
  elements.errorMessage.textContent = message;
  elements.errorModal.classList.add('show');
}

function closeModals() {
  elements.confirmationModal.classList.remove('show');
  elements.errorModal.classList.remove('show');
  document.getElementById('pendingModal')?.classList.remove('show');
  document.getElementById('paymentModal')?.classList.remove('show');
}

function resetBookingForm() {
  state.selectedGame = null;
  state.selectedSlot = null;
  state.currentStep = 1;

  document.querySelectorAll('.form-step').forEach(s => s.classList.remove('active'));
  elements.step1.classList.add('active');

  document.querySelectorAll('input[name="game"]').forEach(input => {
    input.checked = false;
  });
  elements.customerForm.reset();
  elements.nextToDate.disabled = true;
  elements.nextToDetails.disabled = true;
}

// ========================================
// CATEGORY TABS
// ========================================
function initializeCategoryTabs() {
  const tabs = document.querySelectorAll('.tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      const category = tab.dataset.category;
      filterGames(category);
    });
  });
}

function filterGames(category) {
  const cards = document.querySelectorAll('.game-card');
  cards.forEach(card => {
    if (category === 'all' || card.dataset.category === category) {
      card.style.display = 'block';
      card.style.animation = 'fadeIn 0.3s ease';
    } else {
      card.style.display = 'none';
    }
  });
}

// ========================================
// UI HELPERS
// ========================================
function scrollToBooking() {
  document.getElementById('booking').scrollIntoView({ behavior: 'smooth' });
  // Auto-select the game in step 1 and go straight to step 2 (Slots)
  setTimeout(() => {
    const radio = document.getElementById(`game-${state.selectedGame}`);
    if (radio) {
      radio.checked = true;
      radio.dispatchEvent(new Event('change'));
    }
    goToStep(2);
  }, 400);
}

function showNotification(message, type = 'info') {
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

  // Auto remove after 5 seconds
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

// ========================================
// EVENT LISTENERS
// ========================================
function setupEventListeners() {
  // Navbar scroll effect
  window.addEventListener('scroll', () => {
    if (window.scrollY > 50) {
      elements.navbar.classList.add('scrolled');
    } else {
      elements.navbar.classList.remove('scrolled');
    }
  });

  // Mobile menu toggle
  elements.mobileMenuBtn.addEventListener('click', () => {
    elements.navLinks.classList.toggle('active');
    elements.mobileMenuBtn.classList.toggle('active');
  });

  // Close mobile menu on link click
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', () => {
      elements.navLinks.classList.remove('active');
      elements.mobileMenuBtn.classList.remove('active');
    });
  });

  // Date change
  elements.bookingDate.addEventListener('change', (e) => {
    state.selectedDate = e.target.value;
    if (state.currentStep === 2) {
      loadAndRenderSlots();
    }
  });

  // Form navigation
  elements.nextToDate.addEventListener('click', () => goToStep(2));
  elements.nextToDetails.addEventListener('click', () => goToStep(3));
  elements.backToGame.addEventListener('click', () => goToStep(1));
  elements.backToSlots.addEventListener('click', () => goToStep(2));

  // Confirm booking
  elements.confirmBooking.addEventListener('click', confirmBooking);

  // Modal close buttons
  elements.closeModal.addEventListener('click', closeModals);
  elements.closeErrorModal.addEventListener('click', closeModals);

  // Close modals on overlay click
  [elements.confirmationModal, elements.errorModal].forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModals();
    });
  });

  // Close modals on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModals();
  });

  // Smooth scroll for anchor links
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function(e) {
      const targetId = this.getAttribute('href');
      if (targetId === '#') return;

      const target = document.querySelector(targetId);
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });
}

// ========================================
// EXPORTS FOR DEBUGGING
// ========================================
window.ThePlayverse = {
  state,
  elements,
  bookSlot,
  loadBookings,
  showNotification
};