export const HELP = `Map every screen of your mobile app and how the screens connect.

Usage:
  constellation run [folder] [--screenshot <file>]
      Build the iOS app in the folder, open it on Codual's own simulator and print what is on screen.
  constellation explore [folder] [--minutes 10] [--focus everything|journey|edges] [--agent claude|codex]
                        [--out <folder>]
      Let your coding agent explore the app, then write the map and its screenshots to .constellation
      (or --out), and check it against the app's code. A map already there is carried on from.
  constellation check [folder] [--out <folder>]
      Tie the map to the app's SwiftUI code again without exploring: the view behind each screen, the line
      behind each link, and the screens not reached yet.
  constellation map [folder]
      Show the map in .constellation in your browser, from a local server, and keep it current.
  constellation [options]

Options:
  --help, -h       Show this help.
  --version, -v    Show the version.`;

const HELP_FLAGS: ReadonlySet<string> = new Set(["--help", "-h"]);
const VERSION_FLAGS: ReadonlySet<string> = new Set(["--version", "-v"]);

export type Reply = { ok: true; text: string } | { ok: false; error: string };

/** What the command prints for its arguments; with none, it shows the help. */
export function reply(args: readonly string[], version: string): Reply {
  const [only, ...rest] = args;
  if (only === undefined || (rest.length === 0 && HELP_FLAGS.has(only))) return { ok: true, text: HELP };
  if (rest.length === 0 && VERSION_FLAGS.has(only)) return { ok: true, text: version };
  return {
    ok: false,
    error: `Unknown arguments: ${args.join(" ")}. Run constellation --help to see the options.`,
  };
}
