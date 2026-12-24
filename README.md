# 🍿 Popcorn Remix

A playful real-time multiplayer 1-word story game where friends go around the circle adding one word at a time—then spin the **Genre Wheel** to watch **Google Gemini** remix their chaotic prompt into a full short story live on screen.

## Features
- **Instant Party Rooms**: Create a room for a 4-letter shareable code and invite link—no login required. Pick a nickname, avatar, and color.
- **Clockwise Circle Turns**: Take turns going around the circle adding one word at a time (with quick punctuation chips `. ! ? , ...` and color-coded words by author).
- **Flexible Pacing**: Untimed rounds—keep going as long as you want until players **Vote to Remix** (majority triggers automatically) or the host clicks **Remix Now!**.
- **Synchronized Spinning Genre Wheel**: 12 distinct genres (*Film Noir*, *Space Opera*, *Gothic Horror*, *90s Rom-Com*, *High Fantasy*, *Wild West*, *Nature Doc*, *Cyber Heist*, *Pirate Saga*, *Soap Opera*, *True Crime*, *Fairy Tale*).
- **Live Streaming AI Story Reveal**: Powered by the official Google Gemini SDK (`@google/genai`), with a built-in **Demo Storyteller** fallback if `GEMINI_API_KEY` isn't configured yet.
- **Re-Remix, Live Reactions & Storybook History**: Spin the wheel again for a brand-new genre on the same 1-word story, fire live floating emoji reactions, and browse all past stories from your session.

## Getting Started Locally

### 1. Install dependencies
```bash
npm install
```

### 2. Configure Google Gemini (optional)
Copy `.env.example` to `.env` and add your Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey):
```bash
cp .env.example .env
```
```env
GEMINI_API_KEY=your_api_key_here
GEMINI_MODEL=models/gemini-3.5-flash-lite
PORT=3001
```
> **Note:** If `GEMINI_API_KEY` is left empty, Popcorn Remix runs in **Demo Storyteller** mode so you can still test the entire multiplayer loop right away.

### 3. Run the dev servers
```bash
npm run dev
```
- Frontend (Vite): `http://localhost:5173`
- Backend (Express + Socket.IO): `http://localhost:3001`

To test multiplayer locally by yourself, create a room in one browser tab and open the invite link in a second tab!

### 4. Production build
```bash
npm run build
npm start
```
