<div align="center">

# Linehead

**A project viewer for vibe coding — open it anytime, see the whole picture.**

![MIT License](https://img.shields.io/badge/license-MIT-green.svg)
![Node.js 18+](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)
![Zero dependencies](https://img.shields.io/badge/dependencies-zero-blue.svg)
![Local only](https://img.shields.io/badge/runtime-local%20only-orange.svg)

[English](README.md) · [中文](README.zh-CN.md)

**Read online:** [User Guide](https://petalwa.github.io/linehead/GUIDE.html) · [使用手册](https://petalwa.github.io/linehead/GUIDE.zh-CN.html) · [Live demo](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot-en.html) · [在线演示](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot.html)

</div>

Vibe coding moves fast, but your head can't hold it all — what you did, why you changed course, which path worked, what's still unverified. Linehead records it as you go into a viewer you can open anytime, turning your project into a clear visual map. One ledger, two readers: you view the page, your AI reads the record.

- **You** open a read-only viewer (or a double-clickable HTML snapshot) to see the current state.
- **The AI** treats this as a backup: it checks its own memory first, and only comes back to this ledger when it cannot find the answer. It starts from a short (≤30 line) briefing, then a single card if needed.

The ledger lives in `<your project>/.thread/`, on your machine. Nothing is uploaded. The viewer binds to `127.0.0.1` only, and has no write endpoints.

| **Overview** — the whole project at a glance | **Map** — events and features as a map |
|---|---|
| ![Overview](examples/community-cafe/preview-en.png) | ![Map](examples/community-cafe/preview-map-en.png) |
| **Features** — what works, what doesn't | **Flows** — each path, step by step |
| ![Features](examples/community-cafe/preview-features-en.png) | ![Flows](examples/community-cafe/preview-flows-en.png) |

> The viewer's interface switches between English and Chinese with the button at the top right (default English). The language switch affects the **interface only** — content you or the AI wrote into the ledger is shown exactly as written and is never translated.

**New to Linehead?** Open the [User Guide online](https://petalwa.github.io/linehead/GUIDE.html) — written for people who don't code. ([中文版](https://petalwa.github.io/linehead/GUIDE.zh-CN.html)) You can also download `GUIDE.html` / `GUIDE.zh-CN.html` and double-click to read offline.

---

## Contents

| | |
|---|---|
| [Why this exists](#why-this-exists) | [Quick start](#quick-start-3-minutes) |
| [Use it on your project](#use-it-on-your-project) | [The viewer](#the-viewer) |
| [Install the AI skill](#install-the-ai-skill) | [What's in this repo](#whats-in-this-repo) |
| [Example project](#example-project) | [Tests](#tests) |

---

## Before you use it

- **The ledger is not in git.** It is a plain `.thread/` directory with no local git history. Linehead only appends one line to your project's `.git/info/exclude` so the ledger and snapshot never get committed or pushed.
- **Do not run `git clean -fdx` in your project.** That command removes ignored files too, and will delete `.thread/`. This is a known, accepted trade-off: the ledger is a light local record, not a version-controlled asset. There is no `undo` — to correct something, change the card with `set` or edit its JSON directly.

## Why this exists

Vibe coding makes it easy to *build* things and hard to *remember* them. Decisions get reversed, experiments get abandoned, flows silently break. Linehead records those things as you go:

| Record | What it holds |
|---|---|
| **Events** | What happened, in order, with branches and merges |
| **Decisions** | What you wanted, what you chose, what you rejected, and when you'd revisit it |
| **Suggestions** | Ideas still waiting for a response |
| **Flows** | Step-by-step paths, with which steps are verified or broken |
| **Features** | A small tree tying events and flows together |

Guardrails are built in: rejecting a suggestion requires a reason, abandoning an item requires a restart condition, and every ID is shown with its title so a bare number never loses its meaning.

## Quick start (3 minutes)

**You don't run commands — you hand the tool to your AI.**

1. **Download it.** On this GitHub page, click the green **Code** button → **Download ZIP** → unzip it. You'll get a `linehead` folder.
2. **Hand it to your AI.** Give the whole folder to your AI and say: *"Read the README in this folder and install Linehead in my project."* The AI finds the tool and installs the writing rules. You don't lift a finger.
3. **Just work.** Tell the AI: *"Use Linehead to track this project."* It records as it goes. To see the result, double-click `thread-snapshot.html` in your project — no server, no URL.

Your AI needs Node.js 18+ (very common). Nothing is uploaded — your ledger stays in your project as `.thread/`.

> Prefer to install by hand? See [`tool/README.md`](tool/README.md) for the commands (`init`, `install`, `brief`, …).

`tool/.thread` is a fictional ledger used only as a test fixture, not a showcase. The one showcase example is [`examples/community-cafe/`](examples/community-cafe) — an easy-to-follow example ledger (opening a neighborhood cafe), shipped as two language-locked snapshots: the Chinese file has a fully Chinese UI and content, the English file a fully English UI and content (events, decisions and briefing included). Double-click the one you want; no server or build needed. English text comes from the ledger's `.thread/i18n.en.json`.

Try it before installing: open the [live demo (English)](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot-en.html) or [在线演示（中文）](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot.html) right in your browser — all nine views, no download. These online pages are only the guide and a sample; your own ledger is never uploaded.

## Use it on your project

All commands take `--root <project dir>` and work from any directory. Write always goes through the CLI — it handles numbering, timestamps, links, validation and rollback.

```bash
TOOL=/path/to/linehead/tool
PROJECT=/path/to/your/project

# Initialise the ledger (idempotent; never overwrites existing cards)
node "$TOOL/scripts/thread.mjs" init --root "$PROJECT"

# Record an event (JSON from stdin)
echo '{"title":"Chose SQLite over Postgres","type":"决定","granularity":"事项","status":"完成"}' \
  | node "$TOOL/scripts/thread.mjs" add node --root "$PROJECT"

# Recompute the briefing + refresh the snapshot
node "$TOOL/scripts/thread.mjs" checkpoint --root "$PROJECT"

# Export a standalone HTML snapshot (JS/CSS/ledger inlined, works offline)
node "$TOOL/scripts/thread.mjs" export --root "$PROJECT" --out thread-snapshot.html
```

See [`tool/README.md`](tool/README.md) for the full command reference, including decisions, suggestions, flows, features, `refs` / `impact`, project registry, and AI skill installation.

## The viewer

The viewer is **read-only** and binds to `127.0.0.1` with a random port. The normal path is the snapshot, which needs no server at all — every `checkpoint` refreshes it, so double-clicking always shows the latest state. Want a feel for it first? The [live demo](https://petalwa.github.io/linehead/examples/community-cafe/thread-snapshot-en.html) runs the same viewer in your browser, no install.

To run the live viewer instead:

```bash
cd tool/viewer
npm install
npm run build
npm start          # prints a local URL
```

It has nine views: Overview, Features, Flows, Timeline, Branches, Map, Cards, Suggestions and Guide. Rebuild the single-file template after changing the UI with `npm run build:snapshot`.

## Install the AI skill

An AI skill tells the next AI session how to write to and read from the ledger. Two flavours are bundled, each in Chinese or English (`--lang zh|en`, default `zh`):

```bash
# Claude Code — project-level (default) or user-level
node scripts/thread.mjs install --root "<project>"
node scripts/thread.mjs install --scope user --lang en

# WorkBuddy — project-level (default) or user-level
node scripts/thread.mjs install --ai workbuddy --root "<project>"
node scripts/thread.mjs install --ai workbuddy --scope user --root "<project>" --lang en
```

The skill references the tool directory through a `<THREAD_HOME>` placeholder that `install` replaces with the real path. Project-level installs only touch the current project; user-level installs apply everywhere. Note: values written into the ledger (such as `决定` / `能走通`) stay in Chinese in both languages — the CLI validates against those exact tokens.

## What's in this repo

```
.
├── README.md              this file (English)
├── README.zh-CN.md        Chinese version
├── GUIDE.html             user guide (English, double-click to open)
├── GUIDE.zh-CN.html       user guide (Chinese, double-click to open)
├── LICENSE                MIT
├── tool/                  the Linehead tool
│   ├── scripts/           zero-dependency Node CLI (single entry: thread.mjs)
│   ├── schema/            JSON schemas for the six ledger data types
│   ├── skill/             AI skills (Claude Code + WorkBuddy) and stop hook
│   ├── viewer/            read-only React + TypeScript + Vite viewer
│   ├── tests/             automated tests
│   ├── .thread/           fictional ledger used only as a test fixture (not a showcase)
│   └── README.md          full tool manual (Chinese)
└── examples/
    └── community-cafe/    an easy-to-follow example: opening a neighborhood cafe, with its Linehead ledger
        ├── app/, openspec/, config files  original project source
        ├── .thread/       the ledger Linehead kept for this project
        ├── preview*.png         viewer screenshots (overview/map/features/flows, ×2 languages)
        ├── thread-snapshot.html     interactive snapshot · Chinese
        └── thread-snapshot-en.html  interactive snapshot · English
```

## Example project

[`examples/community-cafe`](examples/community-cafe) is an example everyone can follow: opening a neighborhood cafe. No technical background needed — the story of choosing a location, abandoning bad ideas and finding repeat customers is familiar to anyone. Its ledger has 22 events, 7 decisions, 20 features organized in four business stages, 15 flows and 9 suggestions — every flow is linked to its feature, with partial, unverified and broken steps left in on purpose. Three abandoned branches (pour-over too slow, self-roasting too messy, delivery commission too high) and a rejected suggestion show the kind of mess the tool is meant to hold, told in plain language.

> This example ledger and demo page are original to Linehead, used under MIT.

## Tests

The viewer tests need a built frontend (`dist/`), which is intentionally not committed. Build it once before running the suite:

```bash
cd tool/viewer
npm install
npm run build
cd ..

node --test tests/*.test.mjs    # 48 tests
node tests/t4.mjs               # 6 checks
```

The CLI-only tests (`t1`, `t2`, `t5`) and `t4` need no build and pass on a fresh clone as-is. The sample ledger under `tool/.thread/` is committed, so `validate`, `brief` and the CLI tests all work immediately after cloning.

## Fonts and branding

The interface and the "Linehead" wordmark use **system fonts only** (Georgia / Times New Roman for the wordmark; the platform's native UI fonts for everything else). No font files are bundled or embedded in snapshots — the viewer references font names that are already installed on the reader's machine. This is the standard `font-family` approach used by web pages generally and does not distribute any font. The yarn-ball logo is an original SVG path.

So sharing interface screenshots on social platforms involves no font distribution — safe to use. If you **design a separate cover image** in an online tool such as Canva, check that the font there is marked "commercial use"; that is the design platform's font license, unrelated to this project.

## License

MIT — see [LICENSE](LICENSE).
