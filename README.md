# बोलती डायरी (Bolti Diary)

> **Your Work. Your Wages. Your Voice.**  
> *आपका काम • आपकी कमाई • आपकी आवाज़*

**Bolti Diary** is a voice-first wage diary designed for daily-wage and migrant workers in India. It helps workers record their workdays, earnings, payments, and advances by speaking naturally in Hindi.

Instead of depending on paper records or complicated forms, workers can speak an entry, hear it read back, confirm it, and save it.

---

## 🔗 Project Links

- **Live Demo:** https://bolti-dairy.vercel.app/
- **Demo Video:** https://youtu.be/J4sWnMoo71Y
- **GitHub Repository:** https://github.com/madihafathima0625/Bolti-Dairy

---

## 🎯 The Problem

Daily-wage workers may depend on informal records to track their earnings and payments.

They may face challenges such as:

- Forgetting how many days they have worked.
- Losing track of wages earned and payments received.
- Difficulty maintaining written records.
- Not knowing how much money is still pending.
- Language and digital-literacy barriers when using traditional apps.

Bolti Diary addresses these problems through a simple, Hindi-first, voice-based experience.

## 💡 The Solution

Bolti Diary lets workers maintain their own wage records using voice or text.

A worker can say what they worked, how much they earned, or how much money they received. The app interprets the entry, reads it back, asks for confirmation, and saves it after confirmation.

Workers can also ask questions about their records, such as:

- How much have I earned?
- How much money have I received?
- How much is still pending?
- How many days have I worked?

The goal is simple: give workers an accessible way to keep track of their own work and wages.

---

## What it can do

- The rule-based parser (not an LLM) understands tested **Hindi, Hinglish, and English** phrases for recording entries and asking questions. Speech recognition is set to `hi-IN`; **Hindi** is the only fully tested interface language.
- Parses natural amounts including `lakh`, `hazaar`, `k`, `डेढ़`, `ढाई`, compound Hindi words, and Devanagari digits, while keeping hours and calendar dates separate from money.
- Answers **contractor-specific balances** (earned, received, pending, days worked) and matches contractor names across Hindi and English spellings (for example `"Sharma ji"` and `"शर्मा जी"`).
- Guards against wrong-direction money entries (`"मैंने 200 दिए"` asks for clarification instead of saving as money received).
- Warns on **possible duplicate entries** before saving and guards against double-saves.
- Requires double confirmation for **large amounts** (above ₹50,000).
- Supports **edit, delete, JSON backup download, and restore**, plus print/PDF and native share previews on the Wage Statement screen.

---

## ✨ Key Features

### 1. Voice-First Hindi Entries
- Record work, payment, and advance entries using Hindi speech.
- Uses browser speech recognition with the `hi-IN` language setting.
- Provides a typed-entry alternative.

### 2. Read-Back and Confirmation
- Reads interpreted entries back to the worker.
- Requests confirmation before saving.
- Asks for clarification when the spoken instruction is unclear or contains ambiguous amounts.

### 3. Wage Tracking
- Tracks total earnings, payments received, advances, and pending balances.
- Provides a summary of workdays and financial records.

### 4. Voice Queries
Workers can ask questions about their recorded information and receive spoken responses.

### 5. History Management
- View saved records.
- Filter and review entries.
- Edit or delete records with confirmation.
- Export and restore records using JSON backup files.

### 6. Wage Statement
- View wage summaries.
- Filter statement records.
- Use the browser's print functionality.
- Share using the device or browser's native sharing options.

### 7. Worker-Controlled Records
Records belong to the worker using the device. The application does not require an employer account.

---

## 🧮 Wage Calculation

Bolti Diary uses transparent calculations:

| Metric | Calculation |
|---|---|
| Total Earned | Sum of recorded work earnings |
| Total Received | Sum of payments and advances |
| Pending Balance | Total Earned − Total Received |
| Days Worked | Agreed multi-day entries contribute their recorded days; ordinary work entries count distinct dates, with overlaps not double-counted |

These calculations are intended to help workers understand their recorded wage information. The app does not guarantee payment or act as legal proof of employment or wages.

---

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | React 18 |
| Build Tool | Vite |
| Language | JavaScript |
| UI | JSX and plain CSS |
| Speech Recognition | Browser Web Speech API |
| Speech Output | Browser Speech Synthesis API |
| Language | Hindi (`hi-IN`) |
| Local Storage | Browser localStorage |
| Testing | Vitest |
| Containerization | Docker and Docker Compose |
| Web Server | Nginx |

### Architecture

Bolti Diary currently operates as a client-side application.

- Hindi speech is processed through the browser's speech recognition capability.
- A local rule-based parser interprets supported commands.
- Wage calculations are performed in the application.
- Records are stored in browser localStorage.

**No backend server, external LLM, or paid AI API is required for the current prototype.**

---

## 🚀 Run Locally

### Prerequisites

- Node.js and npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/madihafathima0625/Bolti-Dairy.git
cd Bolti-Dairy
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the development server

```bash
npm run dev
```

`npm run dev` serves on `http://localhost:3000` (configured in `vite.config.js`).

To preview a production build locally after `npm run build`:

```bash
npm run preview
```

`npm run preview` serves on `http://localhost:4173`.

---

## 🐳 Run with Docker Compose

Docker Compose is the recommended way to start the containerized application.

### Prerequisites

- Docker Desktop or Docker Engine
- Docker Compose

### 1. Clone the repository

```bash
git clone https://github.com/madihafathima0625/Bolti-Dairy.git
cd Bolti-Dairy
```

### 2. Build and start the application

```bash
docker compose up --build
```

### 3. Open the application

Visit:

```text
http://localhost:3000
```

### 4. Stop the application

```bash
docker compose down
```

Docker Compose maps host port `3000` to container port `80` (`http://localhost:3000` in `docker-compose.yml`). Note: container build/launch has not been run yet in the current audit environment.

---

## 🔐 Environment Configuration

The current prototype does not require external API keys or a backend environment configuration.

An `.env.example` file is included as a placeholder for future configuration.

No real secrets or API credentials are required to run the current application.

---

## 🧪 Testing

The project includes **707 automated tests across 21 files** using Vitest (running in jsdom with mocked Web Speech APIs).

Run the test suite:

```bash
npm test -- --run
```

Run the production build:

```bash
npm run build
```

---

## ⚠️ Current Limitations

Bolti Diary is a working prototype. The following limitations are acknowledged:

- Hindi is the only fully tested interface language, and no other language is claimed as supported.
- Records are stored locally in the browser; offline app loading has not been tested.
- Browser speech recognition needs an internet connection and browser support.
- A Hindi text-to-speech voice must be installed for spoken output.
- Browser speech recognition may process audio through the browser vendor's service.
- Voice recognition accuracy may vary depending on pronunciation, background noise, and device.
- Records are stored locally in the browser and are not encrypted.
- Clearing browser data may remove locally stored records.
- There is currently no cloud backup, account-based synchronization, or app lock.
- JSON backup is manual; there is no automatic backup.
- Manual delete cannot be undone in the app.
- Restore is available but has been covered by automated tests only, not phone-tested.
- The mic is available on Home, History, and Statement.
- Manually tested on Android Chrome. Other browsers and devices are not tested.
- Sharing uses the device or browser's native share options; it is not a dedicated WhatsApp integration.
- Printing uses the browser's print dialog rather than a dedicated PDF-generation service.
- The prototype has not been validated through large-scale real-world worker testing.

**Privacy note:** Users should use a trusted device and avoid entering sensitive information they do not want stored locally.

---

## 🔮 Future Improvements

Planned areas for future development include:

- Additional Indian languages, including Kannada and English.
- Stronger local data protection and app lock.
- Secure cloud backup and synchronization.
- Expanded voice navigation across the application.
- Offline support and Progressive Web App capabilities.
- A dedicated Android application.
- Further usability testing with daily-wage and migrant workers.

---

## 🌍 Vision

We believe every worker deserves a simple way to understand and manage their earnings.

Bolti Diary aims to make wage tracking more accessible through voice, language, and worker-controlled records.

**Your Work. Your Wages. Your Voice.**

*बोलिए, दर्ज कीजिए, और अपनी कमाई का हिसाब रखिए।*
