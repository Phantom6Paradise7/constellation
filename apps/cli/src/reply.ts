export const HELP = `Map every screen of your mobile app and how the screens connect.

Usage:
  constellation run [folder] [--screenshot <file>]
      Build the iOS app in the folder, open it on Codual's own simulator and print what is on screen.
  constellation explore [folder] [--minutes 10] [--focus everything|journey|edges] [--agent claude|codex]
                        [--out <folder>] [--allow-token-command]
      Let your coding agent explore the app, then write the map and its screenshots to .constellation
      (or --out), and check it against the app's code. A map already there is carried on from.
      Before a project's token command first runs, you are asked; --allow-token-command runs it for this
      run without asking, for when there is no terminal.
  constellation check [folder] [--out <folder>]
      Tie the map to the app's SwiftUI and UIKit code again without exploring: the view behind each screen,
      the line behind each link, and the SwiftUI screens not reached yet.
  constellation map [folder] [--out <folder>]
      Show the map in .constellation (or --out) in your browser, from a local server, and keep it current.
  constellation [options]

Options:
  --help, -h       Show this help.
  --version, -v    Show the version.`;

const HELP_FLAGS: ReadonlySet<string> = new Set(["--help", "-h"]);
const VERSION_FLAGS: ReadonlySet<string> = new Set(["--version", "-v"]);

const SEE_HELP = "Run constellation --help to see the options.";
// Node quotes the option it couldn't parse first in its message, as '--name' or '--name <value>'.
const QUOTED_OPTION = /'(-[^' ]*)/;

export type Reply = { ok: true; text: string } | { ok: false; error: string };

/** Whether the arguments ask for the help, wherever the flag is: after a command too. */
export const asksForHelp = (args: readonly string[]) => args.some((arg) => HELP_FLAGS.has(arg));

/** What the command prints for its arguments; with none, it shows the help. */
export function reply(args: readonly string[], version: string): Reply {
  const [only, ...rest] = args;
  if (only === undefined || asksForHelp(args)) return { ok: true, text: HELP };
  if (rest.length === 0 && VERSION_FLAGS.has(only)) return { ok: true, text: version };
  return {
    ok: false,
    error: `Unknown arguments: ${args.join(" ")}. ${SEE_HELP}`,
  };
}

/** What a failed command prints: one plain sentence for an option that couldn't be parsed, else the error's own. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const option = QUOTED_OPTION.exec(error.message)?.[1];
  const code = "code" in error ? error.code : undefined;
  if (option !== undefined && code === "ERR_PARSE_ARGS_UNKNOWN_OPTION")
    return `Unknown option ${option}. ${SEE_HELP}`;
  if (option !== undefined && code === "ERR_PARSE_ARGS_INVALID_OPTION_VALUE")
    return `${option} needs a value. ${SEE_HELP}`;
  return error.message;
}
