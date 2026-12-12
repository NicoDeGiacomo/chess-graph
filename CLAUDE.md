# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Chess Graph is a chess game tree visualization app. Players can explore chess variations as interactive node-based graphs alongside a chess board. Built with React 19, TypeScript, and Vite 7.

## Commands

- **Dev server**: `npm run dev`
- **Build**: `npm run build` (runs `tsc -b` then `vite build`)
- **Lint**: `npm run lint`
- **Preview production build**: `npm run preview`
- **Test**: `npm test` (runs Vitest)
- **Test watch**: `npm run test:watch`
- **E2E test**: `npm run test:e2e` (runs Playwright)

## Architecture

```
React 19 + TypeScript + Tailwind CSS v4
├── @xyflow/react — graph visualization for the game tree
├── react-chessboard — interactive chess board component
├── chess.js — move validation, game state, PGN parsing
├── dagre — automatic graph layout (node positioning)
├── dexie — IndexedDB wrapper for local persistence
└── uuid — unique IDs for games/nodes
```

The app combines a chess board view (react-chessboard) with a graph view (@xyflow/react) where nodes represent positions and edges represent moves. chess.js handles game logic, dagre handles layout, and dexie persists data client-side.

## Tech Stack Details

- **Tailwind CSS v4** — imported via `@import "tailwindcss"` in index.css, integrated through `@tailwindcss/vite` plugin
- **ESM throughout** — `"type": "module"` in package.json
- **Strict TypeScript** — `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch` all enabled
- **ESLint 9** flat config with typescript-eslint and react-hooks plugins

## Git Rules

- **Never add `Co-Authored-By` lines to commit messages.** Do not include any co-author trailers.

## Agent Workflow

After every code change, always:

1. Run `npm run build` — fix any TypeScript errors **and warnings** before proceeding
2. Run `npm run lint` — fix any lint errors **and warnings**
3. Run `npm test` — ensure all unit tests pass
4. Run `npm run test:e2e` — ensure all E2E tests pass
5. Write new tests for any new or changed functionality
6. Run the `/react-doctor` skill — notify the user if the skill is not installed

## Project Status

When the user asks "where do we stand", "where are we in the project", "what's left", or similar status questions, read the open GitHub issues (`gh issue list --state open`) and the recently closed ones (`gh issue list --state closed --limit 10`). Summarize what's done, in progress, and remaining. Then re-prioritize the open issues based on impact, dependencies, and effort, and suggest concrete next steps.

## Issue Tracking

Work is tracked in GitHub Issues (see Agent skills below). After every development session:

- Close the issues the session finished, with a comment saying what was done
- Open issues for newly discovered problems (warnings, errors, incomplete features), labeled `needs-triage`
- Open issues for ideas or improvements noticed during development, labeled `needs-triage`
- **Always inform the user** when opening or closing issues

## Agent skills

### Issue tracker

Issues live in the repo's GitHub Issues, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
