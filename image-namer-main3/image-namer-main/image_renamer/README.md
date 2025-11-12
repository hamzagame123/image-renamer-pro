# Smart Image Renamer

Smart Image Renamer is now a full Electron desktop experience located in [`electron-app/`](electron-app/). It combines a sleek, productivity-inspired UI with Google Gemini powered naming suggestions to replace gibberish photo titles with descriptive filenames. The legacy Python prototype is still available via `main.py`, but the Electron client supersedes it and implements the complete feature set described in the project brief.

## Feature highlights

- **Gemini-driven naming suggestions** with support for custom prompt instructions.
- **Gibberish detection** that skips already meaningful filenames.
- **Preview-first workflow** with drag & drop, inline editing, tag assignment, and per-file skip toggles.
- **Undo / Redo & searchable history** persisted to the OS user-data directory, plus JSON/CSV export.
- **Watched folders** powered by `chokidar` for automatic renaming of new images.
- **Flexible formatting controls** (separator + casing presets) and tagging defaults managed via a settings modal.
- **Dark, glassy UI** inspired by the supplied mockups, including queue thumbnails and responsive layout tweaks.

## Prerequisites

- Node.js 18 or later
- npm 9 or later (ships with Node)
- Optional: Python 3.8+ if you still wish to run the archival CLI script (`main.py`).

## Getting started (Electron app)

1. Install dependencies:
   ```bash
   cd electron-app
   npm install
   ```
2. Provide a Gemini API key via environment variables before launching. Either export it directly:
   ```bash
   export GEMINI_API_KEY=your_api_key_here
   ```
   or
   ```bash
   export GOOGLE_API_KEY=your_api_key_here
   ```
   The application will fall back to local naming heuristics if no key is supplied.
3. Start the desktop app:
   ```bash
   npm start
   ```

## Usage overview

- Drag-and-drop images or choose files/folders to queue them for renaming.
- Toggle **Preview Mode** to focus on per-file edits, accept or skip suggestions, and manage tags.
- Click **Apply Changes** to rename files. Changes are logged and can be undone/redone from the toolbar.
- Use the **Settings** button to configure Gemini instructions, casing/separator, watched folders, and default tag sets. History can be exported from the same modal.
- Watched folders automatically enqueue new gibberish-named images whenever the watcher toggle is enabled.

## Running the legacy Python prototype (optional)

The original proof-of-concept script is still available for reference:

```bash
pip install -r requirements.txt
python main.py
```

It lacks the advanced UI, automation, and history tooling of the Electron client but remains for archival purposes.