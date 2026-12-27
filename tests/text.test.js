import { expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

test('text sizes come from layout.css', async () => {
	const root = new URL('../src/', import.meta.url).pathname;
	const found = [];
	for (const file of (await readdir(root, { recursive: true })).filter((name) => /\.(svelte|css)$/.test(name))) {
		for (const [i, line] of (await readFile(join(root, file), 'utf8')).split('\n').entries()) {
			if (file === 'lib/ModePicker.svelte' && /font-size: 10px/.test(line)) continue;
			if (/\btext-\[\d+px\]|font-size:\s*[^;]*\dpx|leading-(4|5|\[18px\])\b/.test(line)) found.push(`${file}:${i + 1} ${line.trim()}`);
		}
	}
	expect(found).toEqual([]);
});
