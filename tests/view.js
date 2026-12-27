import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import http from 'node:http';
import { dress, dressed, isShown, SCRIPT } from '../src/lib/server/view/dress.js';
import { open } from '../src/lib/server/view/index.js';
import { asInput, store } from '../src/lib/server/files.js';
import { asFiles } from '../src/lib/view.js';
import { shownOf } from '../src/lib/turn.js';
import { until } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);

const through = async (...parts) => {
	const out = [];
	for await (const part of dress(parts.map((part) => Buffer.from(part)))) out.push(part);
	return Buffer.concat(out).toString();
};
const TAG = `<script src="${SCRIPT}"></script>`;
assert.equal(await through('<!doctype html><html><he', 'ad lang="é"><title>x</title>', '</head>é<header>'), `<!doctype html><html><head lang="é">${TAG}<title>x</title></head>é<header>`);
assert.equal(await through('<!doctype html><header>x</header>'), `<!doctype html>${TAG}<header>x</header>`);
assert.equal(await through('x'), `${TAG}x`);
const page = (dest, type = 'text/html; charset=utf-8') => isShown({ method: 'GET', headers: { 'sec-fetch-dest': dest } }, { headers: { 'content-type': type } });
assert.deepEqual([page('iframe'), page('document'), page('empty'), page('iframe', 'text/css')], [true, false, false, false]);
assert.deepEqual(dressed({ 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'", 'content-length': '5', a: 'b' }, 'http://chat'), { a: 'b', 'content-security-policy': 'frame-ancestors http://chat', 'cache-control': 'no-store' });

const child = Bun.spawn([process.execPath, '-e', `
	const server = Bun.serve({
		port: 0, hostname: '127.0.0.1',
		fetch(request, server) {
			if (server.upgrade(request, { data: request.headers.get('origin') })) return;
			const { pathname } = new URL(request.url);
			if (pathname === '/away') return Response.redirect('http://localhost:' + server.port + '/there', 302);
			return new Response('<head></head>' + request.headers.get('host') + ' ' + request.headers.get('origin'), { headers: { 'content-type': 'text/html', 'x-frame-options': 'DENY' } });
		},
		websocket: { open: (ws) => void ws.send('from ' + ws.data), message: (ws, text) => void ws.send('heard ' + text) }
	});
	console.log(server.port);
`], { env: { ...process.env, LOCAL_CHAT_AGENT: '1' }, cwd: homedir(), stdout: 'pipe' });
const port = Number(new TextDecoder().decode((await child.stdout.getReader().read()).value));
const chat = 'http://localhost:5999';
try {
	const address = await until(() => open({ port, folder: homedir() }, chat).catch(() => null), 12);
	const own = address.slice(0, -1);
	const ask = (path, headers = {}) =>
		new Promise((resolve, reject) => {
			http.get(own + path, { headers }, (answer) => {
				let text = '';
				answer.on('data', (part) => (text += part)).on('end', () => resolve({ status: answer.statusCode, headers: answer.headers, text }));
			}).on('error', reject);
		});
	const framed = await ask('/', { 'sec-fetch-dest': 'iframe', origin: own });
	assert.equal(framed.text, `<head>${TAG}</head>localhost:${port} http://localhost:${port}`);
	assert.equal(framed.headers['x-frame-options'], undefined);
	assert.equal(framed.headers['content-security-policy'], `frame-ancestors ${chat}`);
	const plain = await ask('/', { 'sec-fetch-dest': 'document' });
	assert.equal(plain.headers['x-frame-options'], 'DENY');
	assert.ok(!plain.text.includes(TAG));
	assert.equal((await ask('/away')).headers.location, `${own}/there`);
	assert.match((await ask(SCRIPT)).text, /carcosa/);
	assert.equal((await ask('/', { host: 'evil.example' })).status, 403);
	assert.equal(await open({ port, folder: homedir() }, chat), address);
	await assert.rejects(open({ port, folder: '/elsewhere' }, chat), /isn’t running/);

	const heard = [];
	const link = new WebSocket(address.replace('http', 'ws'), { headers: { origin: own } });
	link.onmessage = ({ data }) => heard.push(data);
	link.onopen = () => link.send('hello');
	await until(() => heard.length === 2);
	assert.deepEqual(heard.sort(), [`from http://localhost:${port}`, 'heard hello']);
	link.close();
} finally {
	child.kill();
}

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).buffer;
const about = { name: 'button.cta', text: 'Go', selector: 'main > button', file: 'src/+page.svelte:4', box: [1.4, 2, 30, 40], window: [390, 844], scrolled: 0, styles: [['color', 'red']], html: '<button>```</button>', path: '/a' };
const files = asFiles({ about, image: png }, 4321);
assert.deepEqual(files.map(({ name }) => name), ['button-cta.mark.png', 'button-cta.mark.md']);
assert.deepEqual(shownOf(files).map(({ name }) => name), ['button-cta.mark.png']);
const note = await files[1].text();
for (const part of ['http://localhost:4321/a', '`main > button`', 'src/+page.svelte:4', '30 × 40 px, 1 from the left', 'color: red']) assert.ok(note.includes(part), part);
assert.equal(note.match(/```/g).length, 2);
assert.deepEqual(asFiles({ about: { name: { a: 1 }, box: 'x', styles: [null] }, image: new ArrayBuffer(8) }, 1).map(({ name }) => name), ['element.mark.md']);

const kept = await Promise.all(files.map((file) => store(file, true)));
const input = await asInput('smaller please', kept.map(({ id }) => id), []);
assert.match(input.words, /^smaller please\n\nAttached to this message[^]*button-cta\.mark\.png\n\n<marked>\n[^]*main > button[^]*<\/marked>$/);
assert.deepEqual(input.files.map(({ name }) => name), ['button-cta.mark.png']);
assert.equal((await asInput('just words', [], [])).words, 'just words');

process.exit(0);
