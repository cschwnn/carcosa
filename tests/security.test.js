import { afterAll, expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initialMode } from '../src/lib/settings/modes.js';
import { selection } from '../src/lib/settings/models.js';
import { accepts, refuses } from '../src/lib/server/remote/connector.js';

const root = await mkdtemp('/tmp/carcosa-');
afterAll(() => rm(root, { recursive: true, force: true }));

// Home and the system temp folder are resolved when the server modules load.
// Run checks involving real files in a fresh process with its own directories.
test('local session, private socket, temporary files and settings', () => {
	const result = Bun.spawnSync([process.execPath, 'tests/server.js'], {
		env: {
			HOME: root, TMPDIR: root, PATH: process.env.PATH,
			CHAT_AGENTS: join(root, 'agents.json'), CHAT_FILES: join(root, 'files'), CHAT_REMOTE: join(root, 'remote')
		}
	});
	if (result.exitCode) throw new Error(result.stderr.toString());
	expect(result.exitCode).toBe(0);
});

test('project instructions skip links and fall through to regular notes', async () => {
	const { instructions } = await import('../src/lib/server/local.js');
	const repo = join(root, 'project');
	await mkdir(join(repo, '.git'), { recursive: true });
	await mkdir(join(repo, 'src'));
	await writeFile(join(root, 'outside'), 'outside text');
	await symlink('../outside', join(repo, 'AGENTS.md'));
	await writeFile(join(repo, 'CLAUDE.md'), 'root text');
	await writeFile(join(repo, 'src', 'AGENTS.md'), 'nested text');
	const text = await instructions(join(repo, 'src'), ['AGENTS.md', 'CLAUDE.md'], 'rules');
	expect(text).not.toContain('outside text');
	expect(text).toContain('root text');
	expect(text).toContain('nested text');
});

test('private choices require both original IDs even when display names match', () => {
	const picked = { provider: 'one', model: 'pinned' };
	const other = { id: 'two', models: [{ id: 'pinned' }] };
	const original = { id: 'one', models: [{ id: 'replacement', name: 'pinned' }] };
	expect(selection([other], picked, true).model).toBeUndefined();
	expect(selection([other, original], picked, true).model).toBeUndefined();
	original.models.push({ id: 'pinned' });
	expect(selection([other, original], picked, true)).toEqual({ provider: original, model: original.models[1] });
	expect(selection([other], picked, false).provider).toBe(other);
});

test('a new or branched chat never inherits full access', () => {
	expect(['read', 'ask', 'full'].map(initialMode)).toEqual(['read', 'ask', 'ask']);
});

test('model requests enforce HTTPS and reject redirects, including saved addresses', async () => {
	const { addressOf, modelsAt, server } = await import('../src/lib/server/agents/models.js');
	expect(addressOf('localhost:8080')).toBe('http://localhost:8080/v1');
	expect(addressOf('[::1]:8080')).toBe('http://[::1]:8080/v1');
	expect(addressOf('127.0.0.1:8080')).toBe('http://127.0.0.1:8080/v1');
	expect(addressOf('model.example')).toBe('https://model.example/v1');
	const saved = { url: 'http://model.example/v1', key: 'test', category: 'added' };
	expect(() => addressOf(saved.url)).toThrow('HTTPS');
	expect(() => addressOf('http://localhost.example')).toThrow('HTTPS');
	const old = globalThis.fetch;
	const requests = [];
	globalThis.fetch = async (url, options) => {
		requests.push({ url, options });
		return Response.json({ data: [] });
	};
	try {
		const message = { text: 'test', earlier: [], files: [], cwd: root, emit() {} };
		await expect(modelsAt(saved)).rejects.toThrow('HTTPS');
		await expect(server(saved).reply(message)).rejects.toThrow('HTTPS');
		expect(requests).toHaveLength(0);
		const provider = server({ ...saved, url: 'https://model.example/v1' });
		await provider.status();
		await provider.reply(message).catch(() => {}); // no reply in the stub
		expect(requests.map(({ options }) => options.redirect)).toEqual(['error', 'error']);
	} finally {
		globalThis.fetch = old;
	}
});

test('only an explicit relay rejection verifies revocation', async () => {
	const relay = { host: 'relay.example', key: 'test' };
	const open = () => {
		const link = { terminate() {} };
		queueMicrotask(() => link.onerror());
		return link;
	};
	expect(await accepts(relay, open)).toBeNull();
	const probe = (statusCode, body) => refuses(relay, (_url, { headers }) => {
		expect(headers.upgrade).toBe('websocket');
		const req = new EventEmitter();
		req.destroy = () => {};
		req.end = () => {
			if (!statusCode) return req.emit('error', new Error('offline'));
			const res = Object.assign(new EventEmitter(), { statusCode });
			req.emit('response', res);
			res.emit('data', body);
			res.emit('end');
		};
		return req;
	});
	expect(await probe(0)).toBe(false);
	expect(await probe(502, 'Not found')).toBe(false);
	expect(await probe(404, 'No route')).toBe(false);
	expect(await probe(404, 'Not found')).toBe(true);
});
