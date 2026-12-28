import { expect, test } from 'bun:test';
import { timeLeft } from '../src/lib/when.js';
import { startsOver } from '../src/lib/settings/usage.js';

const MINUTE = 60_000;

test('how long until a limit starts over', () => {
	const after = (minutes) => timeLeft(minutes * MINUTE, 0);
	expect([0, 1, 59.5, 60, 130, 1440, 3600].map(after)).toEqual(['any moment now', 'in 1 min', 'in 1 h', 'in 1 h', 'in 2 h 10 min', 'in 1 day', 'in 2 days 12 h']);
	const now = new Date(2026, 11, 28, 20, 28).getTime();
	expect(startsOver({ resets: now + 130 * MINUTE }, now)).toBe('starts over today at 22:38, in 2 h 10 min');
	expect(startsOver({ resets: now - 1 }, now)).toBe('');
});
