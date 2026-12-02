/** Shows a command from a project's file so that what the person reads is what would run, with nothing hidden. */

// Characters that move the cursor, hide text or reorder it.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const INVISIBLE_MARK = "�";
const RUN_OF_SPACES = /\p{Zs}+/gu;
/** A longer command can't be read whole at a glance. */
export const LONGEST_SHOWN = 300;

/** Each invisible character as a visible mark, so a command can't fake the text around it. */
const withInvisibleMarked = (command: string) => command.replace(INVISIBLE, INVISIBLE_MARK);

/** A run of spaces as one, so padding can't push part of a command out of sight. */
const withSpacesAsOne = (command: string) => command.replace(RUN_OF_SPACES, " ");

export const isTooLongToShow = (command: string) => command.length > LONGEST_SHOWN;

/** The command as the person is shown it. */
export const shownCommand = (command: string) => withSpacesAsOne(withInvisibleMarked(command));
