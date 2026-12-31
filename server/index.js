const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// In-memory data store (use a database in production)
const games = [
  {
    id: 'ps5-1',
    name: 'PlayStation 5',
    category: 'Console',
    description: 'Latest PS5 with DualSense controller. 4K gaming, ray tracing, ultra-fast SSD.',
    image: 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&h=300&fit=crop',
    slots: 4,
    pricePerHour: 150,
    features: ['4K Gaming', 'Ray Tracing', 'DualSense Controller', 'PS Plus Games']
  },
  {
    id: 'ps5-2',
    name: 'PlayStation 5 Digital',
    category: 'Console',
    description: 'PS5 Digital Edition - all digital games library.',
    image: 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&h=300&fit=crop',
    slots: 3,
    pricePerHour: 120,
    features: ['4K Gaming', 'Digital Library', 'DualSense Controller']
  },
  {
    id: 'xbox-1',
    name: 'Xbox Series X',
    category: 'Console',
    description: 'Most powerful Xbox ever. 12 teraflops, 4K@120fps, Game Pass Ultimate.',
    image: 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?w=400&h=300&fit=crop',
    slots: 3,
    pricePerHour: 150,
    features: ['4K@120fps', 'Game Pass Ultimate', 'Quick Resume', 'Backward Compatibility']
  },
  {
    id: 'xbox-2',
    name: 'Xbox Series S',
    category: 'Console',
    description: 'Next-gen performance in the smallest Xbox ever.',
    image: 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?w=400&h=300&fit=crop',
    slots: 4,
    pricePerHour: 100,
    features: ['1440p@120fps', 'Game Pass', 'Compact Design', 'Digital Only']
  },
  {
    id: 'pc-1',
    name: 'Gaming PC - RTX 4080',
    category: 'PC',
    description: 'High-end gaming PC with RTX 4080, i7-13700K, 32GB RAM.',
    image: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d6?w=400&h=300&fit=crop',
    slots: 2,
    pricePerHour: 200,
    features: ['RTX 4080', 'i7-13700K', '32GB DDR5', '1TB NVMe', '4K Ultra']
  },
  {
    id: 'pc-2',
    name: 'Gaming PC - RTX 4070',
    category: 'PC',
    description: 'Mid-range beast with RTX 4070, i5-13600K, 16GB RAM.',
    image: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d6?w=400&h=300&fit=crop',
    slots: 3,
    pricePerHour: 150,
    features: ['RTX 4070', 'i5-13600K', '16GB DDR5', '512GB NVMe', '1440p Ultra']
  },
  {
    id: 'vr-1',
    name: 'Meta Quest 3 VR',
    category: 'VR',
    description: 'Mixed reality headset with full color passthrough.',
    image: 'https://images.unsplash.com/photo-1635093841227-651517397e8d?w=400&h=300&fit=crop',
    slots: 2,
    pricePerHour: 180,
    features: ['Mixed Reality', 'Full Color Passthrough', 'Touch Plus Controllers', 'Wireless']
  },
  {
    id: 'racing-1',
    name: 'Sim Racing Rig',
    category: 'Sim Racing',
    description: 'Professional sim racing setup with force feedback wheel.',
    image: 'https://images.unsplash.com/photo-1558618047-3c8c76ca7d13?w=400&h=300&fit=crop',
    slots: 1,
    pricePerHour: 250,
    features: ['Direct Drive Wheel', 'Load Cell Pedals', 'Triple Monitor', 'Motion Platform']
  }
];

// Generate time slots (10 AM to 10 PM, 1-hour slots)
function generateTimeSlots() {
  const slots = [];
  for (let hour = 10; hour < 22; hour++) {
    const start = `${hour.toString().padStart(2, '0')}:00`;
    const end = `${(hour + 1).toString().padStart(2, '0')}:00`;
    slots.push({ id: `slot-${hour}`, start, end, label: `${start} - ${end}` });
  }
  return slots;
}

const timeSlots = generateTimeSlots();

// Booking storage: { gameId: { date: { slotId: { booked: boolean, bookingId, customerName, customerPhone } } } }
const bookings = {};

// Initialize bookings structure
games.forEach(game => {
  bookings[game.id] = {};
  // Initialize next 7 days
  for (let i = 0; i < 7; i++) {
    const date = new Date();
    date.setDate(date.getDate() + i);
    const dateStr = date.toISOString().split('T')[0];
    bookings[game.id][dateStr] = {};
    timeSlots.forEach(slot => {
      bookings[game.id][dateStr][slot.id] = { booked: false };
    });
  }
});

// Admin password (in production, use proper auth)
const ADMIN_PASSWORD = 'playverse2024';

// API Routes
app.get('/api/games', (req, res) => {
  res.json(games);
});

app.get('/api/games/:id', (req, res) => {
  const game = games.find(g => g.id === req.params.id);
  if (!game) return res.status(404).json({ error: 'Game not found' });
  res.json(game);
});

app.get('/api/slots', (req, res) => {
  res.json(timeSlots);
});

app.get('/api/bookings/:gameId/:date', (req, res) => {
  const { gameId, date } = req.params;
  if (!bookings[gameId] || !bookings[gameId][date]) {
    return res.status(404).json({ error: 'No bookings found' });
  }
  res.json(bookings[gameId][date]);
});

// Book a slot
app.post('/api/book', (req, res) => {
  const { gameId, date, slotId, customerName, customerPhone } = req.body;

  if (!bookings[gameId] || !bookings[gameId][date] || !bookings[gameId][date][slotId]) {
    return res.status(400).json({ error: 'Invalid slot' });
  }

  if (bookings[gameId][date][slotId].booked) {
    return res.status(400).json({ error: 'Slot already booked' });
  }

  const bookingId = uuidv4().slice(0, 8).toUpperCase();
  bookings[gameId][date][slotId] = {
    booked: true,
    bookingId,
    customerName,
    customerPhone,
    bookedAt: new Date().toISOString()
  };

  // Notify all connected clients about the booking
  io.emit('slotBooked', {
    gameId,
    date,
    slotId,
    bookingId,
    customerName,
    message: `New booking: ${customerName} booked ${gameId} on ${date} at ${slotId}`
  });

  // Also notify admin specifically
  io.emit('adminNotification', {
    type: 'new_booking',
    gameId,
    date,
    slotId,
    bookingId,
    customerName,
    customerPhone,
    timestamp: new Date().toISOString()
  });

  res.json({ success: true, bookingId, message: 'Slot booked successfully!' });
});

// Cancel booking (admin only)
app.delete('/api/bookings/:gameId/:date/:slotId', (req, res) => {
  const { gameId, date, slotId } = req.params;
  const { password } = req.body;

  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!bookings[gameId] || !bookings[gameId][date] || !bookings[gameId][date][slotId]) {
    return res.status(404).json({ error: 'Booking not found' });
  }

  bookings[gameId][date][slotId] = { booked: false };

  io.emit('slotCancelled', { gameId, date, slotId });
  io.emit('adminNotification', {
    type: 'booking_cancelled',
    gameId,
    date,
    slotId,
    timestamp: new Date().toISOString()
  });

  res.json({ success: true, message: 'Booking cancelled' });
});

// Admin: Get all bookings for a date
app.get('/api/admin/bookings/:date', (req, res) => {
  const { date } = req.params;
  const { password } = req.query;

  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const allBookings = {};
  games.forEach(game => {
    if (bookings[game.id] && bookings[game.id][date]) {
      allBookings[game.id] = bookings[game.id][date];
    }
  });

  res.json({ date, games, bookings: allBookings });
});

// Serve frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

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

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`The Playverse server running on http://localhost:${PORT}`);
});