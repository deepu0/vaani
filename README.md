# Vaani

**Vaani** is a 100% offline, local-first speech-to-text & botless meeting Notetaker for macOS built with **Electron + React + TypeScript** and powered by **Telegram's TinyASR** (`dkaraush/tinyasr` / `TelegramMessenger/TinyASR`).

> **Zero cloud. Zero subscriptions. Zero telemetry.** Everything runs locally on your Mac.

## Features
- **Live Streaming Dictation:** Press **`Option + Space`** anywhere (Chrome, Slack, WhatsApp, VS Code, Notes) — a transparent floating pill shows live captions with reactive audio bars, and each finished sentence auto-pastes right at your cursor (`Cmd+V` with previous clipboard restored).
- **Hinglish & Devanagari Support:** Toggle **"Write Hindi in English letters"** in Settings (`जब से देखा है` → `Jab se dekha hai`), keeping English words untouched.
- **Smart Cleanup (Zero Hallucination):** Removes filler words (`um`, `uh`, `erm`, `hmm`), fixes self-corrections (`"Tuesday, no wait, Wednesday"` → `"Wednesday"`, `"कल नहीं sorry परसो"` → `"Parso"`), and formats explicit spoken lists.
- **Multi-Pack Auto-Detect (`tinylid`):** Download multiple TinyASR packs (e.g. `en-es-it-pt` + `hi-mr-ur`) and let `tinylid` auto-select the language per utterance.
- **Botless Notetaker:** Records your mic (**`You`**) + macOS `ScreenCaptureKit` system audio (**`Others`**), saves to local **SQLite + FTS5** with folders & instant full-text search, and generates Overview + Action Items offline (with optional local **Ollama `llama3.2:3b`** enhancement).
- **Dictionary & Snippets:** Fix recurring names/jargon and expand short voice triggers into links or text.

## Download (Pre-built macOS Installer)
Download the latest `Vaani-*.dmg` from **[GitHub Releases](https://github.com/deepu0/vaani/releases)**, drag **Vaani** into **Applications**, and launch it.

> Because releases are currently unsigned (ad-hoc), if macOS shows a Gatekeeper warning on first open, run once in Terminal:
> ```bash
> xattr -cr /Applications/Vaani.app
> ```

## Requirements (Build from Source)
- macOS (Apple Silicon `arm64` recommended)
- **Node.js 22+** & **pnpm**
- **Rust / Cargo** (for compiling the `vaani-asr` sidecar)
- **Swift Command Line Tools** (for compiling the `vaani-sck` system audio helper)

## Quick Start

```bash
pnpm install
pnpm build:sidecar   # clones dkaraush/tinyasr & compiles vaani-asr + bundles VAD & tinylid
pnpm build:sck       # compiles macOS ScreenCaptureKit helper (optional for Others audio)
pnpm dev
```

## Scripts

```bash
pnpm typecheck       # TypeScript check
pnpm test            # Vitest unit tests (post-processor, Hinglish, SQLite + FTS5)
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
