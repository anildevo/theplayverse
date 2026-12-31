#!/usr/bin/env python3
"""
The Playverse - Python Backend Server
A lightweight alternative to the Node.js server using Python's built-in libraries.
Requires: pip install websockets (for real-time features)
Or run without websockets for basic functionality.
"""

import http.server
import socketserver
import json
import uuid
import threading
import time
from datetime import datetime, timedelta
from urllib.parse import urlparse, parse_qs
import os
import sys

# Try to import websockets for real-time features
try:
    import asyncio
    import websockets
    HAS_WEBSOCKETS = True
except ImportError:
    HAS_WEBSOCKETS = False
    print("Note: 'websockets' module not installed. Real-time notifications disabled.")
    print("Install with: pip install websockets")

PORT = 3000
PUBLIC_DIR = os.path.join(os.path.dirname(__file__), 'public')
GAMES_FILE = os.path.join(os.path.dirname(__file__), 'games.json')
BOOKINGS_FILE = os.path.join(os.path.dirname(__file__), 'bookings.json')

# UPI Payment Configuration
UPI_CONFIG = {
    "merchant_upi_id": "9642525021-2@ybl",  # Replace with actual UPI ID
    "merchant_name": "The Playverse Gaming Zone",
    "advance_percentage": 20,  # 20% advance
    "currency": "INR"
}

# ========================================
# DATA STORE
# ========================================
def load_games():
    """Load games from JSON file"""
    try:
        with open(GAMES_FILE, 'r') as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return []

def save_games(games_list):
    """Save games to JSON file"""
    with open(GAMES_FILE, 'w') as f:
        json.dump(games_list, f, indent=2)

def load_bookings():
    """Load bookings from JSON file"""
    try:
        with open(BOOKINGS_FILE, 'r') as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {}

def save_bookings(bookings_dict):
    """Save bookings to JSON file"""
    # Convert any non-serializable objects
    serializable = {}
    for game_id, dates in bookings_dict.items():
        serializable[game_id] = {}
        for date, slots in dates.items():
            serializable[game_id][date] = {}
            for slot_id, booking in slots.items():
                serializable[game_id][date][slot_id] = booking
    with open(BOOKINGS_FILE, 'w') as f:
        json.dump(serializable, f, indent=2)

def calculate_advance_amount(price_per_hour):
    """Calculate 20% advance amount"""
    return int(price_per_hour * UPI_CONFIG["advance_percentage"] / 100)

def generate_upi_qr_string(game_id, date, slot_id, booking_id, amount):
    """Generate UPI payment string for QR code"""
    upi_id = UPI_CONFIG["merchant_upi_id"]
    name = UPI_CONFIG["merchant_name"]
    # Transaction note with booking reference for tracking
    note = f"Playverse-{booking_id}-{game_id}-{date}-{slot_id}"
    return f"upi://pay?pa={upi_id}&pn={name}&am={amount}&cu={UPI_CONFIG['currency']}&tn={note}&tr={booking_id}"

games = load_games()
# Load persisted bookings
bookings = load_bookings()

# Generate time slots (10 AM to 10 PM, 1-hour slots)
def generate_time_slots():
    slots = []
    for hour in range(10, 22):
        start = f"{hour:02d}:00"
        end = f"{hour + 1:02d}:00"
        slots.append({
            "id": f"slot-{hour}",
            "start": start,
            "end": end,
            "label": f"{start} - {end}"
        })
    return slots

time_slots = generate_time_slots()

ADMIN_PASSWORD = "playverse2024"

# Initialize bookings structure (merge with loaded bookings)
for game in games:
    if game["id"] not in bookings:
        bookings[game["id"]] = {}
    for i in range(7):
        date = datetime.now() + timedelta(days=i)
        date_str = date.strftime("%Y-%m-%d")
        if date_str not in bookings[game["id"]]:
            bookings[game["id"]][date_str] = {}
        for slot in time_slots:
            if slot["id"] not in bookings[game["id"]][date_str]:
                bookings[game["id"]][date_str][slot["id"]] = {"booked": False}

# WebSocket connections for real-time updates
ws_clients = set()
ws_event_loop = None

# ========================================
# WEBSOCKET SERVER (if available)
# ========================================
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
            async with websockets.serve(ws_handler, "localhost", 3001):
                await asyncio.Future()  # Run forever
        asyncio.run(run_server())

    ws_thread = threading.Thread(target=start_ws_server, daemon=True)
    ws_thread.start()

    # Give the WS server time to start
    time.sleep(0.5)

    def notify_clients(event_type, data):
        message = {"type": event_type, **data}
        # Schedule in the WebSocket event loop
        if ws_event_loop and not ws_event_loop.is_closed():
            asyncio.run_coroutine_threadsafe(broadcast(message), ws_event_loop)

else:
    def notify_clients(event_type, data):
        pass  # No-op if websockets not available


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
            self.send_json(games)
            return

        if path.startswith("/api/games/") and len(path.split("/")) == 4:
            game_id = path.split("/")[-1]
            game = next((g for g in games if g["id"] == game_id), None)
            if game:
                self.send_json(game)
            else:
                self.send_error(404, "Game not found")
            return

        if path == "/api/slots":
            self.send_json(time_slots)
            return

        if path.startswith("/api/bookings/"):
            parts = path.split("/")
            if len(parts) == 5:
                game_id = parts[3]
                date = parts[4]
                if game_id in bookings and date in bookings[game_id]:
                    self.send_json(bookings[game_id][date])
                else:
                    self.send_error(404, "No bookings found")
            return

        if path.startswith("/api/admin/bookings/"):
            date = path.split("/")[-1]
            password = query.get("password", [""])[0]
            if password != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return

            all_bookings = {}
            for game in games:
                if game["id"] in bookings and date in bookings[game["id"]]:
                    all_bookings[game["id"]] = bookings[game["id"]][date]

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
        if path == "/api/admin/games" and self.command == "POST":
            password = data.get("password", "")
            if password != ADMIN_PASSWORD:
                self.send_error(401, "Unauthorized")
                return

            # Create new game
            game_data = data.get("game", {})
            if not game_data.get("name"):
                self.send_json({"error": "Game name required"}, status=400)
                return

            # Generate ID from name if not provided
            game_id = game_data.get("id") or game_data["name"].lower().replace(" ", "-").replace(".", "")
            # Check if ID exists, if so append number
            base_id = game_id
            counter = 1
            while any(g["id"] == game_id for g in games):
                game_id = f"{base_id}-{counter}"
                counter += 1

            new_game = {
                "id": game_id,
                "name": game_data["name"],
                "category": game_data.get("category", "Other"),
                "description": game_data.get("description", ""),
                "image": game_data.get("image", "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=400&h=300&fit=crop"),
                "slots": int(game_data.get("slots", 1)),
                "pricePerHour": int(game_data.get("pricePerHour", 100)),
                "features": game_data.get("features", [])
            }

            games.append(new_game)
            save_games(games)
            self.reinitialize_bookings_for_game(new_game)
            notify_clients("gamesUpdated", {"action": "created", "game": new_game})
            self.send_json({"success": True, "game": new_game})
            return

        # Payment verification - Customer confirms payment
        if path == "/api/payment/verify":
            booking_id = data.get("bookingId")
            if not booking_id:
                self.send_json({"error": "Booking ID required"}, status=400)
                return

            # Find booking
            found_booking = None
            found_game_id = None
            found_date = None
            found_slot_id = None

            for g_id, dates in bookings.items():
                for d, slots in dates.items():
                    for s_id, booking in slots.items():
                        if booking.get("bookingId") == booking_id:
                            found_booking = booking
                            found_game_id = g_id
                            found_date = d
                            found_slot_id = s_id
                            break

            if not found_booking:
                self.send_json({"error": "Booking not found"}, status=404)
                return

            if found_booking.get("paymentStatus") == "verified":
                self.send_json({"success": True, "message": "Payment already verified", "status": "verified"})
                return

            # Mark as paid (customer says they paid)
            found_booking["paymentStatus"] = "paid"
            found_booking["paymentConfirmedAt"] = datetime.now().isoformat()
            save_bookings(bookings)

            notify_clients("paymentUpdate", {
                "bookingId": booking_id,
                "gameId": found_game_id,
                "date": found_date,
                "slotId": found_slot_id,
                "status": "paid",
                "customerName": found_booking.get("customerName"),
                "advanceAmount": found_booking.get("advanceAmount")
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
            game_idx = next((i for i, g in enumerate(games) if g["id"] == game_id), None)
            if game_idx is None:
                self.send_error(404, "Game not found")
                return

            game_data = data.get("game", {})
            games[game_idx].update({
                "name": game_data.get("name", games[game_idx]["name"]),
                "category": game_data.get("category", games[game_idx]["category"]),
                "description": game_data.get("description", games[game_idx]["description"]),
                "image": game_data.get("image", games[game_idx]["image"]),
                "slots": int(game_data.get("slots", games[game_idx]["slots"])),
                "pricePerHour": int(game_data.get("pricePerHour", games[game_idx]["pricePerHour"])),
                "features": game_data.get("features", games[game_idx]["features"])
            })
            save_games(games)
            self.reinitialize_bookings_for_game(games[game_idx])
            notify_clients("gamesUpdated", {"action": "updated", "game": games[game_idx]})
            self.send_json({"success": True, "game": games[game_idx]})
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
            game_idx = next((i for i, g in enumerate(games) if g["id"] == game_id), None)
            if game_idx is None:
                self.send_error(404, "Game not found")
                return

            deleted_game = games.pop(game_idx)
            save_games(games)
            # Remove bookings for this game
            if game_id in bookings:
                del bookings[game_id]
            notify_clients("gamesUpdated", {"action": "deleted", "gameId": game_id})
            self.send_json({"success": True, "message": "Game deleted"})
            return

        # Booking cancellation (existing)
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

                if game_id in bookings and date in bookings[game_id] and slot_id in bookings[game_id][date]:
                    bookings[game_id][date][slot_id] = {"booked": False}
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
            game_idx = next((i for i, g in enumerate(games) if g["id"] == game_id), None)
            if game_idx is None:
                self.send_error(404, "Game not found")
                return

            deleted_game = games.pop(game_idx)
            save_games(games)
            # Remove bookings for this game
            if game_id in bookings:
                del bookings[game_id]
            notify_clients("gamesUpdated", {"action": "deleted", "gameId": game_id})
            self.send_json({"success": True, "message": "Game deleted"})
            return

        # Booking cancellation (existing)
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

                if game_id in bookings and date in bookings[game_id] and slot_id in bookings[game_id][date]:
                    bookings[game_id][date][slot_id] = {"booked": False}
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

    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path

        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"

        try:
            data = json.loads(body)
        except json.JSONDecodeError:
            data = {}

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

            # Find booking
            found_booking = None
            found_game_id = None
            found_date = None
            found_slot_id = None

            for g_id, dates in bookings.items():
                for d, slots in dates.items():
                    for s_id, booking in slots.items():
                        if booking.get("bookingId") == booking_id:
                            found_booking = booking
                            found_game_id = g_id
                            found_date = d
                            found_slot_id = s_id
                            break

            if not found_booking:
                self.send_json({"error": "Booking not found"}, status=404)
                return

            if action == "verify":
                found_booking["paymentStatus"] = "verified"
                found_booking["paymentVerifiedAt"] = datetime.now().isoformat()
                found_booking["paymentVerifiedBy"] = "admin"
                status_msg = "verified"
                notify_msg = "Payment verified by admin! Booking confirmed."
            elif action == "reject":
                found_booking["paymentStatus"] = "failed"
                found_booking["paymentRejectedAt"] = datetime.now().isoformat()
                status_msg = "failed"
                notify_msg = "Payment rejected by admin. Slot released."
                # Release the slot
                found_booking["booked"] = False
            else:
                self.send_json({"error": "Invalid action"}, status=400)
                return

            save_bookings(bookings)

            notify_clients("paymentUpdate", {
                "bookingId": booking_id,
                "gameId": found_game_id,
                "date": found_date,
                "slotId": found_slot_id,
                "status": status_msg,
                "customerName": found_booking.get("customerName"),
                "advanceAmount": found_booking.get("advanceAmount")
            })

            self.send_json({"success": True, "message": notify_msg, "status": status_msg})
            return

        self.send_error(404, "Not found")

    def reinitialize_bookings_for_game(self, game):
        """Initialize bookings for a new/updated game"""
        game_id = game["id"]
        if game_id not in bookings:
            bookings[game_id] = {}
        for i in range(7):
            date = datetime.now() + timedelta(days=i)
            date_str = date.strftime("%Y-%m-%d")
            if date_str not in bookings[game_id]:
                bookings[game_id][date_str] = {}
            for slot in time_slots:
                if slot["id"] not in bookings[game_id][date_str]:
                    bookings[game_id][date_str][slot["id"]] = {"booked": False}

    def handle_booking(self, data):
        game_id = data.get("gameId")
        date = data.get("date")
        slot_id = data.get("slotId")
        customer_name = data.get("customerName")
        customer_phone = data.get("customerPhone")

        if not all([game_id, date, slot_id, customer_name, customer_phone]):
            self.send_json({"error": "Missing required fields"}, status=400)
            return

        if game_id not in bookings or date not in bookings[game_id] or slot_id not in bookings[game_id][date]:
            self.send_json({"error": "Invalid slot"}, status=400)
            return

        if bookings[game_id][date][slot_id].get("booked", False):
            self.send_json({"error": "Slot already booked"}, status=400)
            return

        # Find game to get price
        game = next((g for g in games if g["id"] == game_id), None)
        if not game:
            self.send_json({"error": "Game not found"}, status=400)
            return

        full_amount = game["pricePerHour"]
        advance_amount = calculate_advance_amount(full_amount)

        booking_id = str(uuid.uuid4())[:8].upper()
        upi_qr_string = generate_upi_qr_string(game_id, date, slot_id, booking_id, advance_amount)

        bookings[game_id][date][slot_id] = {
            "booked": True,
            "bookingId": booking_id,
            "customerName": customer_name,
            "customerPhone": customer_phone,
            "bookedAt": datetime.now().isoformat(),
            "fullAmount": full_amount,
            "advanceAmount": advance_amount,
            "paymentStatus": "pending",  # pending, paid, verified, failed
            "upiQrString": upi_qr_string,
            "paymentVerifiedAt": None,
            "paymentVerifiedBy": None
        }
        save_bookings(bookings)

        notify_clients("slotBooked", {
            "gameId": game_id,
            "date": date,
            "slotId": slot_id,
            "bookingId": booking_id,
            "customerName": customer_name,
            "message": f"New booking: {customer_name} booked {game_id} on {date} at {slot_id}"
        })

        notify_clients("adminNotification", {
            "type": "new_booking",
            "gameId": game_id,
            "date": date,
            "slotId": slot_id,
            "bookingId": booking_id,
            "customerName": customer_name,
            "customerPhone": customer_phone,
            "advanceAmount": advance_amount,
            "timestamp": datetime.now().isoformat()
        })

        self.send_json({
            "success": True,
            "bookingId": booking_id,
            "message": "Slot booked successfully! Please pay 20% advance to confirm.",
            "advanceAmount": advance_amount,
            "upiQrString": upi_qr_string,
            "fullAmount": full_amount
        })

    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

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
        print(f"  The Playverse Server")
        print(f"{'='*50}")
        print(f"  HTTP Server: http://localhost:{PORT}")
        if HAS_WEBSOCKETS:
            print(f"  WebSocket:   ws://localhost:3001")
        print(f"  Admin Panel: http://localhost:{PORT}/admin.html")
        print(f"  Password:    {ADMIN_PASSWORD}")
        print(f"{'='*50}\n")

        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down...")
            httpd.shutdown()