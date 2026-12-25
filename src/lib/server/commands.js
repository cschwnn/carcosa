// Commands for the programs, typed after a / in the message. Each program's module lists the ones it has:
//   name, about: as shown in the list, and `also`, other names for the same one
//   acts:        it changes files or runs commands, so not in a chat that's read only
//   needs:       'copy' if it's about the program's own copy of the chat, so there has to be one
// These here are longer messages in the chat's own words. Claude Code's own review commands run git without
// a question, and can't ask one. This way every command they need goes past the person.

const CHANGES = '`git status --short; git diff HEAD`';

const LONG = {
	review: ({ words }) => `Review the changes in this folder that aren't committed yet.
See them with one command, ${CHANGES}, then read as much of the files around them as you need.
Look for real problems: bugs, cases that were forgotten, things that break for the code that uses this. Leave out matters of taste.
Don't change anything. List what you found, worst first: the file and line, what goes wrong and when, and how to fix it.
If you found nothing, say so in one line. ${words && `\n\nWhat they asked for in particular: ${words}`}`,

	'security-review': ({ words }) => `Review the changes in this folder that aren't committed yet for security problems.
See them with one command, ${CHANGES}, then follow the data through the files around them.
Look for ways in that someone could really use: injection, missing checks of who may do what, leaked secrets, unsafe paths, unsafe parsing.
Don't change anything. List what you found, worst first: the file and line, how it could be used, and how to fix it. Leave out what's only theoretical.
If you found nothing, say so in one line. ${words && `\n\nWhat they asked for in particular: ${words}`}`,

	init: ({ words, notes }) => `Write ${notes} at the top of this project: short notes for a coding assistant that sees it for the first time.
Look through the project first, and check things instead of guessing. Put in how to build, run and test it, including a single test,
how the parts fit together where that takes several files to see, and conventions that aren't obvious.
Leave out what the file names already say, and general advice. Keep it under 60 lines.
If the file is already there, improve it and keep what's still true. ${words && `\n\nWhat they asked for in particular: ${words}`}`
};

/** `notes` is the file in which a project keeps its notes for this program. `asks` says that even looking at the changes takes a command that asks. */
export const long = ({ notes, asks }) => [
	{ name: 'review', also: ['code-review'], about: 'Look for bugs in the changes that aren’t committed yet', acts: asks },
	{ name: 'security-review', about: 'Look for security problems in those changes', acts: asks },
	{ name: 'init', about: `Write ${notes}, a project’s notes for the model`, acts: true }
];

/** The message that such a command stands for, or null if it isn't one of these. */
export const inFull = (name, about) => (Object.hasOwn(LONG, name) ? LONG[name](about).trim() : null);

/** What's said after the chat was made shorter. */
export const compacted = (by, sizes) =>
	`Done. ${by} now works from a summary of this chat${sizes ? ` (${sizes})` : ''}, which leaves room to go on. What you see here stays as it was.`;
