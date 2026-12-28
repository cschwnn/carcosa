import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { abilitiesOf, changes, effortIn, modeFor, modeIn, modesOf } from '../src/lib/settings/abilities.js';
import { initialMode, mayChange, MODES } from '../src/lib/settings/modes.js';

const roots = [];
afterAll(() => Promise.all(roots.map((root) => rm(root, { recursive: true, force: true }))));

const agent = abilitiesOf({ usage() {}, commands() {}, plans: true });
const hasty = abilitiesOf({});
const talker = abilitiesOf({ where: 'localhost:1234' });

test('a model never gets more than was asked for, or than it can have', () => {
	const ids = MODES.map(({ id }) => id);
	expect(modesOf(agent).map(({ id }) => id)).toEqual(ids);
	expect(modesOf(talker).map(({ name }) => name)).toEqual(['Only talks']);
	expect(modesOf(hasty).map(({ id }) => id)).toEqual(['read', 'ask', 'full']);
	expect([modeFor(hasty, 'plan'), modeFor(talker, 'plan')]).toEqual(['read', 'read']);
	expect(ids.filter(mayChange)).toEqual(['ask', 'full']);
	expect(['read', 'plan', 'ask', 'full', undefined].map(initialMode)).toEqual(['read', 'plan', 'ask', 'ask', 'ask']);
	expect([changes(agent), changes(talker), changes(undefined)]).toEqual([true, false, false]);
	for (const wanted of [...ids, 'other', undefined]) {
		expect(modeIn(talker, wanted).name).toBe('Only talks');
		expect(modeFor(talker, wanted)).toBe('read');
		expect(modeFor(agent, wanted)).toBe(ids.includes(wanted) ? wanted : 'read');
		expect(modeFor(agent, wanted, { kind: 'review' })).toBe('read');
		expect(modeIn({ works: true, modes: ['read', 'ask'] }, wanted).id).toBe(['ask', 'full'].includes(wanted) ? 'ask' : 'read');
	}
	const model = { effort: 'low', efforts: [{ id: 'low' }, { id: 'high' }] };
	expect([effortIn(model, 'high'), effortIn(model, 'gone'), effortIn({ efforts: [] }, 'high')]).toEqual(['high', 'low', undefined]);
});

test('only abilities.js decides what a model can do', async () => {
	const allowed = {
		'lib/settings/abilities.js': /./,
		'lib/settings/modes.js': /./,
		'lib/server/agents/index.js': /name, category = 'agents', where/,
		'lib/server/agents/models.js': /where: address\.host|const found = category/,
		'lib/settings/Agents.svelte': /entry\.where/
	};
	const signs = [
		/\bMODES\b/,
		/\.talks\b|[{,]\s*talks\s*[,}]\s*=/,
		/(program|provider|entry|picked|one)\.where\b|[{,]\s*where\s*[,}].*=\s*(await\s+)?(program|provider|entry)/,
		/['"`>](Read only|Plans first|Asks first|Full access|Only talks)['"`<]/,
		/\b(provider|program|entry|id|by)(\.id)?\s*[!=]==\s*['"](codex|claude|antigravity|ollama|lmstudio|llamacpp)['"]/,
		/\bcategory\s*[!=]==\s*['"](agents|local)['"]/
	];
	const root = new URL('../src/', import.meta.url).pathname;
	const found = [];
	for (const file of (await readdir(root, { recursive: true })).filter((name) => /\.(js|svelte)$/.test(name))) {
		for (const [i, line] of (await readFile(join(root, file), 'utf8')).split('\n').entries()) {
			if (/^\s*(\/\/|\*|\/\*)/.test(line) || allowed[file]?.test(line)) continue;
			if (signs.some((sign) => sign.test(line))) found.push(`${file}:${i + 1} ${line.trim()}`);
		}
	}
	expect(found).toEqual([]);
});

test('every panel offers what the model can do, and the server holds to it', async () => {
	const root = await realpath(await mkdtemp('/tmp/carcosa-'));
	roots.push(root);
	const child = Bun.spawn([process.execPath, 'tests/abilities.js'], {
		env: { HOME: root, TMPDIR: root, PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null' },
		stdout: 'inherit',
		stderr: 'pipe'
	});
	const [said, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
	if (code) throw new Error(said);
}, 60_000);
