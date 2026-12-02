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

## Signing in

Constellation never types a password. When exploring reaches a screen with a password field, it waits and asks
you in the terminal:

```text
Sign in on the simulator. When you're fully signed in, press Enter. Press S to skip this screen.
```

Nothing on screen is read or captured until you answer. After Enter, exploring carries on from the screen you
reached, and the map links the sign-in screen to it. Constellation knows a password field by its type, a secure text
field, not by its words. Ctrl+C stops exploring and keeps the map found so far. Without a terminal to ask
in, exploring stops at that screen instead. Your coding agent
can ask you other things the same way, one short question at a time, with its `ask` tool.

To explore without being asked, get past your app's sign-in in one of these ways:

1. **Test mode.** Launch arguments or environment variables that make your app skip signing in.
2. **Your last session.** New builds install over the app on Constellation's simulator, so a session your app
   keeps (in Keychain or user defaults) stays signed in from one run to the next, including one you signed in to
   when asked.
3. **A token** your app reads at launch, in debug builds only.

Set it up in `constellation.json` beside your project:

```json
{
  "login": {
    "launchArguments": ["-skipSignIn", "YES"],
    "environment": { "UI_TEST_MODE": "1" },
    "token": "env:CONSTELLATION_AUTH_TOKEN"
  }
}
```

Every field is optional. The token is read from the environment only; a token written in the file is refused.

A token that expires quickly can come from a command instead of a variable (give one or the other, not both):

```json
{ "login": { "tokenCommand": "./scripts/test-token.sh" } }
```

Constellation runs the command in your project folder each time it launches your app, once the app is built, and
passes the one line it prints as the token. The command goes through the shell exactly as you wrote it, like an npm
script, so explore only projects whose `constellation.json` you trust. It has 30 seconds. If it fails, takes longer,
or prints nothing or more than one line, exploring stops with a message that names the command. What it prints is
never shown or saved; what it writes to stderr is shown when it fails, so keep the token out of that. Those
messages show the command as written, so don't write a password or key in it: have the script read them from where
you keep them. It runs without a terminal, so it can't ask you anything.

Xcode saves the environment your app is built with, so Constellation builds it without `CONSTELLATION_AUTH_TOKEN`
and the variable `token` names; a token command runs after the build. Any other secret in your terminal is still saved, in
`~/Library/Caches/codual-constellation`, when your app is built.

With `token` or `tokenCommand`, your app is launched with the environment variable `CONSTELLATION_AUTH_TOKEN`.
Read it in debug builds only, so it is compiled out of release builds:

```swift
// SwiftUI
#if DEBUG
if let token = ProcessInfo.processInfo.environment["CONSTELLATION_AUTH_TOKEN"] { Session.shared.signIn(token: token) }
#endif
```

```kotlin
// Compose, once Constellation runs Android apps: read the launch intent's extra of the same name.
if (BuildConfig.DEBUG) {
    intent.getStringExtra("CONSTELLATION_AUTH_TOKEN")?.let { session.signIn(token = it) }
}
```

```js
// React Native: in AppDelegate, inside `#if DEBUG`, pass it on as a prop:
//   self.initialProps = ["authToken": ProcessInfo.processInfo.environment["CONSTELLATION_AUTH_TOKEN"] ?? ""]
if (__DEV__ && props.authToken) session.signIn(props.authToken);
```

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
