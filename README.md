# Vaani

**100% offline, local-first macOS voice dictation & botless meeting Notetaker** built with **Electron + React + TypeScript** and powered by **Telegram's TinyASR** (`dkaraush/tinyasr` / `TelegramMessenger/TinyASR`).

> **Zero cloud. Zero subscriptions. Zero telemetry.** Everything runs locally on your Mac.

<p align="left">
  <a href="https://github.com/deepu0/vaani/releases/download/v0.2.0/Vaani-0.1.0-arm64.dmg">
    <img src="https://img.shields.io/badge/Download_for_Mac-.dmg_(Apple_Silicon)-121212?style=for-the-badge&logo=apple&logoColor=white" alt="Download Vaani DMG for Mac" />
  </a>
  &nbsp;
  <a href="https://deepu0.github.io/vaani/#try-live">
    <img src="https://img.shields.io/badge/Try_Live_in_Browser-WebAssembly-2563eb?style=for-the-badge" alt="Try Vaani live in browser" />
  </a>
</p>

<p align="left">
  <a href="https://deepu0.github.io/vaani/"><strong>Landing Page</strong></a> ·
  <a href="https://deepu0.github.io/vaani/try/"><strong>Full-Screen Demo</strong></a> ·
  <a href="https://github.com/deepu0/vaani/releases"><strong>All Releases</strong></a> ·
  <a href="https://github.com/deepu0/vaani/releases/download/v0.2.0/vaani-launch-16x9.mp4"><strong>Launch Video (16:9)</strong></a> ·
  <a href="https://github.com/deepu0/vaani/releases/download/v0.2.0/vaani-launch-9x16.mp4"><strong>Vertical Reel (9:16)</strong></a>
</p>

![MIT License](https://img.shields.io/badge/license-MIT-black)
![macOS Apple Silicon](https://img.shields.io/badge/platform-macOS%20arm64-blue)
![Offline TinyASR](https://img.shields.io/badge/ASR-Telegram%20TinyASR%20(INT4)-green)
![Release](https://img.shields.io/github/v/release/deepu0/vaani)

---

## Preview

<p align="center">
  <img src="docs/assets/landing-desktop.jpg" alt="Vaani landing page desktop preview" width="760" />
</p>

<details>
  <summary><strong>Tablet &amp; Mobile previews</strong></summary>
  <br />
  <p align="center">
    <img src="docs/assets/landing-tablet.jpg" alt="Vaani tablet preview" width="380" />
    &nbsp;&nbsp;
    <img src="docs/assets/landing-mobile.jpg" alt="Vaani mobile preview" width="260" />
  </p>
</details>

### Videos
- **Pro Launch Film (22s, with real app footage):** [vaani-launch-pro.mp4](https://github.com/deepu0/vaani/releases/download/v0.2.0/vaani-launch-pro.mp4) (`3.7 MB`, 1080p)
- **Desktop App UI Walkthrough (All Tabs):** [vaani-desktop-app-walkthrough.mp4](https://github.com/deepu0/vaani/releases/download/v0.2.0/vaani-desktop-app-walkthrough.mp4) (`898 KB`, 17s)
- **Live Website Walkthrough (Interactive Demo):** [vaani-site-walkthrough.mp4](https://github.com/deepu0/vaani/releases/download/v0.2.0/vaani-site-walkthrough.mp4) (`4.7 MB`)
- **Landscape `16:9` (YouTube / X / LinkedIn):** [vaani-launch-16x9.mp4](https://github.com/deepu0/vaani/releases/download/v0.2.0/vaani-launch-16x9.mp4) (`2.7 MB`, 15s)
- **Vertical `9:16` (Reels / Shorts):** [vaani-launch-9x16.mp4](https://github.com/deepu0/vaani/releases/download/v0.2.0/vaani-launch-9x16.mp4) (`2.7 MB`, 15s)

---

## Features
- **Live Streaming Dictation:** Press **`Option + Space`** anywhere (Chrome, Slack, WhatsApp, VS Code, Notes) — a transparent floating pill shows live captions with reactive waveform bars, and each finished sentence auto-pastes right at your cursor (`Cmd+V` with previous clipboard restored). Press **`Esc`** to cancel cleanly.
- **Hinglish & Devanagari Support:** Toggle **"Write Hindi in English letters"** in Settings (`कल सुबह दस बजे मीटिंग है.` → `Kal subah das baje meeting hai.`), keeping English words untouched.
- **Smart Cleanup (Zero Hallucination):** Removes filler words (`um`, `uh`, `erm`, `hmm`), fixes self-corrections (`"Tuesday, no wait, Wednesday"` → `"Wednesday"`, `"कल नहीं sorry परसो"` → `"Parso"`), and formats explicit spoken lists.
- **Multi-Pack Auto-Detect (`tinylid`):** Download multiple TinyASR packs (e.g. `en-es-it-pt` + `hi-mr-ur`) and let `tinylid` auto-select the language per utterance.
- **Botless Notetaker:** Records your mic (**`You`**) + macOS `ScreenCaptureKit` system audio (**`Others`**) with crash-safe disk PCM buffering, saves to local **SQLite + FTS5** with folders & instant full-text search, and generates Overview + Action Items offline (with optional local **Ollama `llama3.2:3b`** or **Gemini API key**).
- **Optional Gemini BYOK:** Leave blank to stay 100% offline, or paste a free Gemini API key in Settings for extra dictation polishing & richer meeting summaries.
- **Opt-in Meeting Auto-Detect:** Detects Zoom, Microsoft Teams, Webex, FaceTime, and Google Meet and prompts you (never auto-records silently).
- **Dictionary & Snippets:** Fix recurring names/jargon and expand short voice triggers into links or text.

---

## Download (Pre-built macOS Installer)
**[⬇ Direct 1-Click Download: Vaani.dmg (Apple Silicon, v0.2.0)](https://github.com/deepu0/vaani/releases/download/v0.2.0/Vaani-0.1.0-arm64.dmg)** · [All Releases](https://github.com/deepu0/vaani/releases)

Drag **Vaani** into **Applications**, and launch it.

> Because releases are currently unsigned (ad-hoc), if macOS shows a Gatekeeper warning on first open, run once in Terminal:
> ```bash
> xattr -cr /Applications/Vaani.app
> ```

---

## Build from Source

### Requirements
- macOS (Apple Silicon `arm64` recommended)
- **Node.js 22+** & **pnpm**
- **Rust / Cargo** (for compiling the `vaani-asr` sidecar)
- **Swift Command Line Tools** (for compiling the `vaani-sck` system audio helper)

### Quick Start
```bash
pnpm install
pnpm build:sidecar   # clones dkaraush/tinyasr & compiles vaani-asr + bundles VAD & tinylid
pnpm build:sck       # compiles macOS ScreenCaptureKit helper (optional for Others audio)
pnpm dev
```

### Scripts
```bash
pnpm typecheck       # TypeScript check
pnpm test            # Vitest unit tests (18 tests: post-processor, Hinglish, SQLite + FTS5, Gemini)
pnpm build           # Production build via electron-vite
pnpm dist:mac        # Package Vaani.app / Vaani.dmg via electron-builder
```

## Permissions on macOS
- **Microphone** — required for dictation and Notetaker (`You` track).
- **Accessibility** — required for `Cmd+V` auto-paste into other apps.
- **Screen Recording** — optional; enables system audio (`Others` track) in Notetaker.

## License
- **Vaani** source code is licensed under the **[MIT License](./LICENSE)**.
- Built on top of **[dkaraush/tinyasr](https://github.com/dkaraush/tinyasr)** and **[TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR)** (Apache-2.0). Model weights are **not** committed to this repository; they are downloaded on first launch directly from Hugging Face.
