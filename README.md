# Codual Constellation

Map every screen of your mobile app and how they connect, explored by your own coding agent.

> **Status: early work in progress.** Nothing here is ready to install yet.

Constellation runs on your machine. Your coding agent explores your running app on Codual's local simulator
through Constellation's tools. As it goes, Constellation records each screen (real screenshots of its states),
each link between screens (what you tap and where it leads) and the line of code behind it. You watch the map
grow in a local page in your browser, and it stays current with every commit.

The map is a plain JSON file, written the same way every time, so it diffs cleanly in git.

## Packages

- `packages/core`: the map file format.
- `packages/runner`: `@codual/runner`, which builds your app and runs it on the simulator; shared with Codual's
  other tools.
- `packages/explore`: the tools your agent explores with, over MCP, and the map they record.
- `packages/server`: the local server behind the map page.
- `apps/web`: the map page in your browser.
- `apps/cli`: the `constellation` command.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
