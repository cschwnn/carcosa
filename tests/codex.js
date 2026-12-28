import assert from 'node:assert/strict';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { reply } from '../src/lib/server/agents/codex.js';

assert.match(homedir(), /^\/tmp\/carcosa-[\w-]+$/);

const bin = join(homedir(), 'bin');
await mkdir(bin, { recursive: true });
await writeFile(
	join(bin, 'codex'),
	`#!${process.execPath}
if (process.argv.includes('mcp')) process.exit(console.log('[]') ?? 0);
for await (const line of console) {
	const { id, method } = JSON.parse(line);
	if (method === 'thread/resume') process.exit(1);
	if (id) console.log(JSON.stringify({ id, result: { data: [] } }));
}
`
);
await chmod(join(bin, 'codex'), 0o755);
process.env.PATH = `${bin}:${process.env.PATH}`;

const nothing = () => {};
const answer = reply({
	text: 'hello',
	files: [],
	earlier: [],
	from: { thread: 'thread', at: 'somewhere', branch: false },
	mode: 'read',
	temporary: false,
	cwd: homedir(),
	signal: new AbortController().signal,
	emit: nothing,
	ask: async () => false,
	takes: nothing,
	switches: nothing
});
const late = new Promise((_, reject) => setTimeout(reject, 10_000, new Error('It never ended.')));
await assert.rejects(Promise.race([answer, late]), /Codex stopped unexpectedly/);

process.exit(0);
