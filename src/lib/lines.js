// What the status row says when the model hasn't reported anything for a while.
// These only describe waiting. Anything specific comes from the model itself.

// [after this many ms of quiet, line]
const START = [
	[0, 'Processing'],
	[900, 'Reading your message'],
	[3200, 'Thinking it through'],
	[7500, 'Working out an answer'],
	[14000, 'Still thinking'],
	[28000, 'This one is taking a while'],
	[60000, 'Still working on it']
];
const AFTER_STEP = [
	[2200, 'Going over what it found'],
	[6500, 'Putting it together'],
	[14000, 'Still thinking'],
	[28000, 'This one is taking a while'],
	[60000, 'Still working on it']
];
const AFTER_NOTE = [
	[4500, 'Thinking it through'],
	[10000, 'Working out the details'],
	[18000, 'Still thinking'],
	[32000, 'This one is taking a while'],
	[60000, 'Still working on it']
];

/** The line for a quiet moment, or undefined to leave the last step showing. */
export function quietLine(turn, quiet) {
	const last = turn.stages.at(-1);
	const lines = !last ? START : last.kind === 'tool' ? AFTER_STEP : AFTER_NOTE;
	return lines.findLast(([after]) => quiet >= after)?.[1];
}
