import { expect, test } from 'bun:test';
import { nextItem } from '../src/lib/numbered.js';

const enter = (text, at = text.length) => {
	const next = nextItem(text, at);
	return next && text.slice(0, next.from) + next.text + text.slice(at);
};

test('a new line in a numbered list begins with the next number', () => {
	expect(enter('1. one')).toBe('1. one\n2. ');
	expect(enter('1. one\n2. two')).toBe('1. one\n2. two\n3. ');
	expect(enter('9) nine')).toBe('9) nine\n10) ');
	expect(enter('  3.  three')).toBe('  3.  three\n  4.  ');
	expect(enter('1.раз')).toBe('1.раз\n2.');
	expect(enter('1. onetwo', 6)).toBe('1. one\n2. two');
	expect(enter('1. one\nafter', 6)).toBe('1. one\n2. \nafter');
});

test('an empty item ends the list', () => {
	expect(enter('1. one\n2. ')).toBe('1. one\n');
	expect(enter('1.')).toBe('');
});

test('anything else stays as it is', () => {
	for (const text of ['', 'one', '\n', '1. one\n', '3.14 is pi', '2027. A year', 'on 1. May', '- one']) expect(enter(text)).toBe(null);
	expect(enter('1. one', 0)).toBe(null);
	expect(enter('1. one', 1)).toBe(null);
	expect(enter('\n1. one', 0)).toBe(null);
});
