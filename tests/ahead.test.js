import { expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compileModule } from 'svelte/compiler';

const { js } = compileModule(await readFile(join(import.meta.dir, '../src/lib/ahead.svelte.js'), 'utf8'), { filename: 'ahead.svelte.js', generate: 'client' });
const place = await mkdtemp(join(import.meta.dir, '../node_modules/.ahead-'));
await writeFile(join(place, 'ahead.js'), js.code);
const { ahead } = await import(join(place, 'ahead.js'));
const within = compileModule("import { ahead } from './ahead.js'; export function shortLived() { let list; $effect.root(() => void (list = ahead()))(); return list; }", { filename: 'within.svelte.js', generate: 'client' });
await writeFile(join(place, 'within.js'), within.js.code);
const { shortLived } = await import(join(place, 'within.js'));
await rm(place, { recursive: true });

const later = () => {
	const all = {};
	all.promise = new Promise((done, fail) => Object.assign(all, { done, fail }));
	return all;
};
const without = (one) => (all) => all.filter((other) => other !== one);

test('a change shows before the server has answered', async () => {
	const list = ahead();
	await list.look(async () => ['a', 'b']);
	const answer = later();
	const work = list.do(without('a'), () => answer.promise);
	expect(list.now).toEqual(['b']);
	answer.done(['b', 'c']);
	await work;
	expect(list.now).toEqual(['b', 'c']);
});

test('one that fails is taken back, and the others stay', async () => {
	const list = ahead();
	await list.look(async () => ['a', 'b', 'c']);
	const [first, second] = [later(), later()];
	const failing = list.do(without('a'), () => first.promise);
	const working = list.do(without('b'), () => second.promise);
	expect(list.now).toEqual(['c']);
	first.fail(new Error('No.'));
	await expect(failing).rejects.toThrow('No.');
	expect(list.now).toEqual(['a', 'c']);
	second.done(['a', 'c']);
	await working;
	expect(list.now).toEqual(['a', 'c']);
});

test('an answer from before a change doesn’t bring back what it took away', async () => {
	const list = ahead();
	await list.look(async () => ['a', 'b']);
	const old = later();
	const looking = list.look(() => old.promise);
	await list.do(without('a'), async () => ['b']);
	old.done(['a', 'b']);
	await looking;
	expect(list.now).toEqual(['b']);
});

test('it goes on after the panel it began in is closed', async () => {
	const list = shortLived();
	await list.look(async () => ['a', 'b']);
	expect(list.now).toEqual(['a', 'b']);
	await list.do(without('a'), async () => ['b']);
	expect(list.now).toEqual(['b']);
});

test('it says why there’s nothing to show, until there is', async () => {
	const list = ahead();
	await list.look(() => Promise.reject(new Error('No answer.')));
	expect([list.now, list.problem]).toEqual([null, 'No answer.']);
	await list.look(async () => []);
	expect([list.now, list.problem]).toEqual([[], '']);
});

test('only Loading.svelte says that something is loading', async () => {
	const own = [];
	for await (const file of new Bun.Glob('**/*.svelte').scan(join(import.meta.dir, '../src'))) {
		if (!file.endsWith('Loading.svelte') && /(Looking|Loading|One moment)…/.test(await readFile(join(import.meta.dir, '../src', file), 'utf8'))) own.push(file);
	}
	expect(own).toEqual([]);
});
