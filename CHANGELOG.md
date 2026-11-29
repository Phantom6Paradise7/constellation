# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- `@codual/constellation-core`: the map file format (`mapSchema`), with `parseMap` and `serializeMap`, which writes
  the same bytes for the same map.
- `@codual/constellation`: the `constellation` command, with `--help` and `--version`.
- `constellation map`: shows the map in your browser from a local server, as a gallery of every screen with the
  main paths through the app, or as a tree to pan and zoom; it updates when the map file changes.
- `constellation explore` records the app's launch screen, when it shows one, as a screen that leads to the first
  screen by itself (a link of the new kind `auto`).
- `constellation check`, also run at the end of `constellation explore`: ties the map to the app's SwiftUI code,
  giving each screen its view and each link the line that opens it, and lists the screens not reached yet. Map
  version 4; older maps still read.
