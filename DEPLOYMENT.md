# The Playverse - Deployment Guide

This guide covers deploying The Playverse with **persistent SQLite database** to free hosting platforms.

## 🎯 Quick Start (Recommended: Render Free Tier)

### Option 1: Python + SQLite (Easiest for beginners)

1. **Push to GitHub:**
   ```bash
   cd theplayverse
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/theplayverse.git
   git push -u origin main
   ```

2. **Deploy on Render:**
   - Go to [render.com](https://render.com) → Sign up with GitHub
   - Click **"New +"** → **"Web Service"**
   - Connect your GitHub repo
   - Render auto-detects `render.yaml` - just click **Create Web Service**
   - Wait 2-3 minutes for build & deploy
   - Your site: `https://theplayverse.onrender.com`

3. **Environment Variables (auto-set from render.yaml):**
   - `ADMIN_PASSWORD`: `playverse2024` (change in Render dashboard)
   - `UPI_ID`: `theplayverse@upi` (your UPI ID)
   - `DB_PATH`: `/var/data/playverse.db` (persistent disk)

---

### Option 2: Node.js + SQLite (If you prefer Node.js)

1. **Use `package_sqlite.json` as your `package.json`:**
   ```bash
   cp package_sqlite.json package.json
   ```

2. **Use `server_sqlite.js` as your main server:**
   - Update `render.yaml` startCommand: `"node server_sqlite.js"`
   - Or create `Procfile`: `web: node server_sqlite.js`

---

## 🗄️ Database Details

### SQLite File Location
- **Local:** `playverse.db` in project root
- **Render:** `/var/data/playverse.db` (on persistent disk)
- **Railway:** `/data/playverse.db`
- **Fly.io:** `/data/playverse.db`

### Schema
```sql
-- Games table
CREATE TABLE games (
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
);

-- Time slots table
CREATE TABLE time_slots (
  id TEXT PRIMARY KEY,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  label TEXT NOT NULL
);

-- Bookings table
CREATE TABLE bookings (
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
  payment_verified_by TEXT
);
```

---

## 🌐 Free Hosting Platforms Comparison

| Platform | Free Tier | Database | Custom Domain | SSL | Sleep Policy |
|----------|-----------|----------|---------------|-----|--------------|
| **Render** | ✅ 512MB RAM | ✅ Persistent disk | ✅ | ✅ | Sleeps after 15min inactivity |
| **Railway** | ✅ $5 credit/mo | ✅ Volume | ✅ | ✅ | No sleep (with credit) |
| **Fly.io** | ✅ 256MB RAM | ✅ Volume | ✅ | ✅ | No sleep |
| **Koyeb** | ✅ 512MB RAM | ✅ Volume | ✅ | ✅ | No sleep |
| **Cyclic** | ✅ (shutting down) | ❌ | ✅ | ✅ | Sleeps |

### **Recommendation: Render** - Best free tier with persistent disk for SQLite!

---

## 📦 Other Deployment Options

### Railway.app
```bash
# 1. Install CLI
npm i -g @railway/cli

# 2. Login & deploy
railway login
railway init
railway up

# 3. Add persistent volume
railway volume create playverse_data --size 1GB
railway volume mount playverse_data /data
# Set DB_PATH=/data/playverse.db in variables
```

### Fly.io
```bash
# 1. Install flyctl
curl -L https://fly.io/install.sh | sh

# 2. Create fly.toml
fly launch --no-deploy

# 3. Edit fly.toml for volume
# [mounts]
# source = "playverse_data"
# destination = "/data"

# 4. Create volume & deploy
fly volumes create playverse_data --size 1
fly deploy
```

### Koyeb
```bash
# 1. Push to GitHub
# 2. Connect repo at koyeb.com
# 3. Add persistent volume in settings
# 4. Set DB_PATH=/data/playverse.db
```

### Docker (Any VPS)
```dockerfile
# Dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
ENV DB_PATH=/data/playverse.db
EXPOSE 3000
CMD ["python", "server_sqlite.py"]
```

```bash
# Build & run
docker build -t theplayverse .
docker run -d -p 3000:3000 -v playverse_data:/data theplayverse
```

---

## 🔧 Configuration

### Required Environment Variables
```bash
ADMIN_PASSWORD=your_secure_password    # Change from default!
UPI_ID=your_upi_id@upi                 # Your UPI ID for payments
DB_PATH=/path/to/playverse.db          # Database file path
PORT=3000                              # Auto-set by platform
```

### Optional
```bash
# For production
NODE_ENV=production                    # For Node.js
PYTHONPATH=/app                        # For Python
```

---

## 🔐 Security Checklist

- [ ] Change `ADMIN_PASSWORD` from default
- [ ] Use HTTPS (automatic on Render/Railway/Fly)
- [ ] Set secure `UPI_ID` (your real UPI)
- [ ] Enable CORS only for your domain
- [ ] Consider rate limiting for `/api/book`
- [ ] Backup database regularly

---

## 📊 Monitoring & Maintenance

### Database Backup
```bash
# On Render (via shell)
cp /var/data/playverse.db /var/data/playverse_backup_$(date +%Y%m%d).db

# Or use Render's backup addon (paid)
```

### View Logs
- **Render:** Dashboard → Logs
- **Railway:** `railway logs`
- **Fly.io:** `fly logs`
- **Local:** `python server_sqlite.py`

### Health Check Endpoint
Add to your server:
```python
# In Python server - add to do_GET
if path == "/health":
    self.send_json({"status": "ok", "timestamp": datetime.now().isoformat()})
    return
```

---

## 🚀 Local Development

### Python
```bash
cd theplayverse
pip install -r requirements.txt  # installs websockets
python server_sqlite.py
# Open http://localhost:3000
# Admin: http://localhost:3000/admin.html (password: playverse2024)
```

### Node.js
```bash
cd theplayverse
cp package_sqlite.json package.json
npm install
node server_sqlite.js
# Open http://localhost:3000
```

---

## 🐛 Troubleshooting

### Database not persisting?
- Check `DB_PATH` points to persistent volume
- On Render: Must be `/var/data/playverse.db`
- Verify volume mounted in dashboard

### WebSocket not working?
- Free tiers often don't support persistent WebSocket connections
- App gracefully falls back to polling
- For real-time: Use paid plan or Pusher/Ably

### "Port already in use"
- Change `PORT` env var
- Kill existing process: `lsof -ti:3000 | xargs kill -9`

### Module not found (Python)
```bash
pip install websockets
```

### Module not found (Node.js)
```bash
npm install
```

---

## 📱 Testing Production Features

### Payment Flow
1. Book a slot on frontend
2. Scan QR code with UPI app (PhonePe, GPay, Paytm)
3. Pay 20% advance
4. Click "I've Paid"
5. Admin verifies in panel → WhatsApp notification opens

### Admin Panel
1. Visit `/admin.html`
2. Login with `ADMIN_PASSWORD`
3. View bookings, manage games, verify payments

### Real-time Updates
- Open admin panel in one tab
- Book from another tab/device
- See instant notification in admin

---

## 📞 Support

- **Render Docs:** https://render.com/docs
- **Railway Docs:** https://docs.railway.app
- **Fly.io Docs:** https://fly.io/docs
- **SQLite:** https://sqlite.org/docs.html

---

## 🎉 You're Live!

Your Playverse gaming zone booking system is now deployed with:
- ✅ Persistent SQLite database
- ✅ Free HTTPS hosting
- ✅ UPI payment integration
- ✅ Real-time admin notifications
- ✅ WhatsApp booking confirmations
- ✅ Game management (CRUD)

**Next steps:** Share your URL, configure your real UPI ID, and start accepting bookings! 🎮