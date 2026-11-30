# Codual Constellation: agent instructions

Constellation maps every screen of a mobile app and how the screens connect. A coding agent explores the running
app on Codual's local simulator through Constellation's tools; Constellation records screens, their states, the
links between them and the code behind each link, into one map file.

## Layout

- `packages/core`: the map format. Zod schemas are the source of truth; types come from `z.infer`.
- `packages/runner`: `@codual/runner`, published for Codual's other tools too: builds the app and runs it on the
  tool's own simulator: launch with output, read the screen, tap, swipe, type. Keep its public API small.
- `packages/explore`: the agent's tools over MCP, the coding agents that use them, and the map they record.
- `packages/code`: the code check: ties the map to the app's SwiftUI code with Designlane.
- `packages/server`: the local server behind the map page: the page, the map, its images and live updates.
- `apps/web`: the map page in the browser.
- `apps/cli`: the `constellation` command.

## Rules

- **Readability first.** Clear types, small modules with one job, plain code over clever code. No comments that
  narrate; add one only for a non-obvious why.
- **Small pull requests**, one thing each, under about 500 lines.
- **Never name other companies' products** in code, docs, commits or pull requests.
- Parse anything from outside (files, JSON, agents) with a zod schema; no `any`, no casts on outside data.
- Every guarantee has a test that fails without it.
- US spelling.

## Checks

Run `pnpm check` (lint, typecheck, test) before every pull request; CI also runs `pnpm build`.
