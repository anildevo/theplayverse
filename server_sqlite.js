const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'playverse.db');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'playverse2024';
const UPI_ID = process.env.UPI_ID || 'theplayverse@upi';
const UPI_CONFIG = {
  merchant_upi_id: UPI_ID,
  merchant_name: "The Playverse Gaming Zone",
  advance_percentage: 20,
  currency: "INR"
};

// ========================================
// DATABASE SETUP
// ========================================
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Database connection error:', err);
  } else {
    console.log(`Connected to SQLite database at: ${DB_PATH}`);
    initDatabase();
  }
});

function initDatabase() {
  db.serialize(() => {
    // Games table
    db.run(`CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      image TEXT,
      slots INTEGER DEFAULT 1,
      price_per_hour INTEGER DEFAULT 100,
      features TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);

    // Time slots table
    db.run(`CREATE TABLE IF NOT EXISTS time_slots (
      id TEXT PRIMARY KEY,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      label TEXT NOT NULL
    )`);

    // Bookings table
    db.run(`CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id TEXT UNIQUE NOT NULL,
      game_id TEXT NOT NULL,
      date TEXT NOT NULL,
      slot_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT,
      full_amount INTEGER NOT NULL,
      advance_amount INTEGER NOT NULL,
      payment_status TEXT DEFAULT 'pending',
      upi_qr_string TEXT,
      booked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      payment_confirmed_at TIMESTAMP,
      payment_verified_at TIMESTAMP,
      payment_verified_by TEXT,
      FOREIGN KEY (game_id) REFERENCES games (id),
      FOREIGN KEY (slot_id) REFERENCES time_slots (id)
    )`);

    // Indexes
    db.run(`CREATE INDEX IF NOT EXISTS idx_bookings_game_date ON bookings(game_id, date)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bookings_booking_id ON bookings(booking_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON bookings(payment_status)`);

    seedInitialData();
  });
}

function seedInitialData() {
  db.get("SELECT COUNT(*) as count FROM games", (err, row) => {
    if (err || row.count > 0) return;

    console.log("Seeding initial data...");

    const games = [
      { id: 'ps5-1', name: 'PlayStation 5', category: 'Console', description: 'Latest PS5 with DualSense controller. 4K gaming, ray tracing, ultra-fast SSD.', image: 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&h=300&fit=crop', slots: 4, price_per_hour: 150, features: ['4K Gaming', 'Ray Tracing', 'DualSense Controller', 'PS Plus Games'] },
      { id: 'ps5-2', name: 'PlayStation 5 Digital', category: 'Console', description: 'PS5 Digital Edition - all digital games library.', image: 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&h=300&fit=crop', slots: 3, price_per_hour: 120, features: ['4K Gaming', 'Digital Library', 'DualSense Controller'] },
      { id: 'xbox-1', name: 'Xbox Series X', category: 'Console', description: 'Most powerful Xbox ever. 12 teraflops, 4K@120fps, Game Pass Ultimate.', image: 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?w=400&h=300&fit=crop', slots: 3, price_per_hour: 150, features: ['4K@120fps', 'Game Pass Ultimate', 'Quick Resume', 'Backward Compatibility'] },
      { id: 'xbox-2', name: 'Xbox Series S', category: 'Console', description: 'Next-gen performance in the smallest Xbox ever.', image: 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?w=400&h=300&fit=crop', slots: 4, price_per_hour: 100, features: ['1440p@120fps', 'Game Pass', 'Compact Design', 'Digital Only'] },
      { id: 'pc-1', name: 'Gaming PC - RTX 4080', category: 'PC', description: 'High-end gaming PC with RTX 4080, i7-13700K, 32GB RAM.', image: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d6?w=400&h=300&fit=crop', slots: 2, price_per_hour: 200, features: ['RTX 4080', 'i7-13700K', '32GB DDR5', '1TB NVMe', '4K Ultra'] },
      { id: 'pc-2', name: 'Gaming PC - RTX 4070', category: 'PC', description: 'Mid-range beast with RTX 4070, i5-13600K, 16GB RAM.', image: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d6?w=400&h=300&fit=crop', slots: 3, price_per_hour: 150, features: ['RTX 4070', 'i5-13600K', '16GB DDR5', '512GB NVMe', '1440p Ultra'] },
      { id: 'vr-1', name: 'Meta Quest 3 VR', category: 'VR', description: 'Mixed reality headset with full color passthrough.', image: 'https://images.unsplash.com/photo-1635093841227-651517397e8d?w=400&h=300&fit=crop', slots: 2, price_per_hour: 180, features: ['Mixed Reality', 'Full Color Passthrough', 'Touch Plus Controllers', 'Wireless'] },
      { id: 'racing-1', name: 'Sim Racing Rig', category: 'Sim Racing', description: 'Professional sim racing setup with force feedback wheel.', image: 'https://images.unsplash.com/photo-1558618047-3c8c76ca7d13?w=400&h=300&fit=crop', slots: 1, price_per_hour: 250, features: ['Direct Drive Wheel', 'Load Cell Pedals', 'Triple Monitor', 'Motion Platform'] }
    ];

    const stmt = db.prepare(`INSERT INTO games (id, name, category, description, image, slots, price_per_hour, features) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    games.forEach(game => {
      stmt.run(game.id, game.name, game.category, game.description, game.image, game.slots, game.price_per_hour, JSON.stringify(game.features));
    });
    stmt.finalize();

    // Time slots (10 AM to 10 PM)
    const slotStmt = db.prepare(`INSERT INTO time_slots (id, start_time, end_time, label) VALUES (?, ?, ?, ?)`);
    for (let hour = 10; hour < 22; hour++) {
      const start = `${hour.toString().padStart(2, '0')}:00`;
      const end = `${(hour + 1).toString().padStart(2, '0')}:00`;
      slotStmt.run(`slot-${hour}`, start, end, `${start} - ${end}`);
    }
    slotStmt.finalize();

    console.log("Initial data seeded!");
  });
}

// ========================================
// HELPER FUNCTIONS
// ========================================
function calculateAdvanceAmount(pricePerHour) {
  return Math.floor(pricePerHour * UPI_CONFIG.advance_percentage / 100);
}

function generateUpiQrString(gameId, date, slotId, bookingId, amount) {
  const note = `Playverse-${bookingId}-${gameId}-${date}-${slotId}`;
  return `upi://pay?pa=${UPI_CONFIG.merchant_upi_id}&pn=${encodeURIComponent(UPI_CONFIG.merchant_name)}&am=${amount}&cu=${UPI_CONFIG.currency}&tn=${encodeURIComponent(note)}&tr=${bookingId}`;
}

function rowToGame(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    image: row.image,
    slots: row.slots,
    pricePerHour: row.price_per_hour,
    features: row.features ? JSON.parse(row.features) : []
  };
}

function rowToBooking(row) {
  return {
    booked: true,
    bookingId: row.booking_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    fullAmount: row.full_amount,
    advanceAmount: row.advance_amount,
    paymentStatus: row.payment_status,
    upiQrString: row.upi_qr_string,
    bookedAt: row.booked_at,
    paymentConfirmedAt: row.payment_confirmed_at,
    paymentVerifiedAt: row.payment_verified_at,
    paymentVerifiedBy: row.payment_verified_by
  };
}

// ========================================
// SOCKET.IO
// ========================================
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('joinAdmin', (password) => {
    if (password === ADMIN_PASSWORD) {
      socket.join('admin');
      socket.emit('adminAuth', { success: true });
    } else {
      socket.emit('adminAuth', { success: false, error: 'Invalid password' });
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

function notifyClients(eventType, data) {
  io.emit(eventType, data);
}

// ========================================
// API ROUTES
// ========================================

// Get all games
app.get('/api/games', (req, res) => {
  db.all("SELECT * FROM games ORDER BY category, name", [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows.map(rowToGame));
  });
});

// Get single game
app.get('/api/games/:id', (req, res) => {
  db.get("SELECT * FROM games WHERE id = ?", [req.params.id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Game not found' });
    res.json(rowToGame(row));
  });
});

// Get time slots
app.get('/api/slots', (req, res) => {
  db.all("SELECT * FROM time_slots ORDER BY start_time", [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Get bookings for game/date
app.get('/api/bookings/:gameId/:date', (req, res) => {
  const { gameId, date } = req.params;
  db.all("SELECT * FROM bookings WHERE game_id = ? AND date = ? AND booked = 1", [gameId, date], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const bookings = {};
    rows.forEach(row => { bookings[row.slot_id] = rowToBooking(row); });
    res.json(bookings);
  });
});

// Book a slot
app.post('/api/book', (req, res) => {
  const { gameId, date, slotId, customerName, customerPhone, customerEmail } = req.body;

  if (!gameId || !date || !slotId || !customerName || !customerPhone) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  // Check if slot is available
  db.get("SELECT * FROM bookings WHERE game_id = ? AND date = ? AND slot_id = ? AND booked = 1", [gameId, date, slotId], (err, existing) => {
    if (err) return res.status(500).json({ error: err.message });
    if (existing) return res.status(400).json({ error: 'Slot already booked' });

    // Get game for price
    db.get("SELECT * FROM games WHERE id = ?", [gameId], (err, game) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!game) return res.status(400).json({ error: 'Game not found' });

      const fullAmount = game.price_per_hour;
      const advanceAmount = calculateAdvanceAmount(fullAmount);
      const bookingId = uuidv4().slice(0, 8).toUpperCase();
      const upiQrString = generateUpiQrString(gameId, date, slotId, bookingId, advanceAmount);

      db.run(`INSERT INTO bookings (booking_id, game_id, date, slot_id, customer_name, customer_phone, customer_email,
                  full_amount, advance_amount, payment_status, upi_qr_string, booked_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [bookingId, gameId, date, slotId, customerName, customerPhone, customerEmail || '',
         fullAmount, advanceAmount, 'pending', upiQrString, new Date().toISOString()],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });

          notifyClients('slotBooked', {
            gameId, date, slotId, bookingId, customerName,
            message: `New booking: ${customerName} booked ${gameId} on ${date} at ${slotId}`
          });
          notifyClients('adminNotification', {
            type: 'new_booking', gameId, date, slotId, bookingId,
            customerName, customerPhone, advanceAmount,
            timestamp: new Date().toISOString()
          });

          res.json({
            success: true, bookingId,
            message: 'Slot booked successfully! Please pay 20% advance to confirm.',
            advanceAmount, upiQrString, fullAmount
          });
        });
    });
  });
});

// Cancel booking (admin)
app.delete('/api/bookings/:gameId/:date/:slotId', (req, res) => {
  const { gameId, date, slotId } = req.params;
  const { password } = req.body;

  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  db.run(`UPDATE bookings SET booked = 0, payment_status = 'cancelled'
          WHERE game_id = ? AND date = ? AND slot_id = ?`,
    [gameId, date, slotId], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Booking not found' });

      notifyClients('slotCancelled', { gameId, date, slotId });
      notifyClients('adminNotification', {
        type: 'booking_cancelled', gameId, date, slotId,
        timestamp: new Date().toISOString()
      });

      res.json({ success: true, message: 'Booking cancelled' });
    });
});

// Admin: Get all bookings for a date
app.get('/api/admin/bookings/:date', (req, res) => {
  const { date } = req.params;
  const { password } = req.query;

  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  db.all("SELECT * FROM games ORDER BY category, name", [], (err, games) => {
    if (err) return res.status(500).json({ error: err.message });

    const allBookings = {};
    let completed = 0;

    games.forEach(game => {
      db.all("SELECT * FROM bookings WHERE game_id = ? AND date = ?", [game.id, date], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        if (rows.length > 0) {
          const gameBookings = {};
          rows.forEach(row => {
            if (row.booked) gameBookings[row.slot_id] = rowToBooking(row);
          });
          if (Object.keys(gameBookings).length > 0) {
            allBookings[game.id] = gameBookings;
          }
        }
        completed++;
        if (completed === games.length) {
          res.json({ date, games: games.map(rowToGame), bookings: allBookings });
        }
      });
    });
  });
});

// Admin: Create game
app.post('/api/admin/games', (req, res) => {
  const { password, game } = req.body;
  if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
  if (!game?.name) return res.status(400).json({ error: 'Game name required' });

  let gameId = game.id || game.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const checkId = (id, cb) => {
    db.get("SELECT id FROM games WHERE id = ?", [id], (err, row) => {
      cb(!!row);
    });
  };

  const tryId = (baseId, counter) => {
    const testId = counter === 1 ? baseId : `${baseId}-${counter}`;
    checkId(testId, (exists) => {
      if (exists) tryId(baseId, counter + 1);
      else createGame(testId);
    });
  };

  const createGame = (finalId) => {
    const newGame = {
      id: finalId,
      name: game.name,
      category: game.category || 'Other',
      description: game.description || '',
      image: game.image || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400&h=300&fit=crop',
      slots: parseInt(game.slots) || 1,
      price_per_hour: parseInt(game.pricePerHour) || 100,
      features: game.features || []
    };

    db.run(`INSERT INTO games (id, name, category, description, image, slots, price_per_hour, features)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [newGame.id, newGame.name, newGame.category, newGame.description, newGame.image, newGame.slots, newGame.price_per_hour, JSON.stringify(newGame.features)],
      function(err) {
        if (err) return res.status(500).json({ error: err.message });
        notifyClients('gamesUpdated', { action: 'created', game: rowToGame(newGame) });
        res.json({ success: true, game: rowToGame(newGame) });
      });
  };

  tryId(gameId, 1);
});

// Admin: Update game
app.put('/api/admin/games/:id', (req, res) => {
  const { password, game } = req.body;
  if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });

  const gameId = req.params.id;
  db.get("SELECT * FROM games WHERE id = ?", [gameId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Game not found' });

    const updates = [];
    const values = [];
    if (game.name) { updates.push('name = ?'); values.push(game.name); }
    if (game.category) { updates.push('category = ?'); values.push(game.category); }
    if (game.description !== undefined) { updates.push('description = ?'); values.push(game.description); }
    if (game.image) { updates.push('image = ?'); values.push(game.image); }
    if (game.slots) { updates.push('slots = ?'); values.push(parseInt(game.slots)); }
    if (game.pricePerHour) { updates.push('price_per_hour = ?'); values.push(parseInt(game.pricePerHour)); }
    if (game.features) { updates.push('features = ?'); values.push(JSON.stringify(game.features)); }
    updates.push('updated_at = ?'); values.push(new Date().toISOString());

    if (updates.length === 1) return res.json({ success: true, game: rowToGame(row) });

    values.push(gameId);
    db.run(`UPDATE games SET ${updates.join(', ')} WHERE id = ?`, values, function(err) {
      if (err) return res.status(500).json({ error: err.message });
      db.get("SELECT * FROM games WHERE id = ?", [gameId], (err, updated) => {
        if (err) return res.status(500).json({ error: err.message });
        notifyClients('gamesUpdated', { action: 'updated', game: rowToGame(updated) });
        res.json({ success: true, game: rowToGame(updated) });
      });
    });
  });
});

// Admin: Delete game
app.delete('/api/admin/games/:id', (req, res) => {
  const { password } = req.body;
  if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });

  const gameId = req.params.id;
  db.get("SELECT * FROM games WHERE id = ?", [gameId], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Game not found' });

    db.run("DELETE FROM bookings WHERE game_id = ?", [gameId], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      db.run("DELETE FROM games WHERE id = ?", [gameId], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        notifyClients('gamesUpdated', { action: 'deleted', gameId });
        res.json({ success: true, message: 'Game deleted' });
      });
    });
  });
});

// Payment verification - Customer confirms payment
app.post('/api/payment/verify', (req, res) => {
  const { bookingId } = req.body;
  if (!bookingId) return res.status(400).json({ error: 'Booking ID required' });

  db.get("SELECT * FROM bookings WHERE booking_id = ?", [bookingId], (err, booking) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.payment_status === 'verified') {
      return res.json({ success: true, message: 'Payment already verified', status: 'verified' });
    }

    db.run("UPDATE bookings SET payment_status = 'paid', payment_confirmed_at = ? WHERE booking_id = ?",
      [new Date().toISOString(), bookingId], (err) => {
        if (err) return res.status(500).json({ error: err.message });

        notifyClients('paymentUpdate', {
          bookingId, gameId: booking.game_id, date: booking.date, slotId: booking.slot_id,
          status: 'paid', customerName: booking.customer_name, advanceAmount: booking.advance_amount
        });

        res.json({
          success: true,
          message: 'Payment confirmation received! Admin will verify shortly.',
          status: 'paid'
        });
      });
  });
});

// Admin payment verification
app.put('/api/admin/payment/verify', (req, res) => {
  const { password, bookingId, action } = req.body;
  if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
  if (!bookingId || !action) return res.status(400).json({ error: 'Booking ID and action required' });

  db.get("SELECT * FROM bookings WHERE booking_id = ?", [bookingId], (err, booking) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    if (action === 'verify') {
      db.run("UPDATE bookings SET payment_status = 'verified', payment_verified_at = ?, payment_verified_by = 'admin' WHERE booking_id = ?",
        [new Date().toISOString(), bookingId], (err) => {
          if (err) return res.status(500).json({ error: err.message });

          notifyClients('paymentUpdate', {
            bookingId, gameId: booking.game_id, date: booking.date, slotId: booking.slot_id,
            status: 'verified', customerName: booking.customer_name, advanceAmount: booking.advance_amount
          });

          res.json({ success: true, message: 'Payment verified by admin! Booking confirmed.', status: 'verified' });
        });
    } else if (action === 'reject') {
      db.run("UPDATE bookings SET payment_status = 'failed', payment_rejected_at = ? WHERE booking_id = ?",
        [new Date().toISOString(), bookingId], (err) => {
          if (err) return res.status(500).json({ error: err.message });

          // Release the slot
          db.run("UPDATE bookings SET booked = 0 WHERE booking_id = ?", [bookingId]);

          notifyClients('paymentUpdate', {
            bookingId, gameId: booking.game_id, date: booking.date, slotId: booking.slot_id,
            status: 'failed', customerName: booking.customer_name, advanceAmount: booking.advance_amount
          });
          notifyClients('slotCancelled', { gameId: booking.game_id, date: booking.date, slotId: booking.slot_id });

          res.json({ success: true, message: 'Payment rejected by admin. Slot released.', status: 'failed' });
        });
    } else {
      res.status(400).json({ error: 'Invalid action' });
    }
  });
});

// Serve frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

server.listen(PORT, () => {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`  The Playverse Server (Node.js + SQLite)`);
  console.log(`${'='.repeat(50)}`);
  console.log(`  HTTP Server: http://localhost:${PORT}`);
  console.log(`  Socket.io:   ws://localhost:${PORT}`);
  console.log(`  Admin Panel: http://localhost:${PORT}/admin.html`);
  console.log(`  Password:    ${ADMIN_PASSWORD}`);
  console.log(`  Database:    ${DB_PATH}`);
  console.log(`${'='.repeat(50)}\n`);
});