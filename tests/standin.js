import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const model = (name) => ({ value: name.toLowerCase(), resolvedModel: `claude-${name.toLowerCase()}`, displayName: name, description: `${name} for tests`, supportsEffort: true, supportedEffortLevels: ['low', 'high'] });
const MODELS = [{ ...model('Large'), value: 'default' }, model('Large'), model('Small')];

export async function standIn() {
	const bin = join(homedir(), 'bin');
	await mkdir(bin, { recursive: true });
	await writeFile(
		join(bin, 'claude'),
		`#!${process.execPath}
import { writeFileSync, appendFileSync, existsSync } from 'node:fs';
if (process.argv[2] === 'plugin') process.exit(console.log('[]') ?? 0);
const say = (message) => console.log(JSON.stringify(message));
const session = process.argv.includes('--resume') ? process.argv[process.argv.indexOf('--resume') + 1] : crypto.randomUUID();
say({ type: 'system', subtype: 'init', session_id: session });
let allowed;
async function answer(all) {
	appendFileSync(${JSON.stringify(join(homedir(), 'heard.txt'))}, JSON.stringify({ cwd: process.cwd(), text: all, resumed: process.argv.includes('--resume'), planning: process.argv.includes('plan') }) + '\\n');
	const text = all.split(/<\\/(?:arena|copy|folder|memory|changed|review|fix|handover|mode|earlier)>/).pop();
	const write = (which) => [...text.matchAll(which)].forEach(([, file, words]) => writeFileSync(file, words + '\\n'));
	write(/write (\\S+) (\\w+)/g);
	const wait = text.match(/wait (\\d+)/);
	if (wait) await new Promise((done) => setTimeout(done, Number(wait[1])));
	write(/later (\\S+) (\\w+)/g);
	if (/\\bask\\b(?! for)/.test(text)) {
		say({ type: 'control_request', request_id: 'q', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'true' } } });
		await new Promise((done) => (allowed = done));
	}
	const reply = text.match(/say "([^"]*)"/)?.[1].replaceAll('\\\\n', '\\n') ?? 'did it';
	const parts = reply.match(/[\\s\\S]{1,7}/g);
	for (const event of [{ type: 'message_start', message: { model: 'stand-in' } }, { type: 'content_block_start', content_block: { type: 'text' } }, ...parts.map((text) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text } })), { type: 'message_stop' }]) say({ type: 'stream_event', event });
	say({ type: 'assistant', uuid: crypto.randomUUID(), message: { content: [] } });
	say({ type: 'result', subtype: 'success', is_error: /\\b(fail|limit)\\b/.test(text), num_turns: 1, result: /\\bfail\\b/.test(text) ? 'It went wrong.' : /\\blimit\\b/.test(text) ? 'You’ve hit your limit · resets 3pm' : reply });
}
for await (const line of console) {
	const { type, request, request_id, response, message } = JSON.parse(line);
	if (request?.subtype === 'get_usage' && existsSync(${JSON.stringify(join(homedir(), 'no-usage'))})) process.exit(1);
	if (type === 'control_request') say({ type: 'control_response', response: { request_id, response: { mcpServers: [], models: ${JSON.stringify(MODELS)} } } });
	if (type === 'control_response') allowed?.();
	if (type === 'user') answer(message.content[0].text);
}
`
	);
	await chmod(join(bin, 'claude'), 0o755);
	process.env.PATH = `${bin}:${process.env.PATH}`;
}

export async function until(check, seconds = 8) {
	for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((done) => setTimeout(done, 40))) {
		const found = await check();
		if (found) return found;
	}
	throw new Error(`Waited too long for ${check}`);
}
