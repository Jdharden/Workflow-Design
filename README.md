# DraftDesk

```
   ╔══════════╗
   ║   D  D   ║   a workflow drafting table
   ╚══════════╝   for data journalists & scientists
```

DraftDesk is a tiny, typewriter-styled desktop app for sketching out data workflows the way you might sketch them on a whiteboard: cards for variables, arrows for dependencies, descriptions for everything. Built with vanilla HTML/CSS/JS in an Electron shell — no framework, no bundler, no fuss.

## What it does

- **Jamboard canvas.** Drag variables around like sticky notes. Double-click empty space to drop a new one.
- **Workflow arrows.** Drag from a card's right port to another card to draw a connection. Click an arrow to cut it.
- **Projects.** Spin up as many workflows as you want; switch between them from the left sidebar.
- **Descriptions everywhere.** Each project and each variable carries its own free-text description (sources, units, caveats — whatever you need).
- **Auto-save.** Everything lives in `localStorage`; nothing to set up.
- **Markdown export.** Export the current project as a tidy `.md` file with description, variable list, and edge list.

## Variable types

Each card has a colored spine indicating its role: `input`, `dataset`, `transform`, `metric`, `output`, or `note`. Useful for visually scanning what's source vs. derived.

## Keyboard shortcuts

| key | action |
|---|---|
| `N` | new variable |
| `C` | toggle connect mode |
| `F` | fit to view |
| `⌘E` / `Ctrl+E` | export current project as Markdown |
| `Delete` / `Backspace` | delete selected variable |

## Run it

You need [Node.js](https://nodejs.org) (any recent LTS).

```bash
git clone https://github.com/<your-handle>/draftdesk.git
cd draftdesk
npm install
npm start
```

That launches the Electron window. The first run seeds an example workflow so you can see the shape of things.

## Build a standalone app

```bash
npm run dist    # builds installers for the current OS
npm run pack    # unpacked build, for poking around
```

Outputs land in `dist/`.

## Run it without Electron

The renderer is just a static HTML page. You can also open it directly:

```bash
open renderer/index.html        # mac
xdg-open renderer/index.html    # linux
start renderer\index.html       # windows
```

Markdown export will fall back to a browser download instead of a native save dialog.

## File layout

```
draftdesk/
├─ main.js           # Electron main process
├─ preload.js        # safe bridge for save dialog
├─ package.json
├─ renderer/
│  ├─ index.html     # the whole UI
│  ├─ styles.css     # typewriter aesthetic
│  └─ app.js         # state, drag, connect, export
└─ README.md
```

## License

MIT. See `LICENSE`.
