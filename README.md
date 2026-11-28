# बोलती डायरी (Bolti Diary)

> **Your Work. Your Wages. Your Voice.**  
> *आपका काम • आपकी कमाई • आपकी आवाज़*

A mobile-first, voice-first wage diary designed for daily-wage workers in India. Workers can record workdays, wages, advances, and payments in spoken Hindi (`hi-IN`) and track what they have earned and what is pending.

---

## 🎨 Color Palette (Warm Plum & Ivory)

- **Background:** `#FAF5F0`
- **Main text:** `#2B1727`
- **Muted text:** `#6A5662`
- **Primary plum:** `#8B2860`
- **Deep plum:** `#6E1F4B`
- **Pink tint:** `#F3DDE9`
- **Teal tint:** `#E0F0EC`
- **Teal text:** `#28594D`
- **Deep teal:** `#1D6B63`
- **Amber tint:** `#FBEBCB`
- **Amber text:** `#6B4400`
- **Border:** `#E8D9C6`
- **Cards:** `#FFFFFF`

---

## 📱 Stage 1 Completed Features

1. **Brand Identity & Header:**
   - App title: **बोलती डायरी** (Bolti Diary)
   - Tagline: *आपका काम • आपकी कमाई • आपकी आवाज़*
   - Hindi language indicator badge (`हिंदी`)
2. **Prominent Voice Action Button:**
   - Big, centered microphone button labelled **"बोलकर दर्ज करें"** with visual pulse aura.
   - Example prompts explaining natural Hindi voice phrasing (e.g. *"आज 550 रुपये की दिहाड़ी की"*).
   - Informative stage modal when tapped, describing the next voice engine phase.
3. **Three Financial Summary Cards:**
   - **कुल कमाई (Total earned)**
   - **प्राप्त राशि (Amount received)**
   - **बाकी राशि (Pending amount)**
4. **Recent Activity Stream:**
   - Badged list of recent wages, cash payments, and advances.
   - Clearly distinguished between sample preview and user records.
   - Interactive toggle to view sample preview or clean blank diary.
5. **Bottom Navigation (390px mobile-first layout):**
   - **होम (Home)**: Main dashboard.
   - **इतिहास (History)**: Detailed ledger records view (placeholder preview).
   - **हिसाब पर्ची (Statement)**: Contractor wage slip view (placeholder preview).
6. **Containerization & Tests:**
   - Dockerfile (multi-stage build with Nginx) & `docker-compose.yml`
   - Vitest unit tests verifying components, navigation, and state.

---

## 🚀 How to Run

### Option 1: Local Development (Node.js)

```bash
# Install dependencies
npm install

# Start Vite development server
npm run dev
```

App will be available at: `http://localhost:3000`

### Option 2: Run Tests

```bash
npm test
```

### Option 3: Production Build

```bash
npm run build
npm run preview
```

### Option 4: Run with Docker Compose

```bash
docker compose up --build
```

Access the app at: `http://localhost:3000`
