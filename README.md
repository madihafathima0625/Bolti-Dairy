# बोलती डायरी (Bolti Diary)

> **Your Work. Your Wages. Your Voice.**
> *आपका काम • आपकी कमाई • आपकी आवाज़*

A voice-first wage diary for daily-wage and migrant workers in India. The worker speaks in Hindi to record workdays, wages, advances and payments. The app reads the entry back, asks for confirmation, and saves it on the device. No contractor or employer account is needed.

Built for the Scaler x Wispr Flow hackathon, Round 2. Theme: Everyday Access for All.

Live demo: [PASTE VERCEL LINK] | Demo video: [PASTE YOUTUBE LINK]

## What it does

- Speak a work entry, e.g. "Aaj Sharma ji ke site pe kaam kiya, 350 rupaye". The app repeats it and asks whether to save. Say "haan" to save.
- Record payments and advances by voice.
- Ask "mere kitne paise baaki hain" to hear the pending balance.
- Never saves a wage amount silently. Unclear speech is confirmed or repeated.
- Home screen with three money tiles (earned, received, pending), each with a speaker button.
- History with filters, two-step delete, and backup export/import.
- Printable wage statement (print/PDF) with a short disclaimer.

Accounting: earned = sum of work entries; received = payments + advances; pending = earned - received (negative means an advance is still outstanding).

## Run with Docker Compose

Requires Docker Desktop (or Docker Engine with Compose).

    docker compose up --build

Then open http://localhost:3000

- No `.env` file and no API keys are needed. `.env.example` is only a placeholder.
- The first build takes a couple of minutes because base images are downloaded.
- Stop with Ctrl+C, then run `docker compose down`.
- Tested with Docker Desktop on Windows.

## Run locally without Docker

    npm install
    npm run dev

Open the URL shown in the terminal.

## Tests and build

    npm test -- --run
    npm run build

## Tech stack

React, Vite, plain CSS, browser SpeechRecognition (hi-IN), browser speechSynthesis, localStorage, Vitest, nginx (in Docker). No backend, no paid API, no LLM.

## Honest limitations

- Records are **self-reported**. They are not verified proof of work, not a legal document, and do not guarantee payment.
- Speech recognition uses the browser's own service. It may send audio to the browser vendor's cloud and may need internet. Voice is not private or offline.
- Data is stored **unencrypted on one device** (localStorage). Clearing site data erases it. Use the backup export. There is no app lock or PIN yet.
- Hindi only. Tested on Chrome on Android. Other browsers are untested and may not support speech recognition.
- Voice commands are fully driven on the Home screen. History and Statement are mostly tap-driven, and read-aloud on Statement is basic.

## Roadmap (not built yet)

Kannada and English, optional app lock and encryption, cloud backup, voice control on all screens, offline/PWA support.
