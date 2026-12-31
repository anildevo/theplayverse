#!/usr/bin/env python3
"""
The Playverse - Python Backend Server with SQLite Database
A production-ready version with persistent database storage.
Deployable to Render, Railway, Fly.io, or any Python hosting.

Requirements:
- Python 3.8+
- pip install websockets (for real-time features)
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

# Try to import websockets for real-time features
try:
    import asyncio
    import websockets
    HAS_WEBSOCKETS = True
except ImportError:
    HAS_WEBSOCKETS = False
    print("Note: 'websockets' module not installed. Real-time notifications disabled.")
    print("Install with: pip install websockets")

PORT = int(os.environ.get("PORT", 3000))
PUBLIC_DIR = os.path.join(os.path.dirname(__file__), 'public')
DB_PATH = os.environ.get("DB_PATH", os.path.join(os.path.dirname(__file__), 'playverse.db'))

# UPI Payment Configuration
UPI_CONFIG = {
    "merchant_upi_id": os.environ.get("UPI_ID", "theplayverse@upi"),
    "merchant_name": "The Playverse Gaming Zone",
    "advance_percentage": 20,
    "currency": "INR"
}

ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "playverse2024")

# ========================================
# DATABASE SETUP
# ========================================
def get_db_connection():
    """Get a database connection with row factory"""
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn

def init_database():
    """Initialize SQLite database with required tables"""
    conn = get_db_connection()
    cursor = conn.cursor()

    # Games table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS games (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            description TEXT,
            image TEXT,
            slots INTEGER DEFAULT 1,
            price_per_hour INTEGER DEFAULT 100,
            features TEXT,  -- JSON array
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # Time slots table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS time_slots (
            id TEXT PRIMARY KEY,
            start_time TEXT NOT NULL,
            end_time TEXT NOT NULL,
            label TEXT NOT NULL
        )
    """)

    # Bookings table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS bookings (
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
            payment_status TEXT DEFAULT 'pending',  -- pending, paid, verified, failed
            upi_qr_string TEXT,
            booked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            payment_confirmed_at TIMESTAMP,
            payment_verified_at TIMESTAMP,
            payment_verified_by TEXT,
            FOREIGN KEY (game_id) REFERENCES games (id),
            FOREIGN KEY (slot_id) REFERENCES time_slots (id)
        )
    """)

    # Create indexes for performance
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_bookings_game_date ON bookings(game_id, date)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_bookings_booking_id ON bookings(booking_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON bookings(payment_status)")

    conn.commit()
    conn.close()
    print(f"Database initialized at: {DB_PATH}")

def seed_initial_data():
    """Seed database with initial games and time slots if empty"""
    conn = get_db_connection()
    cursor = conn.cursor()

    # Check if games exist
    cursor.execute("SELECT COUNT(*) as count FROM games")
    if cursor.fetchone()['count'] > 0:
        conn.close()
        return

    print("Seeding initial data...")

    # Default games
    games = [
        {
            'id': 'ps5-1', 'name': 'PlayStation 5', 'category': 'Console',
            'description': 'Latest PS5 with DualSense controller. 4K gaming, ray tracing, ultra-fast SSD.',
            'image': 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&h=300&fit=crop',
            'slots': 4, 'price_per_hour': 150,
            'features': ['4K Gaming', 'Ray Tracing', 'DualSense Controller', 'PS Plus Games']
        },
        {
            'id': 'ps5-2', 'name': 'PlayStation 5 Digital', 'category': 'Console',
            'description': 'PS5 Digital Edition - all digital games library.',
            'image': 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=400&h=300&fit=crop',
            'slots': 3, 'price_per_hour': 120,
            'features': ['4K Gaming', 'Digital Library', 'DualSense Controller']
        },
        {
            'id': 'xbox-1', 'name': 'Xbox Series X', 'category': 'Console',
            'description': 'Most powerful Xbox ever. 12 teraflops, 4K@120fps, Game Pass Ultimate.',
            'image': 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?w=400&h=300&fit=crop',
            'slots': 3, 'price_per_hour': 150,
            'features': ['4K@120fps', 'Game Pass Ultimate', 'Quick Resume', 'Backward Compatibility']
        },
        {
            'id': 'xbox-2', 'name': 'Xbox Series S', 'category': 'Console',
            'description': 'Next-gen performance in the smallest Xbox ever.',
            'image': 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?w=400&h=300&fit=crop',
            'slots': 4, 'price_per_hour': 100,
            'features': ['1440p@120fps', 'Game Pass', 'Compact Design', 'Digital Only']
        },
        {
            'id': 'pc-1', 'name': 'Gaming PC - RTX 4080', 'category': 'PC',
            'description': 'High-end gaming PC with RTX 4080, i7-13700K, 32GB RAM.',
            'image': 'https://images.unsplash.com/photo-1587202372775-e229f172b9d6?w=400&h=300&fit=crop',
            'slots': 2, 'price_per_hour': 200,
            'features': ['RTX 4080', 'i7-13700K', '32GB DDR5', '1TB NVMe', '4K Ultra']
        },
        {
            'id': 'pc-2', 'name': 'Gaming PC - RTX 4070', 'category': 'PC',
            'description': 'Mid-range beast with RTX 4070, i5-13600K, 16GB RAM.',
            'image': 'https://images.unsplash.com/photo-1587202372775-e229f172b9d6?w=400&h=300&fit=crop',
            'slots': 3, 'price_per_hour': 150,
            'features': ['RTX 4070', 'i5-13600K', '16GB DDR5', '512GB NVMe', '1440p Ultra']
        },
        {
            'id': 'vr-1', 'name': 'Meta Quest 3 VR', 'category': 'VR',
            'description': 'Mixed reality headset with full color passthrough.',
            'image': 'https://images.unsplash.com/photo-1635093841227-651517397e8d?w=400&h=300&fit=crop',
            'slots': 2, 'price_per_hour': 180,
            'features': ['Mixed Reality', 'Full Color Passthrough', 'Touch Plus Controllers', 'Wireless']
        },
        {
            'id': 'racing-1', 'name': 'Sim Racing Rig', 'category': 'Sim Racing',
            'description': 'Professional sim racing setup with force feedback wheel.',
            'image': 'https://images.unsplash.com/photo-1558618047-3c8c76ca7d13?w=400&h=300&fit=crop',
            'slots': 1, 'price_per_hour': 250,
            'features': ['Direct Drive Wheel', 'Load Cell Pedals', 'Triple Monitor', 'Motion Platform']
        }
    ]

    for game in games:
        cursor.execute("""
            INSERT INTO games (id, name, category, description, image, slots, price_per_hour, features)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (game['id'], game['name'], game['category'], game['description'],
              game['image'], game['slots'], game['price_per_hour'], json.dumps(game['features'])))

    # Time slots (10 AM to 10 PM)
    for hour in range(10, 22):
        start = f"{hour:02d}:00"
        end = f"{hour + 1:02d}:00"
        cursor.execute("""
            INSERT INTO time_slots (id, start_time, end_time, label)
            VALUES (?, ?, ?, ?)
        """, (f"slot-{hour}", start, end, f"{start} - {end}"))

    conn.commit()
    conn.close()
    print("Initial data seeded successfully!")

# Initialize database on startup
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

def row_to_game(row):
    """Convert database row to game dict"""
    return {
        'id': row['id'],
        'name': row['name'],
        'category': row['category'],
        'description': row['description'],
        'image': row['image'],
        'slots': row['slots'],
        'pricePerHour': row['price_per_hour'],
        'features': json.loads(row['features']) if row['features'] else []
    }

def row_to_booking(row):
    """Convert database row to booking dict"""
    return {
        'booked': True,
        'bookingId': row['booking_id'],
        'customerName': row['customer_name'],
        'customerPhone': row['customer_phone'],
        'customerEmail': row['customer_email'],
        'fullAmount': row['full_amount'],
        'advanceAmount': row['advance_amount'],
        'paymentStatus': row['payment_status'],
        'upiQrString': row['upi_qr_string'],
        'bookedAt': row['booked_at'],
        'paymentConfirmedAt': row['payment_confirmed_at'],
        'paymentVerifiedAt': row['payment_verified_at'],
        'paymentVerifiedBy': row['payment_verified_by']
    }

# ========================================
# WEBSOCKET SERVER (if available)
# ========================================
ws_clients = set()
ws_event_loop = None

if HAS_WEBSOCKETS:
    async def ws_handler(websocket):
        ws_clients.add(websocket)
        try:
            async for message in websocket:
                data = json.loads(message)
                if data.get("type") == "joinAdmin" and data.get("password") == ADMIN_PASSWORD:
                    await websocket.send(json.dumps({"type": "adminAuth", "success": True}))
        except websockets.exceptions.ConnectionClosed:
            pass
        finally:
            ws_clients.discard(websocket)

    async def broadcast(message):
        if ws_clients:
            await asyncio.gather(*[client.send(json.dumps(message)) for client in ws_clients], return_exceptions=True)

    def start_ws_server():
        global ws_event_loop
        async def run_server():
            global ws_event_loop
            ws_event_loop = asyncio.get_running_loop()
            async with websockets.serve(ws_handler, "0.0.0.0", 3001):
                await asyncio.Future()  # Run forever
        asyncio.run(run_server())

    ws_thread = threading.Thread(target=start_ws_server, daemon=True)
    ws_thread.start()
    time.sleep(0.5)

    def notify_clients(event_type, data):
        message = {"type": event_type, **data}
        if ws_event_loop and not ws_event_loop.is_closed():
            asyncio.run_coroutine_threadsafe(broadcast(message), ws_event_loop)
else:
    def notify_clients(event_type, data):
        pass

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

        # API Routes
        if path == "/api/games":
            self.send_json(self.get_all_games())
            return

        if path.startswith("/api/games/") and len(path.split("/")) == 4:
            game_id = path.split("/")[-1]
            game = self.get_game(game_id)
            if game:
                self.send_json(game)
            else:
                self.send_error(404, "Game not found")
            return

        if path == "/api/slots":
            self.send_json(self.get_time_slots())
            return

        if path.startswith("/api/bookings/"):
            parts = path.split("/")
            if len(parts) == 5:
                game_id = parts[3]
                date = parts[4]
                bookings = self.get_bookings(game_id, date)
                self.send_json(bookings)
            return

        if path.startswith("/api/admin/bookings/"):
            date = path.split("/")[-1]
            password = query.get("password", [""])[0]
            if password != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return

            all_bookings = {}
            games = self.get_all_games()
            for game in games:
                bookings = self.get_bookings(game['id'], date)
                if bookings:
                    all_bookings[game['id']] = bookings

            self.send_json({"date": date, "games": games, "bookings": all_bookings})
            return

        # Serve static files or index.html for SPA routing
        if path == "/" or path == "":
            self.path = "/index.html"
        elif not path.startswith("/api/") and "." not in path.split("/")[-1]:
            # SPA fallback
            self.path = "/index.html"

        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"

        try:
            data = json.loads(body)
        except json.JSONDecodeError:
            data = {}

        if path == "/api/book":
            self.handle_booking(data)
            return

        # Admin games CRUD - CREATE
        if path == "/api/admin/games":
            password = data.get("password", "")
            if password != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return

            game_data = data.get("game", {})
            if not game_data.get("name"):
                self.send_json({"error": "Game name required"}, status=400)
                return

            game_id = game_data.get("id") or game_data["name"].lower().replace(" ", "-").replace(".", "")
            base_id = game_id
            counter = 1
            while self.get_game(game_id):
                game_id = f"{base_id}-{counter}"
                counter += 1

            new_game = {
                'id': game_id,
                'name': game_data["name"],
                'category': game_data.get("category", "Other"),
                'description': game_data.get("description", ""),
                'image': game_data.get("image", "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400&h=300&fit=crop"),
                'slots': int(game_data.get("slots", 1)),
                'price_per_hour': int(game_data.get("pricePerHour", 100)),
                'features': game_data.get("features", [])
            }

            self.create_game(new_game)
            notify_clients("gamesUpdated", {"action": "created", "game": new_game})
            self.send_json({"success": True, "game": new_game})
            return

        # Payment verification - Customer confirms payment
        if path == "/api/payment/verify":
            booking_id = data.get("bookingId")
            if not booking_id:
                self.send_json({"error": "Booking ID required"}, status=400)
                return

            booking = self.get_booking_by_id(booking_id)
            if not booking:
                self.send_json({"error": "Booking not found"}, status=404)
                return

            if booking.get("payment_status") == "verified":
                self.send_json({"success": True, "message": "Payment already verified", "status": "verified"})
                return

            self.update_booking_payment_status(booking_id, "paid", payment_confirmed_at=datetime.now().isoformat())
            notify_clients("paymentUpdate", {
                "bookingId": booking_id,
                "gameId": booking['game_id'],
                "date": booking['date'],
                "slotId": booking['slot_id'],
                "status": "paid",
                "customerName": booking['customer_name'],
                "advanceAmount": booking['advance_amount']
            })

            self.send_json({
                "success": True,
                "message": "Payment confirmation received! Admin will verify shortly.",
                "status": "paid"
            })
            return

        self.send_error(404, "Not found")

    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path

        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"

        try:
            data = json.loads(body)
        except json.JSONDecodeError:
            data = {}

        # Admin games CRUD - UPDATE
        if path.startswith("/api/admin/games/") and len(path.split("/")) == 5:
            password = data.get("password", "")
            if password != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return

            game_id = path.split("/")[-1]
            if not self.get_game(game_id):
                self.send_error(404, "Game not found")
                return

            game_data = data.get("game", {})
            updates = {}
            if "name" in game_data: updates['name'] = game_data["name"]
            if "category" in game_data: updates['category'] = game_data["category"]
            if "description" in game_data: updates['description'] = game_data["description"]
            if "image" in game_data: updates['image'] = game_data["image"]
            if "slots" in game_data: updates['slots'] = int(game_data["slots"])
            if "pricePerHour" in game_data: updates['price_per_hour'] = int(game_data["pricePerHour"])
            if "features" in game_data: updates['features'] = json.dumps(game_data["features"])

            updates['updated_at'] = datetime.now().isoformat()
            self.update_game(game_id, updates)

            updated_game = self.get_game(game_id)
            notify_clients("gamesUpdated", {"action": "updated", "game": updated_game})
            self.send_json({"success": True, "game": updated_game})
            return

        # Admin payment verification
        if path == "/api/admin/payment/verify":
            password = data.get("password", "")
            if password != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return

            booking_id = data.get("bookingId")
            action = data.get("action")  # "verify" or "reject"

            if not booking_id or not action:
                self.send_json({"error": "Booking ID and action required"}, status=400)
                return

            booking = self.get_booking_by_id(booking_id)
            if not booking:
                self.send_json({"error": "Booking not found"}, status=404)
                return

            if action == "verify":
                self.update_booking_payment_status(booking_id, "verified",
                    payment_verified_at=datetime.now().isoformat(), payment_verified_by="admin")
                status_msg = "verified"
                notify_msg = "Payment verified by admin! Booking confirmed."
            elif action == "reject":
                self.update_booking_payment_status(booking_id, "failed",
                    payment_rejected_at=datetime.now().isoformat())
                # Release the slot
                self.cancel_booking_internal(booking['game_id'], booking['date'], booking['slot_id'])
                status_msg = "failed"
                notify_msg = "Payment rejected by admin. Slot released."
            else:
                self.send_json({"error": "Invalid action"}, status=400)
                return

            notify_clients("paymentUpdate", {
                "bookingId": booking_id,
                "gameId": booking['game_id'],
                "date": booking['date'],
                "slotId": booking['slot_id'],
                "status": status_msg,
                "customerName": booking['customer_name'],
                "advanceAmount": booking['advance_amount']
            })

            self.send_json({"success": True, "message": notify_msg, "status": status_msg})
            return

        self.send_error(404, "Not found")

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path

        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"

        try:
            data = json.loads(body)
        except json.JSONDecodeError:
            data = {}

        # Admin games CRUD - DELETE
        if path.startswith("/api/admin/games/") and len(path.split("/")) == 5:
            password = data.get("password", "")
            if password != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return

            game_id = path.split("/")[-1]
            if not self.get_game(game_id):
                self.send_error(404, "Game not found")
                return

            self.delete_game(game_id)
            notify_clients("gamesUpdated", {"action": "deleted", "gameId": game_id})
            self.send_json({"success": True, "message": "Game deleted"})
            return

        # Booking cancellation (admin)
        if path.startswith("/api/bookings/"):
            parts = path.split("/")
            if len(parts) == 6:
                game_id = parts[3]
                date = parts[4]
                slot_id = parts[5]
                password = data.get("password", "")

                if password != ADMIN_PASSWORD:
                    self.send_error(401, "Unauthorized")
                    return

                if self.cancel_booking_internal(game_id, date, slot_id):
                    notify_clients("slotCancelled", {"gameId": game_id, "date": date, "slotId": slot_id})
                    notify_clients("adminNotification", {
                        "type": "booking_cancelled",
                        "gameId": game_id,
                        "date": date,
                        "slotId": slot_id,
                        "timestamp": datetime.now().isoformat()
                    })
                    self.send_json({"success": True, "message": "Booking cancelled"})
                else:
                    self.send_error(404, "Booking not found")
            return

        self.send_error(404, "Not found")

    # ========================================
    # DATABASE OPERATIONS
    # ========================================
    def get_all_games(self):
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM games ORDER BY category, name")
        games = [row_to_game(row) for row in cursor.fetchall()]
        conn.close()
        return games

    def get_game(self, game_id):
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM games WHERE id = ?", (game_id,))
        row = cursor.fetchone()
        conn.close()
        return row_to_game(row) if row else None

    def create_game(self, game):
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO games (id, name, category, description, image, slots, price_per_hour, features)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (game['id'], game['name'], game['category'], game['description'],
              game['image'], game['slots'], game['price_per_hour'], json.dumps(game['features'])))
        conn.commit()
        conn.close()

    def update_game(self, game_id, updates):
        conn = get_db_connection()
        cursor = conn.cursor()
        set_clause = ", ".join([f"{k} = ?" for k in updates.keys()])
        values = list(updates.values()) + [game_id]
        cursor.execute(f"UPDATE games SET {set_clause} WHERE id = ?", values)
        conn.commit()
        conn.close()

    def delete_game(self, game_id):
        conn = get_db_connection()
        cursor = conn.cursor()
        # Delete associated bookings first
        cursor.execute("DELETE FROM bookings WHERE game_id = ?", (game_id,))
        cursor.execute("DELETE FROM games WHERE id = ?", (game_id,))
        conn.commit()
        conn.close()

    def get_time_slots(self):
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM time_slots ORDER BY start_time")
        slots = [dict(row) for row in cursor.fetchall()]
        conn.close()
        return slots

    def get_bookings(self, game_id, date):
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            SELECT * FROM bookings
            WHERE game_id = ? AND date = ? AND booked = 1
            ORDER BY slot_id
        """, (game_id, date))
        bookings = {}
        for row in cursor.fetchall():
            bookings[row['slot_id']] = row_to_booking(row)
        conn.close()
        return bookings

    def get_booking_by_id(self, booking_id):
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM bookings WHERE booking_id = ?", (booking_id,))
        row = cursor.fetchone()
        conn.close()
        if row:
            booking = dict(row)
            booking['booked'] = True
            return booking
        return None

    def handle_booking(self, data):
        game_id = data.get("gameId")
        date = data.get("date")
        slot_id = data.get("slotId")
        customer_name = data.get("customerName")
        customer_phone = data.get("customerPhone")
        customer_email = data.get("customerEmail", "")

        if not all([game_id, date, slot_id, customer_name, customer_phone]):
            self.send_json({"error": "Missing required fields"}, status=400)
            return

        # Check if slot is available
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            SELECT * FROM bookings WHERE game_id = ? AND date = ? AND slot_id = ? AND booked = 1
        """, (game_id, date, slot_id))
        existing = cursor.fetchone()

        if existing:
            conn.close()
            self.send_json({"error": "Slot already booked"}, status=400)
            return

        # Get game for price
        game = self.get_game(game_id)
        if not game:
            conn.close()
            self.send_json({"error": "Game not found"}, status=400)
            return

        full_amount = game['pricePerHour']
        advance_amount = calculate_advance_amount(full_amount)
        booking_id = str(uuid.uuid4())[:8].upper()
        upi_qr_string = generate_upi_qr_string(game_id, date, slot_id, booking_id, advance_amount)

        cursor.execute("""
            INSERT INTO bookings (booking_id, game_id, date, slot_id, customer_name, customer_phone, customer_email,
                                  full_amount, advance_amount, payment_status, upi_qr_string, booked_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (booking_id, game_id, date, slot_id, customer_name, customer_phone, customer_email,
              full_amount, advance_amount, "pending", upi_qr_string, datetime.now().isoformat()))
        conn.commit()
        conn.close()

        notify_clients("slotBooked", {
            "gameId": game_id, "date": date, "slotId": slot_id,
            "bookingId": booking_id, "customerName": customer_name,
            "message": f"New booking: {customer_name} booked {game_id} on {date} at {slot_id}"
        })
        notify_clients("adminNotification", {
            "type": "new_booking", "gameId": game_id, "date": date, "slotId": slot_id,
            "bookingId": booking_id, "customerName": customer_name, "customerPhone": customer_phone,
            "advanceAmount": advance_amount, "timestamp": datetime.now().isoformat()
        })

        self.send_json({
            "success": True, "bookingId": booking_id,
            "message": "Slot booked successfully! Please pay 20% advance to confirm.",
            "advanceAmount": advance_amount, "upiQrString": upi_qr_string, "fullAmount": full_amount
        })

    def update_booking_payment_status(self, booking_id, status, **kwargs):
        conn = get_db_connection()
        cursor = conn.cursor()

        updates = ["payment_status = ?"]
        values = [status]

        for key, value in kwargs.items():
            updates.append(f"{key} = ?")
            values.append(value)

        values.append(booking_id)
        cursor.execute(f"UPDATE bookings SET {', '.join(updates)} WHERE booking_id = ?", values)
        conn.commit()
        conn.close()

    def cancel_booking_internal(self, game_id, date, slot_id):
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE bookings SET booked = 0, payment_status = 'cancelled'
            WHERE game_id = ? AND date = ? AND slot_id = ?
        """, (game_id, date, slot_id))
        affected = cursor.rowcount
        conn.commit()
        conn.close()
        return affected > 0

    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps(data, default=str).encode())

    def log_message(self, format, *args):
        # Suppress default log messages
        pass


# ========================================
# MAIN
# ========================================
if __name__ == "__main__":
    os.chdir(PUBLIC_DIR)

    with socketserver.TCPServer(("", PORT), PlayverseHandler) as httpd:
        print(f"\n{'='*50}")
        print(f"  The Playverse Server (SQLite)")
        print(f"{'='*50}")
        print(f"  HTTP Server: http://localhost:{PORT}")
        if HAS_WEBSOCKETS:
            print(f"  WebSocket:   ws://localhost:3001")
        print(f"  Admin Panel: http://localhost:{PORT}/admin.html")
        print(f"  Password:    {ADMIN_PASSWORD}")
        print(f"  Database:    {DB_PATH}")
        print(f"{'='*50}\n")

        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down...")
            httpd.shutdown()