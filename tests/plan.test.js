import { expect, test } from 'bun:test';
import { onPlan } from '../src/lib/turn.js';

test('a changed plan goes along with the message, and one that’s as it was doesn’t', () => {
	const plan = '1. Look\n2. Change\n';
	for (const same of [undefined, '', '  \n', plan, plan.trim()]) expect(onPlan('Go ahead.', plan, same)).toBe('Go ahead.');
	expect(onPlan('Go ahead.', plan, '1. Look\n')).toMatch(/^Go ahead\.\n\n.*replaces yours:\n\n1\. Look$/);
	expect(onPlan('', plan, '1. Look')).toMatch(/^The plan with my changes/); // only files were sent
});
