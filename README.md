# The Playverse - Gaming Zone Website

A modern, full-featured gaming zone booking website for **The Playverse** in Hyderabad.

## Features

- 🎮 **Games Catalog** - Browse PS5, Xbox Series X, Gaming PCs, VR, Sim Racing
- 📅 **Real-time Slot Booking** - Green = Available, Red = Booked, Yellow = Selected
- 🔔 **Live Notifications** - Instant alerts when slots are booked/cancelled
- 👨‍💼 **Admin Panel** - Manage bookings, view stats, cancel reservations
- 📱 **Fully Responsive** - Works on mobile, tablet, desktop
- 🎨 **Gaming-themed Design** - Dark mode, neon accents, smooth animations

## Project Structure

```
theplayverse/
├── public/
│   ├── index.html          # Main website
│   ├── admin.html          # Admin panel
│   ├── css/
│   │   └── styles.css      # Complete styling
│   └── js/
│       ├── app.js          # Main app logic
│       └── admin.js        # Admin panel logic
├── server/
│   └── index.js            # Node.js + Express + Socket.io server
├── server_python.py        # Python alternative server
├── package.json            # Node.js dependencies
└── README.md
```

## Quick Start

### Option 1: Python Server (No Node.js Required)

```bash
cd theplayverse

# Install websockets for real-time features (optional but recommended)
pip install websockets

# Run the server
python3 server_python.py
```

Server runs at:
- **Website**: http://localhost:3000
- **Admin Panel**: http://localhost:3000/admin.html
- **WebSocket**: ws://localhost:3001
- **Admin Password**: `playverse2024`

### Option 2: Node.js Server (Full Features)

```bash
cd theplayverse

# Install dependencies
npm install

# Run the server
npm start
```

Server runs at:
- **Website**: http://localhost:3000
- **Admin Panel**: http://localhost:3000/admin.html
- **Admin Password**: `playverse2024`

## Usage

### For Customers

1. **Browse Games** - Visit the Games section to see all gaming stations
2. **Book a Slot** - Click "Book Now" or go to Book Slot section
3. **3-Step Booking**:
   - Step 1: Choose your game
   - Step 2: Pick date & time (Green = Available, Red = Booked)
   - Step 3: Enter name & phone number
4. **Get Booking ID** - Show this at the counter

### For Admins

1. Open http://localhost:3000/admin.html
2. Enter password: `playverse2024`
3. View real-time bookings for any date
4. See stats: Total slots, Booked, Available, Revenue
5. Cancel bookings if needed

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/games` | List all games |
| GET | `/api/games/:id` | Get game details |
| GET | `/api/slots` | Get time slots |
| GET | `/api/bookings/:gameId/:date` | Get bookings for game/date |
| POST | `/api/book` | Book a slot |
| DELETE | `/api/bookings/:gameId/:date/:slotId` | Cancel booking (admin) |
| GET | `/api/admin/bookings/:date?password=` | Admin: all bookings for date |

## Booking Data Structure

```json
{
  "gameId": "ps5-1",
  "date": "2024-12-31",
  "slotId": "slot-14",
  "customerName": "John Doe",
  "customerPhone": "+91 98765 43210",
  "bookingId": "A1B2C3D4",
  "bookedAt": "2024-12-31T10:30:00.000Z"
}
```

## Tech Stack

### Frontend
- Vanilla HTML/CSS/JS (no frameworks)
- CSS Custom Properties for theming
- Orbitron + Rajdhani fonts (Google Fonts)
- Native WebSocket API + Socket.io fallback

### Backend (Node.js)
- Express.js
- Socket.io for real-time
- CORS enabled
- UUID for booking IDs

### Backend (Python)
- http.server + socketserver
- websockets library (optional)
- Threading for WebSocket server
- Standard library only (mostly)

## Customization

### Add/Modify Games
Edit the `games` array in:
- `server/index.js` (Node.js)
- `server_python.py` (Python)

### Change Time Slots
Modify `generateTimeSlots()` / `generate_time_slots()` function

### Update Admin Password
Change `ADMIN_PASSWORD` constant in both server files

### Styling
Modify CSS custom properties in `public/css/styles.css`:
```css
:root {
  --accent-primary: #00d4aa;    /* Main brand color */
  --accent-secondary: #ff6b35;  /* Secondary accent */
  --green: #00d4aa;             /* Available slots */
  --red: #ff4757;               /* Booked slots */
}
```

## Deployment Notes

1. **Use a real database** (PostgreSQL, MongoDB) instead of in-memory storage
2. **Add authentication** (JWT, sessions) for admin panel
3. **Enable HTTPS** in production
4. **Add rate limiting** on booking endpoints
5. **Use environment variables** for config
6. **Set up proper logging** and monitoring

## Browser Support

- Chrome 80+
- Firefox 75+
- Safari 14+
- Edge 80+

## License

MIT License - Feel free to use for your gaming zone!

---

**The Playverse** - Hyderabad's Ultimate Gaming Destination 🎮