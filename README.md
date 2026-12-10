# Codual Constellation

Constellation maps every screen of your mobile app and how the screens connect. Your own coding agent explores the
running app on a simulator; Constellation records each screen, each tap that leads to another screen, and the
code behind them.

```sh
constellation explore path/to/MyApp   # build the app, explore it, write the map
constellation map path/to/MyApp       # look at the map in your browser
```

The map is one JSON file with a folder of screenshots. It is written the same way every time, so it diffs cleanly
in git.

## Status

Early. The `constellation` command is not on npm yet, so you run it from a clone of this repository (below). It
builds and runs your app with [`@codual/runner`](https://github.com/codual-ai/runner), published from its own
repository.

## What you need

- macOS with Xcode and an iOS simulator runtime.
- Node.js 22.12 or later, and pnpm.
- One coding agent, installed, on your `PATH` and signed in: `claude` or `codex`.
- Your app's folder, with one `.xcworkspace` or one `.xcodeproj` in it.

## First run

```sh
git clone https://github.com/codual-ai/constellation.git
cd constellation
pnpm install
pnpm build
alias constellation="node $PWD/apps/cli/dist/cli.js"

constellation explore path/to/MyApp
constellation map path/to/MyApp
```

`explore` builds your app, opens it on Constellation's own simulator and lets the agent explore for up to 10
minutes. When it stops, it writes the map and prints what it found, what it spent and where the map is, like this:

```text
Explored for 10 min 20 s: 14 screens, 22 links, 87 actions, cost $1.84.
The time limit was reached.
Map: /path/to/MyApp/.constellation/constellation.map.json
```

The map is written once, when exploring stops. To update it after your app changes, run `explore` again: it
carries on from the map already there, and only adds to it. Delete `.constellation` to start fresh.

## Commands

Every command takes your app's folder, or uses the current folder.

### `constellation explore [folder]`

| Option      | Default          | What it does                                                               |
| ----------- | ---------------- | -------------------------------------------------------------------------- |
| `--agent`   | `claude`         | The agent that explores: `claude` or `codex`.                              |
| `--minutes` | `10`             | The time limit, up to 240. Time spent waiting for you isn't counted.       |
| `--focus`   | `everything`     | `everything` (as many screens as it can), `journey` (the main path a new user takes) or `edges` (empty states, errors, cancel paths). |
| `--out`     | `.constellation` | The folder the map and its screenshots are written to.                     |

Exploring also stops after 200 actions, after 25 actions in a row that find no new screen, when nothing is left
to try, or when you press Ctrl+C. The map found so far is written each time.

The agent can only look, tap, go back, type, ask you a question and say it's done. Constellation refuses to tap
anything that looks like it could delete, pay or send something, and lists what it skipped.

To learn which view controller shows each screen, Constellation tries to attach Apple's debugger (`lldb`, part of
Xcode) to the app on its own simulator, and asks it each time a new screen appears. Your app isn't changed. If it
can't attach, it says why and keeps exploring, without linking UIKit screens to their code.

### `constellation check [folder]`

Ties the map to your app's SwiftUI and UIKit code without exploring again: the view behind each screen, the line
behind each link, and the SwiftUI screens in your code that weren't reached. `explore` runs this at the end. Takes
`--out` too.

### `constellation map [folder]`

Shows the map in your browser, as a gallery of every screen or as a map to pan and zoom. It is served from your
machine only, and the page updates when the map file changes. Ctrl+C stops it. Takes `--out` too.

### `constellation run [folder]`

Builds the app, opens it on the simulator and prints what is on screen. No agent is used, so it costs nothing: a
quick way to see that your app builds. `--screenshot <file>` also saves a PNG of the screen.

## What it costs

Constellation is free. The agent runs under your own account, and you pay for what it uses there.

- `claude` is started with a spending limit of $5 for one exploration. The summary prints the cost.
- `codex` has no spending limit. The time and action limits hold it, and the summary prints the tokens used.

## Where things go

| What                   | Where                                                               |
| ---------------------- | ------------------------------------------------------------------- |
| The map                | `.constellation/constellation.map.json` in your app's folder        |
| Screenshots            | `.constellation/images/`, as WebP files named by their contents     |
| Builds of your app     | `~/Library/Caches/codual-constellation`                             |

Set `CONSTELLATION_CACHE_DIR` to keep the builds somewhere else.

Constellation creates and uses its own simulator, named `Codual Constellation iPhone`. It never boots, changes or
shuts down any other simulator. One run uses it at a time. The Simulator window isn't opened for you:
run `open -a Simulator` to watch, or to sign in.

## Signing in

Constellation never types a password. At a screen with a password field, it waits and asks you in the terminal:

```text
Sign in on the simulator. When you're fully signed in, press Enter. Press S to skip this screen.
```

While it waits, nothing on screen is read or captured. After Enter, exploring carries on from the screen you
reached. Without a terminal to ask in, it skips that
screen, keeps exploring the rest of the app, and says at the end that a sign-in screen was skipped.

New builds install over the app already on the simulator, so a session your app keeps stays signed in from one
run to the next. To get past sign-in without being asked, add a `constellation.json` to your app's folder:

```json
{
  "login": {
    "launchArguments": ["-skipSignIn", "YES"],
    "environment": { "UI_TEST_MODE": "1" },
    "token": "env:MY_TEST_TOKEN"
  }
}
```

| Field             | What it does                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `launchArguments` | Arguments your app is launched with, such as a test mode that skips sign-in.               |
| `environment`     | Environment variables your app is launched with.                                           |
| `token`           | `env:NAME`: the variable in your terminal that holds a token. A token written in the file is refused. |
| `tokenCommand`    | A shell command that prints a fresh token on one line, for tokens that expire quickly. Use this or `token`, not both. |

Every field is optional. With `token` or `tokenCommand`, your app is launched with the environment variable
`CONSTELLATION_AUTH_TOKEN`. Read it in debug builds only:

```swift
#if DEBUG
if let token = ProcessInfo.processInfo.environment["CONSTELLATION_AUTH_TOKEN"] { Session.shared.signIn(token: token) }
#endif
```

The token command runs through the shell in your app's folder each time the app is launched, and has 30 seconds.
What it prints is never shown or saved.

The first time a project's token command would run, Constellation shows it and asks:

```text
This project's constellation.json wants to run a command to get a sign-in token:
  ./scripts/test-token.sh
Run it? (y/n)
```

Your answer is remembered for that project and that exact command. An edited script isn't asked about again, and
a command over 300 characters is never offered. Without a terminal, pass `--allow-token-command` to allow it for
that run. Building a project also runs its build scripts, so only explore projects you trust.

Xcode saves the environment your app is built with. Constellation builds without `CONSTELLATION_AUTH_TOKEN` and
the variable `token` names, but any other secret in your terminal is still saved in the cache folder.

## Limits

- **Code links need SwiftUI or UIKit in Swift.** "This screen is this view, at this line" is found by matching the
  text on screen to the text in your code, in its default language only. A UIKit screen is linked to the Swift class
  of its view controller instead, when that class is declared once; which line opens it isn't found yet, and
  Objective-C isn't read. The map and screenshots are still made.
- **Nothing is tied to your commits.** The map changes only when you run `explore` or `check`.

## Packages

- `packages/core`: the map file format.
- `packages/explore`: the tools the agent explores with, over MCP, and the map they record.
- `packages/code`: the code check, which ties the map to your app's SwiftUI and UIKit code.
- `packages/server`: the local server behind the map page.
- `apps/web`: the map page in your browser.
- `apps/cli`: the `constellation` command.

## Contributing

Bugs, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem,
see [SECURITY.md](SECURITY.md).

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
