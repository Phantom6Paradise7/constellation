# Changelog

All notable changes are listed here, newest first. The `@codual/runner` sections below are its releases from before
it moved to [codual-ai/runner](https://github.com/codual-ai/runner), kept as history. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## 0.1.0 - 2026-12-10

First release, for iOS apps, as one npm package: `npx @codual/constellation explore path/to/MyApp`.

### Added

- `@codual/constellation`: the `constellation` command, with `--help` and `--version`, installed from npm as one
  package with the map page inside.
- `constellation explore`: a coding agent explores the app on its own simulator and writes the map of its screens
  and the links between them, with `--agent` (`claude` or `codex`), `--focus` and a time limit. A second run adds to
  the map already there. The agent names each screen by what it's for ("Choose languages"); the name the screen
  shows is kept for matching it to the code.
- `constellation run`: builds and opens the app on its simulator without an agent, and prints the screen it shows;
  `--screenshot <file>` also saves a PNG of it.
- `constellation explore` tells the agent which of the code's screens the map is missing, from the last check, so
  each run goes after them.
- `constellation map`: shows the map in your browser from a local server, as a gallery of every screen with the
  main paths through the app, or as a tree to pan and zoom; it updates when the map file changes.
- `constellation explore` records the app's launch screen, when it shows one, as a screen that leads to the first
  screen by itself (a link of the new kind `auto`).
- `constellation check`, also run at the end of `constellation explore`: ties the map to the app's SwiftUI code,
  giving each screen its view and each link the line that opens it, and says which of the code's screens the map is
  missing ("Missing 2 screens: History, Donate form."), counting SwiftUI screens and leaving out home-screen
  widgets. Map version 4; older maps still read.
- `constellation explore` asks the running app, through Apple's debugger, which view controller shows each new
  screen, and records it in the map. Map version 5; older maps still read.
- `constellation check` ties a UIKit screen to the Swift class of its view controller, when that class is declared
  once (also under the name `@objc(Name)` gives it), and a SwiftUI view shown in UIKit to that view, also through
  the app's own hosting controller classes. A UIKit-only app no longer stops the check.
- `constellation explore` reads `constellation.json` beside the project: launch arguments and environment variables
  for the app's test mode, and an optional token from the environment, passed to the app as
  `CONSTELLATION_AUTH_TOKEN`. `constellation run` stops when that file isn't valid, since it names the secrets to keep
  out of the build.
- `constellation.json` may give a `tokenCommand` instead of `token`, for tokens that expire quickly: a shell command
  of your own, run in the project folder each time the app is launched, whose one printed line is passed to the app
  as `CONSTELLATION_AUTH_TOKEN`. It has 30 seconds, and what it prints is never shown or saved.
- `constellation explore` asks before it first runs a project's `tokenCommand`: it shows the command and waits for
  y or n. A yes is remembered for that project folder and that exact command, in
  `~/Library/Caches/codual-constellation/approved-token-commands.json`, never in the project. Without a terminal
  it stops instead, unless the command was approved before or `--allow-token-command` allows it for that run.
- `constellation map --out <folder>` shows a map kept outside the project, as `explore` and `check` write it.
- `constellation explore` never types a password. At a screen with a password field it waits while you sign in on
  the simulator yourself, then carries on (Enter) or skips that screen (S); nothing is captured meanwhile.
  Ctrl+C stops and keeps the map so far. Without a terminal it skips that screen, keeps exploring the rest of the
  app, and says at the end that a sign-in screen was skipped. The agent can also `ask` you one short question.

### Changed

- `@codual/runner` moved to its own repo, codual-ai/runner; Constellation now uses it from npm, at 0.7.0.
- The UIKit current-screen reader (which screen and class a running app shows) lives in `@codual/constellation-code`
  now, beside the SwiftUI linking, ready for UIKit code links.

## @codual/runner 0.3.1 - 2026-12-05

### Added

- `simulator.launch(bundleId, onLine, { arguments, environment })` launches the app with arguments and environment
  variables, as `openApp` does; variable names are checked, and are only set for the app.
- `adviseOnXcode(tool, stderr)`: what to install or select when a tool failed because Xcode isn't there, the same
  advice the runner gives for its own tools.

### Changed

- Messages say "your mobile app", and a folder with no app says so plainly.

## @codual/runner 0.3.0 - 2026-12-02

### Added

- `openApp`'s `launch` may be a function, called as the app is launched.
- A tool that fails because Xcode is missing, or only its command-line tools are in use, says what to install or
  select.

### Changed

- `openApp` finds the app in the folder before claiming or creating the simulator.
- A tool that leaves a process holding its output open no longer keeps the runner waiting.
- The UI-test helper's bundle id is now `ai.codual.runner.helper`, as it serves every tool.

## @codual/runner 0.2.0 - 2026-12-02

### Added

- `openApp(folder, { launch: { arguments, environment } })` launches the app with arguments and environment
  variables.
- Sign-in checks shared by Codual's tools: `isPasswordField` and `hasPasswordField` find a password field by its
  element type, and `checkTyping(text, screen, { into })` says why text may not be typed (`"password-field"` or
  `"field-hop"`).

### Changed

- Installs keep the app already there, and what it stored.

### Security

- Xcode no longer saves the terminal's environment when the UI-test helper is built or run, nor the variables named
  in `createRunner({ secretVariables })` when an app is built. Other variables are still saved when an app is built.
  Older versions may have saved any of them: deleting the runner's whole cache folder while nothing is running clears
  them, and the next builds start fresh.

## @codual/runner 0.1.0 - 2026-11-30

### Added

- First release, published for Codual's other tools too: `createRunner({ name })` builds an iOS app and runs it on
  that tool's own simulator, with a lock so one run holds it at a time. It launches the app with its printed output
  passed on line by line, reads the screen, taps, swipes, types and takes settled screenshots through a UI-test
  helper that ships inside the package, and stops every tool it starts when its process ends, even when killed.
