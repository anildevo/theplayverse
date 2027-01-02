#!/usr/bin/env python3
"""
The Playverse - Render.com Compatible Server
Single-port HTTP server with SQLite (no separate WebSocket port)
Now includes Admin PWA at /admin
"""

import http.server
import socketserver
import json
import uuid
import threading
import time
import sqlite3
import os
import sys
from datetime import datetime, timedelta
from urllib.parse import urlparse, parse_qs

PORT = int(os.environ.get("PORT", 3000))
PUBLIC_DIR = os.path.join(os.path.dirname(__file__), 'public')


def resolve_db_path(preferred):
    """Use the given path if its directory is writable, else fall back to a local file."""
    directory = os.path.dirname(preferred) or "."
    try:
        os.makedirs(directory, exist_ok=True)
        if os.access(directory, os.W_OK):
            return preferred
    except OSError:
        pass
    fallback = os.path.join(os.path.dirname(os.path.abspath(__file__)), "playverse.db")
    print(f"DB_PATH {preferred} is not writable, falling back to {fallback}")
    return fallback


DB_PATH = resolve_db_path(os.environ.get("DB_PATH", os.path.join(os.path.dirname(__file__), 'playverse.db')))

UPI_CONFIG = {
    "merchant_upi_id": os.environ.get("UPI_ID", "9642525021-2@ybl"),
    "merchant_name": "The Playverse Gaming Zone",
    "advance_percentage": 20,
    "currency": "INR"
}

ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "playverse2024")

# ========================================
# OPERATING HOURS CONFIGURATION (IPUDU Timings)
# Monday-Friday: 6 PM - 1 AM (18:00 - 01:00)
# Saturday-Sunday: 10 AM - 3 AM (10:00 - 03:00)
# ========================================
DEFAULT_OPERATING_HOURS = {
    "monday": {"open": "18:00", "close": "01:00", "enabled": True},
    "tuesday": {"open": "18:00", "close": "01:00", "enabled": True},
    "wednesday": {"open": "18:00", "close": "01:00", "enabled": True},
    "thursday": {"open": "18:00", "close": "01:00", "enabled": True},
    "friday": {"open": "18:00", "close": "01:00", "enabled": True},
    "saturday": {"open": "10:00", "close": "03:00", "enabled": True},
    "sunday": {"open": "10:00", "close": "03:00", "enabled": True}
}

# ========================================
# DATABASE SETUP
# ========================================
def get_db_connection():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn

def init_database():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS games (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
            description TEXT, image TEXT, slots INTEGER DEFAULT 1,
            price_per_hour INTEGER DEFAULT 100, features TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS time_slots (
            id TEXT PRIMARY KEY, start_time TEXT NOT NULL,
            end_time TEXT NOT NULL, label TEXT NOT NULL
        )
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS operating_hours (
            day TEXT PRIMARY KEY, open_time TEXT NOT NULL,
            close_time TEXT NOT NULL, enabled INTEGER DEFAULT 1,
            is_default INTEGER DEFAULT 1,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            booking_id TEXT UNIQUE NOT NULL, game_id TEXT NOT NULL,
            date TEXT NOT NULL, slot_id TEXT NOT NULL,
            customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL,
            customer_email TEXT, full_amount INTEGER NOT NULL,
            advance_amount INTEGER NOT NULL, payment_status TEXT DEFAULT 'pending',
            upi_qr_string TEXT, booked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            payment_confirmed_at TIMESTAMP, payment_verified_at TIMESTAMP,
            payment_verified_by TEXT,
            FOREIGN KEY (game_id) REFERENCES games (id),
            FOREIGN KEY (slot_id) REFERENCES time_slots (id)
        )
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS walkin_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT UNIQUE NOT NULL,
            customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL,
            console_number INTEGER NOT NULL, game_id TEXT,
            entry_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            exit_time TIMESTAMP, duration_seconds INTEGER,
            is_active INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_bookings_game_date ON bookings(game_id, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_bookings_booking_id ON bookings(booking_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON bookings(payment_status)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_walkin_date ON walkin_sessions(entry_time)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_walkin_session_id ON walkin_sessions(session_id)")
    conn.commit()
    conn.close()
    print(f"Database initialized at: {DB_PATH}")

def seed_initial_data():
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) as count FROM games")
    if cursor.fetchone()['count'] > 0:
        conn.close()
        return
    print("Seeding initial data...")
    games = [
        ('ps5-1', 'PlayStation 5', 'Console', 'Latest PS5 with DualSense controller. 4K gaming, ray tracing, ultra-fast SSD.', 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&h=300&fit=crop', 4, 150, json.dumps(['4K Gaming', 'Ray Tracing', 'DualSense Controller', 'PS Plus Games'])),
        ('ps5-2', 'PlayStation 5 Digital', 'Console', 'PS5 Digital Edition - all digital games library.', 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&h=300&fit=crop', 3, 120, json.dumps(['4K Gaming', 'Digital Library', 'DualSense Controller'])),
        ('xbox-1', 'Xbox Series X', 'Console', 'Most powerful Xbox ever. 12 teraflops, 4K@120fps, Game Pass Ultimate.', 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?w=400&h=300&fit=crop', 3, 150, json.dumps(['4K@120fps', 'Game Pass Ultimate', 'Quick Resume', 'Backward Compatibility'])),
        ('xbox-2', 'Xbox Series S', 'Console', 'Next-gen performance in the smallest Xbox ever.', 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?w=400&h=300&fit=crop', 4, 100, json.dumps(['1440p@120fps', 'Game Pass', 'Compact Design', 'Digital Only'])),
        ('pc-1', 'Gaming PC - RTX 4080', 'PC', 'High-end gaming PC with RTX 4080, i7-13700K, 32GB RAM.', 'https://images.unsplash.com/photo-1587202372775-e229f172b9d6?w=400&h=300&fit=crop', 2, 200, json.dumps(['RTX 4080', 'i7-13700K', '32GB DDR5', '1TB NVMe', '4K Ultra'])),
        ('pc-2', 'Gaming PC - RTX 4070', 'PC', 'Mid-range beast with RTX 4070, i5-13600K, 16GB RAM.', 'https://images.unsplash.com/photo-1587202372775-e229f172b9d6?w=400&h=300&fit=crop', 3, 150, json.dumps(['RTX 4070', 'i5-13600K', '16GB DDR5', '512GB NVMe', '1440p Ultra'])),
        ('vr-1', 'Meta Quest 3 VR', 'VR', 'Mixed reality headset with full color passthrough.', 'https://images.unsplash.com/photo-1635093841227-651517397e8d?w=400&h=300&fit=crop', 2, 180, json.dumps(['Mixed Reality', 'Full Color Passthrough', 'Touch Plus Controllers', 'Wireless'])),
        ('racing-1', 'Sim Racing Rig', 'Sim Racing', 'Professional sim racing setup with force feedback wheel.', 'https://images.unsplash.com/photo-1558618047-3c8c76ca7d13?w=400&h=300&fit=crop', 1, 250, json.dumps(['Direct Drive Wheel', 'Load Cell Pedals', 'Triple Monitor', 'Motion Platform']))
    ]
    for game in games:
        cursor.execute("""INSERT OR REPLACE INTO games (id, name, category, description, image, slots, price_per_hour, features) VALUES (?, ?, ?, ?, ?, ?, ?, ?)""", game)

    # Seed operating hours (IPUDU timings - non-deletable defaults)
    for day, hours in DEFAULT_OPERATING_HOURS.items():
        cursor.execute("""
            INSERT OR IGNORE INTO operating_hours (day, open_time, close_time, enabled, is_default)
            VALUES (?, ?, ?, ?, ?)
        """, (day, hours["open"], hours["close"], 1 if hours["enabled"] else 0, 1))

    conn.commit()
    conn.close()
    print("Initial data seeded!")

init_database()
seed_initial_data()

# ========================================
# HELPER FUNCTIONS
# ========================================
def calculate_advance_amount(price_per_hour):
    return int(price_per_hour * UPI_CONFIG["advance_percentage"] / 100)

def generate_upi_qr_string(game_id, date, slot_id, booking_id, amount):
    upi_id = UPI_CONFIG["merchant_upi_id"]
    name = UPI_CONFIG["merchant_name"]
    note = f"Playverse-{booking_id}-{game_id}-{date}-{slot_id}"
    return f"upi://pay?pa={upi_id}&pn={name}&am={amount}&cu={UPI_CONFIG['currency']}&tn={note}&tr={booking_id}"

# ========================================
# OPERATING HOURS HELPER FUNCTIONS
# ========================================
def get_day_name(date_str):
    """Get day name from date string (YYYY-MM-DD)"""
    try:
        dt = datetime.strptime(date_str, "%Y-%m-%d")
        return dt.strftime("%A").lower()
    except:
        return "monday"

def get_operating_hours():
    """Get operating hours from database"""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM operating_hours ORDER BY day")
    hours = {}
    for row in cursor.fetchall():
        hours[row['day']] = {
            'open': row['open_time'],
            'close': row['close_time'],
            'enabled': bool(row['enabled']),
            'is_default': bool(row['is_default'])
        }
    conn.close()
    # Return defaults if no data
    if not hours:
        return DEFAULT_OPERATING_HOURS
    return hours

def get_time_slots_for_date(date_str):
    """Generate time slots for a specific date based on operating hours"""
    day = get_day_name(date_str)
    hours = get_operating_hours()
    day_hours = hours.get(day, DEFAULT_OPERATING_HOURS.get(day, {"open": "10:00", "close": "22:00", "enabled": True}))

    if not day_hours.get('enabled', True):
        return []

    open_time = day_hours['open']
    close_time = day_hours['close']

    # Parse times
    open_hour = int(open_time.split(':')[0])
    open_min = int(open_time.split(':')[1])
    close_hour = int(close_time.split(':')[0])
    close_min = int(close_time.split(':')[1])

    slots = []

    # Handle overnight hours (e.g., 18:00 - 01:00 or 22:00 - 03:00)
    if close_hour <= open_hour or (close_hour == open_hour and close_min <= open_min):
        # Overnight: open today, close next day
        # First part: open_hour to 24:00
        for hour in range(open_hour, 24):
            start = f"{hour:02d}:00"
            end = f"{hour + 1:02d}:00" if hour < 23 else "00:00"
            slot_id = f"slot-{date_str}-{hour}"
            slots.append({'id': slot_id, 'start_time': start, 'end_time': end, 'label': f"{start} - {end}"})
        # Second part: 00:00 to close_hour
        for hour in range(0, close_hour):
            start = f"{hour:02d}:00"
            end = f"{hour + 1:02d}:00"
            slot_id = f"slot-{date_str}-{hour + 24}"
            slots.append({'id': slot_id, 'start_time': start, 'end_time': end, 'label': f"{start} - {end}"})
        # Handle close_min if not 00
        if close_min > 0 and close_hour < 24:
            start = f"{close_hour:02d}:00"
            end = f"{close_hour:02d}:{close_min:02d}"
            slot_id = f"slot-{date_str}-{close_hour + 24}"
            slots.append({'id': slot_id, 'start_time': start, 'end_time': end, 'label': f"{start} - {end}"})
    else:
        # Same day: open_hour to close_hour
        for hour in range(open_hour, close_hour):
            start = f"{hour:02d}:00"
            end = f"{hour + 1:02d}:00"
            slot_id = f"slot-{date_str}-{hour}"
            slots.append({'id': slot_id, 'start_time': start, 'end_time': end, 'label': f"{start} - {end}"})
        # Handle partial hour at close
        if close_min > 0:
            start = f"{close_hour:02d}:00"
            end = f"{close_hour:02d}:{close_min:02d}"
            slot_id = f"slot-{date_str}-{close_hour}"
            slots.append({'id': slot_id, 'start_time': start, 'end_time': end, 'label': f"{start} - {end}"})

    return slots

def row_to_game(row):
    return {'id': row['id'], 'name': row['name'], 'category': row['category'],
            'description': row['description'], 'image': row['image'],
            'slots': row['slots'], 'pricePerHour': row['price_per_hour'],
            'features': json.loads(row['features']) if row['features'] else []}

def row_to_booking(row):
    return {'booked': True, 'bookingId': row['booking_id'],
            'customerName': row['customer_name'], 'customerPhone': row['customer_phone'],
            'customerEmail': row['customer_email'], 'fullAmount': row['full_amount'],
            'advanceAmount': row['advance_amount'], 'paymentStatus': row['payment_status'],
            'upiQrString': row['upi_qr_string'], 'bookedAt': row['booked_at'],
            'paymentConfirmedAt': row['payment_confirmed_at'],
            'paymentVerifiedAt': row['payment_verified_at'],
            'paymentVerifiedBy': row['payment_verified_by']}

# ========================================
# HTTP REQUEST HANDLER
# ========================================
class PlayverseHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)

        # Admin PWA routes - serve at /admin/
        if path == "/admin" or path == "/admin/":
            self.path = "/admin/index.html"
            return super().do_GET()
        if path.startswith("/admin/") and not path.startswith("/api/"):
            # Serve static files from /admin/ directory
            return super().do_GET()

        # Existing API routes
        if path == "/api/games":
            self.send_json(self.get_all_games())
            return
        if path.startswith("/api/games/") and len(path.split("/")) == 4:
            game = self.get_game(path.split("/")[-1])
            self.send_json(game) if game else self.send_error(404, "Game not found")
            return
        if path == "/api/slots":
            self.send_json(self.get_time_slots())
            return
        if path.startswith("/api/slots/"):
            # Get slots for specific date: /api/slots/2024-12-31
            date = path.split("/")[-1]
            self.send_json(self.get_time_slots_for_date(date))
            return
        if path == "/api/operating-hours":
            self.send_json(self.get_operating_hours())
            return
        if path.startswith("/api/bookings/"):
            parts = path.split("/")
            if len(parts) == 5:
                game_id, date = parts[3], parts[4]
                self.send_json(self.get_bookings(game_id, date))
            return
        if path.startswith("/api/admin/bookings/"):
            date = path.split("/")[-1]
            if query.get("password", [""])[0] != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return
            all_bookings = {}
            for game in self.get_all_games():
                bookings = self.get_bookings(game['id'], date)
                if bookings: all_bookings[game['id']] = bookings
            self.send_json({"date": date, "games": self.get_all_games(), "bookings": all_bookings})
            return
        # Walk-in sessions API (admin only)
        if path.startswith("/api/admin/walkins/") and len(path.split("/")) == 4:
            if query.get("password", [""])[0] != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return
            date = path.split("/")[-1]
            self.send_json(self.get_walkin_sessions(date))
            return
        if path == "/api/admin/walkins":
            if query.get("password", [""])[0] != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return
            self.send_json(self.get_all_walkin_sessions())
            return
        if path == "/health":
            self.send_json({"status": "ok", "timestamp": datetime.now().isoformat()})
            return

        # SPA fallback for main site
        if path == "/" or path == "":
            self.path = "/index.html"
        elif not path.startswith("/api/") and not path.startswith("/admin/") and "." not in path.split("/")[-1]:
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"
        try: data = json.loads(body)
        except: data = {}

        if path == "/api/book":
            self.handle_booking(data)
            return
        if path == "/api/admin/games":
            if data.get("password") != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized"); return
            game_data = data.get("game", {})
            if not game_data.get("name"):
                self.send_json({"error": "Game name required"}, status=400); return
            game_id = game_data.get("id") or game_data["name"].lower().replace(" ", "-").replace(".", "")
            base_id = game_id
            counter = 1
            while self.get_game(game_id):
                game_id = f"{base_id}-{counter}"; counter += 1
            new_game = {'id': game_id, 'name': game_data["name"],
                        'category': game_data.get("category", "Other"),
                        'description': game_data.get("description", ""),
                        'image': game_data.get("image", "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400&h=300&fit=crop"),
                        'slots': int(game_data.get("slots", 1)),
                        'price_per_hour': int(game_data.get("pricePerHour", 100)),
                        'features': game_data.get("features", [])}
            self.create_game(new_game)
            self.send_json({"success": True, "game": row_to_game(new_game)})
            return
        if path == "/api/payment/verify":
            booking_id = data.get("bookingId")
            if not booking_id: self.send_json({"error": "Booking ID required"}, status=400); return
            booking = self.get_booking_by_id(booking_id)
            if not booking: self.send_json({"error": "Booking not found"}, status=404); return
            if booking.get("payment_status") == "verified":
                self.send_json({"success": True, "message": "Payment already verified", "status": "verified"}); return
            self.update_booking_payment_status(booking_id, "paid", payment_confirmed_at=datetime.now().isoformat())
            self.send_json({"success": True, "message": "Payment confirmation received! Admin will verify shortly.", "status": "paid"})
            return
        # Walk-in session API
        if path == "/api/admin/walkins":
            if data.get("password") != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized"); return
            customer_name = data.get("customerName")
            customer_phone = data.get("customerPhone")
            console_number = data.get("consoleNumber")
            game_id = data.get("gameId")
            if not all([customer_name, customer_phone, console_number]):
                self.send_json({"error": "Missing required fields"}, status=400); return
            session = self.create_walkin_session(customer_name, customer_phone, console_number, game_id)
            self.send_json({"success": True, "session": session})
            return
        self.send_error(404, "Not found")

    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path
        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"
        try: data = json.loads(body)
        except: data = {}

        if path.startswith("/api/admin/games/") and len(path.split("/")) == 5:
            if data.get("password") != ADMIN_PASSWORD: self.send_error(401, "Unauthorized"); return
            game_id = path.split("/")[-1]
            if not self.get_game(game_id): self.send_error(404, "Game not found"); return
            game_data = data.get("game", {})
            updates = {}
            for k in ['name', 'category', 'description', 'image']:
                if k in game_data: updates[k] = game_data[k]
            for k in ['slots', 'price_per_hour']:
                gk = k.replace('_', 'PerHour') if k == 'price_per_hour' else k
                if gk in game_data: updates[k] = int(game_data[gk])
            if 'features' in game_data: updates['features'] = json.dumps(game_data['features'])
            updates['updated_at'] = datetime.now().isoformat()
            self.update_game(game_id, updates)
            self.send_json({"success": True, "game": self.get_game(game_id)})
            return
        if path == "/api/admin/payment/verify":
            if data.get("password") != ADMIN_PASSWORD: self.send_error(401, "Unauthorized"); return
            booking_id, action = data.get("bookingId"), data.get("action")
            if not booking_id or not action: self.send_json({"error": "Booking ID and action required"}, status=400); return
            booking = self.get_booking_by_id(booking_id)
            if not booking: self.send_json({"error": "Booking not found"}, status=404); return
            if action == "verify":
                self.update_booking_payment_status(booking_id, "verified", payment_verified_at=datetime.now().isoformat(), payment_verified_by="admin")
                self.send_json({"success": True, "message": "Payment verified by admin! Booking confirmed.", "status": "verified"})
            elif action == "reject":
                self.update_booking_payment_status(booking_id, "failed", payment_rejected_at=datetime.now().isoformat())
                self.cancel_booking_internal(booking['game_id'], booking['date'], booking['slot_id'])
                self.send_json({"success": True, "message": "Payment rejected by admin. Slot released.", "status": "failed"})
            else: self.send_json({"error": "Invalid action"}, status=400)
            return
        if path == "/api/admin/operating-hours":
            if data.get("password") != ADMIN_PASSWORD: self.send_error(401, "Unauthorized"); return
            day = data.get("day")
            open_time = data.get("open_time")
            close_time = data.get("close_time")
            enabled = data.get("enabled", True)
            if not day or not open_time or not close_time:
                self.send_json({"error": "Day, open_time, and close_time required"}, status=400); return
            # Check if it's a default day (prevent deletion/disabling of default config)
            conn = get_db_connection(); cursor = conn.cursor()
            cursor.execute("SELECT is_default FROM operating_hours WHERE day = ?", (day,))
            row = cursor.fetchone()
            conn.close()
            if row and row['is_default']:
                # Default days cannot be disabled
                if not enabled:
                    self.send_json({"error": "Cannot disable default operating hours"}, status=400); return
                # But they CAN be updated (admin can edit timings)
                # Keep is_default = 1 to preserve the fact it's a default day
            self.update_operating_hours(day, open_time, close_time, enabled)
            self.send_json({"success": True, "message": f"Operating hours for {day} updated"})
            return
        # End walk-in session
        if path == "/api/admin/walkins/end":
            if data.get("password") != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized"); return
            session_id = data.get("sessionId")
            if not session_id:
                self.send_json({"error": "Session ID required"}, status=400); return
            if self.end_walkin_session(session_id):
                self.send_json({"success": True, "message": "Session ended"})
            else:
                self.send_error(404, "Session not found")
            return
        self.send_error(404, "Not found")

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path
        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"
        try: data = json.loads(body)
        except: data = {}

        if path.startswith("/api/admin/games/") and len(path.split("/")) == 5:
            if data.get("password") != ADMIN_PASSWORD: self.send_error(401, "Unauthorized"); return
            game_id = path.split("/")[-1]
            if not self.get_game(game_id): self.send_error(404, "Game not found"); return
            self.delete_game(game_id)
            self.send_json({"success": True, "message": "Game deleted"})
            return
        if path.startswith("/api/bookings/"):
            parts = path.split("/")
            if len(parts) == 6:
                game_id, date, slot_id = parts[3], parts[4], parts[5]
                if data.get("password") != ADMIN_PASSWORD: self.send_error(401, "Unauthorized"); return
                if self.cancel_booking_internal(game_id, date, slot_id):
                    self.send_json({"success": True, "message": "Booking cancelled"})
                else: self.send_error(404, "Booking not found")
            return
        if path == "/api/admin/walkins/end":
            if data.get("password") != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized"); return
            session_id = data.get("sessionId")
            if not session_id:
                self.send_json({"error": "Session ID required"}, status=400); return
            if self.end_walkin_session(session_id):
                self.send_json({"success": True, "message": "Session ended"})
            else:
                self.send_error(404, "Session not found")
            return
        self.send_error(404, "Not found")

    # ========================================
    # DATABASE OPERATIONS
    # ========================================
    def get_all_games(self):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("SELECT * FROM games ORDER BY category, name")
        games = [row_to_game(row) for row in cursor.fetchall()]
        conn.close(); return games

    def get_game(self, game_id):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("SELECT * FROM games WHERE id = ?", (game_id,))
        row = cursor.fetchone(); conn.close()
        return row_to_game(row) if row else None

    def create_game(self, game):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("""INSERT INTO games (id, name, category, description, image, slots, price_per_hour, features) VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                       (game['id'], game['name'], game['category'], game['description'], game['image'], game['slots'], game['price_per_hour'], json.dumps(game['features'])))
        conn.commit(); conn.close()

    def update_game(self, game_id, updates):
        conn = get_db_connection(); cursor = conn.cursor()
        set_clause = ", ".join([f"{k} = ?" for k in updates.keys()])
        values = list(updates.values()) + [game_id]
        cursor.execute(f"UPDATE games SET {set_clause} WHERE id = ?", values)
        conn.commit(); conn.close()

    def delete_game(self, game_id):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("DELETE FROM bookings WHERE game_id = ?", (game_id,))
        cursor.execute("DELETE FROM games WHERE id = ?", (game_id,))
        conn.commit(); conn.close()

    def get_time_slots(self):
        # Return time slots for today by default
        today = datetime.now().strftime("%Y-%m-%d")
        return get_time_slots_for_date(today)

    def get_time_slots_for_date(self, date_str):
        """Get time slots for a specific date"""
        return get_time_slots_for_date(date_str)

    def get_operating_hours(self):
        """Get operating hours configuration"""
        hours = get_operating_hours()
        return {day: {"open": h["open"], "close": h["close"], "enabled": h["enabled"]} for day, h in hours.items()}

    def update_operating_hours(self, day, open_time, close_time, enabled=True):
        """Update operating hours for a day (admin only, but default days cannot be deleted)"""
        # Preserve is_default if it was already set
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("SELECT is_default FROM operating_hours WHERE day = ?", (day,))
        row = cursor.fetchone()
        is_default = row['is_default'] if row else 0
        cursor.execute("""
            INSERT OR REPLACE INTO operating_hours (day, open_time, close_time, enabled, is_default, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (day, open_time, close_time, 1 if enabled else 0, is_default, datetime.now().isoformat()))
        conn.commit(); conn.close()

    def get_bookings(self, game_id, date):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("SELECT * FROM bookings WHERE game_id = ? AND date = ? AND booked = 1", (game_id, date))
        bookings = {};
        for row in cursor.fetchall(): bookings[row['slot_id']] = row_to_booking(row)
        conn.close(); return bookings

    def get_booking_by_id(self, booking_id):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("SELECT * FROM bookings WHERE booking_id = ?", (booking_id,))
        row = cursor.fetchone(); conn.close()
        return dict(row) if row else None

    def handle_booking(self, data):
        game_id, date, slot_id = data.get("gameId"), data.get("date"), data.get("slotId")
        customer_name, customer_phone, customer_email = data.get("customerName"), data.get("customerPhone"), data.get("customerEmail", "")
        if not all([game_id, date, slot_id, customer_name, customer_phone]):
            self.send_json({"error": "Missing required fields"}, status=400); return
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("SELECT * FROM bookings WHERE game_id = ? AND date = ? AND slot_id = ? AND booked = 1", (game_id, date, slot_id))
        if cursor.fetchone(): conn.close(); self.send_json({"error": "Slot already booked"}, status=400); return
        game = self.get_game(game_id)
        if not game: conn.close(); self.send_json({"error": "Game not found"}, status=400); return
        full_amount = game['pricePerHour']
        advance_amount = calculate_advance_amount(full_amount)
        booking_id = str(uuid.uuid4())[:8].upper()
        upi_qr_string = generate_upi_qr_string(game_id, date, slot_id, booking_id, advance_amount)
        cursor.execute("""INSERT INTO bookings (booking_id, game_id, date, slot_id, customer_name, customer_phone, customer_email, full_amount, advance_amount, payment_status, upi_qr_string, booked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                       (booking_id, game_id, date, slot_id, customer_name, customer_phone, customer_email, full_amount, advance_amount, "pending", upi_qr_string, datetime.now().isoformat()))
        conn.commit(); conn.close()
        self.send_json({"success": True, "bookingId": booking_id, "message": "Slot booked successfully! Please pay 20% advance to confirm.", "advanceAmount": advance_amount, "upiQrString": upi_qr_string, "fullAmount": full_amount})

    def update_booking_payment_status(self, booking_id, status, **kwargs):
        conn = get_db_connection(); cursor = conn.cursor()
        updates = ["payment_status = ?"]; values = [status]
        for k, v in kwargs.items(): updates.append(f"{k} = ?"); values.append(v)
        values.append(booking_id)
        cursor.execute(f"UPDATE bookings SET {', '.join(updates)} WHERE booking_id = ?", values)
        conn.commit(); conn.close()

    def cancel_booking_internal(self, game_id, date, slot_id):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("UPDATE bookings SET booked = 0, payment_status = 'cancelled' WHERE game_id = ? AND date = ? AND slot_id = ?", (game_id, date, slot_id))
        affected = cursor.rowcount; conn.commit(); conn.close()
        return affected > 0

    # Walk-in session operations
    def create_walkin_session(self, customer_name, customer_phone, console_number, game_id):
        conn = get_db_connection(); cursor = conn.cursor()
        session_id = str(uuid.uuid4())[:8].upper()
        cursor.execute("""
            INSERT INTO walkin_sessions (session_id, customer_name, customer_phone, console_number, game_id, entry_time, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (session_id, customer_name, customer_phone, console_number, game_id, datetime.now().isoformat(), 1))
        conn.commit(); conn.close()
        return {
            'sessionId': session_id,
            'customerName': customer_name,
            'customerPhone': customer_phone,
            'consoleNumber': console_number,
            'gameId': game_id,
            'entryTime': datetime.now().isoformat(),
            'isActive': True
        }

    def get_walkin_sessions(self, date):
        conn = get_db_connection(); cursor = conn.cursor()
        # Get sessions for a specific date (by entry_time date)
        cursor.execute("""
            SELECT * FROM walkin_sessions
            WHERE date(entry_time) = date(?)
            ORDER BY entry_time DESC
        """, (date,))
        sessions = [dict(row) for row in cursor.fetchall()]
        conn.close()
        return sessions

    def get_all_walkin_sessions(self):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("SELECT * FROM walkin_sessions ORDER BY entry_time DESC LIMIT 100")
        sessions = [dict(row) for row in cursor.fetchall()]
        conn.close()
        return sessions

    def end_walkin_session(self, session_id):
        conn = get_db_connection(); cursor = conn.cursor()
        cursor.execute("""
            UPDATE walkin_sessions
            SET exit_time = ?, is_active = 0,
                duration_seconds = CAST(strftime('%s', ?) - strftime('%s', entry_time) AS INTEGER)
            WHERE session_id = ?
        """, (datetime.now().isoformat(), datetime.now().isoformat(), session_id))
        affected = cursor.rowcount
        conn.commit(); conn.close()
        return affected > 0

    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps(data, default=str).encode())

    def log_message(self, format, *args):
        pass


# ========================================
# MAIN
# ========================================
class ReusableThreadingTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    os.chdir(PUBLIC_DIR)
    with ReusableThreadingTCPServer(("0.0.0.0", PORT), PlayverseHandler) as httpd:
        print(f"\n{'='*50}")
        print(f"  The Playverse Server (Render Compatible)")
        print(f"{'='*50}")
        print(f"  HTTP Server: http://0.0.0.0:{PORT}")
        print(f"  Main Site:   http://0.0.0.0:{PORT}/")
        print(f"  Admin Panel: http://0.0.0.0:{PORT}/admin.html (legacy)")
        print(f"  Admin PWA:   http://0.0.0.0:{PORT}/admin/ (new)")
        print(f"  Password:    {ADMIN_PASSWORD}")
        print(f"  Database:    {DB_PATH}")
        print(f"{'='*50}\n")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down..."); httpd.shutdown()
