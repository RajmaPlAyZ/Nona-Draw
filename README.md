# Nona Draw

Local-first page editor built with React, Excalidraw, Vite and Tauri 2. Windows stores one active notebook in SQLite. The PWA stores its own notebook in IndexedDB. Use **Save copy** to move a notebook between installations. Opening a copy replaces the active notebook after confirmation.

## Development

Use Node 22.12+ and npm. Run `npm ci` followed by `npm run dev`. For Windows development install Rust MSVC, Visual Studio C++ build tools and WebView2, then run `npm run tauri -- dev`.

- `npm run build` creates the web app in `dist`. Serve at the origin root on HTTPS or localhost. Allow the first visit to finish caching before going offline.
- `npm test` runs the built web app on localhost port 4183 using Microsoft Edge. Run after the build finishes.
- `npm run tauri -- build` packages the Windows executable and NSIS installer.
- Native Android still needs JDK, Android SDK and NDK, Rust Android targets, Tauri Android initialization and device testing.

## Working with pages

Use the bottom-right paper control to set color, pattern, orientation and size. New pages inherit these settings. Use Fit page to reset the view. Drop an image directly onto the page. Use the top PDF action for paper backgrounds and page boundaries. Main menu image exports operate on drawing content. The Images tab in Library stores reusable pictures locally. Windows exports through a native Save As dialog. Browser downloads follow browser settings.

The current .nona format is a ZIP with one versioned manifest.json including page scenes and embedded files. Only open trusted files. Keep backups and wait for the save indicator before closing. Switching pages clears the editor undo stack. Content crossing a page edge is clipped for display and PDF, but retained in the drawing.

## Source

The Vite integration adapts editor labels, library file selection, control colors and image import limits. Check the compiled bundle and smoke test these when upgrading the editor.

The editor is provided by @excalidraw/excalidraw 0.18.1. See [the MIT notice](public/EXCALIDRAW-LICENSE.txt). The local reference archive excalidraw-source.zip was exported from upstream commit 9743fa54f920249a594305c9306e8204b6dbeaf7 without Git metadata. It is excluded from version control and is not a build input.
