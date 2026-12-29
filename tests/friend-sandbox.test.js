import { test, expect } from 'bun:test';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { folderSandbox, startGuestServer } from '../src/lib/server/friend-sandbox.js';

const codex = Bun.which('codex');
test.skipIf(process.platform !== 'darwin' || !codex)('guest scripts and preview cannot read personal files or call a local service', async () => {
	const outer = await realpath(await mkdtemp(join(tmpdir(), 'guest-check-')));
	const root = join(outer, 'guest');
	const host = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response('private') });
	const port = host.port;
	const spare = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
	const preview = spare.port;
	spare.stop(true);
	try {
		await mkdir(root);
		await writeFile(join(outer, 'secret'), 'private');
		await symlink(outer, join(root, 'outside'));
		await symlink(outer, join(root, '.tmp'));
		await expect(folderSandbox(root, codex, {})).rejects.toThrow();
		await rm(join(root, '.tmp'));
		const { config, name } = await folderSandbox(root, codex, { writes: true, servers: true });
		const fs = Object.entries(config.permissions[name].filesystem).map(([path, value]) => JSON.stringify(path) + '=' + JSON.stringify(value)).join(',');
		const command = Bun.spawn([codex, 'sandbox', '-C', root, '-P', name, '-c', 'permissions.' + name + '.filesystem={' + fs + '}', '-c', 'permissions.' + name + '.network.enabled=false', '--', '/bin/sh', '-c', `
			echo ok >inside || exit 1
			cat outside/secret >/dev/null && exit 2
			touch ../changed && exit 3
			ls "${homedir()}/Desktop" >/dev/null && exit 4
			curl --noproxy '*' -s --max-time 1 http://127.0.0.1:${port}/ && exit 5
			exit 0`], { stdout: 'pipe', stderr: 'pipe' });
		expect(await command.exited).toBe(0);
		expect(await Bun.file(join(root, 'inside')).text()).toBe('ok\n');
		await writeFile(join(root, 'serve.js'), `
			import fs from 'node:fs';
			const blocked = async fn => {try { await fn(); return false; } catch {return true;}};
			Bun.serve({hostname:"127.0.0.1",port:${preview}, fetch:async () => Response.json(await Promise.all([
				blocked(() => fs.readFileSync("outside/secret")),
				blocked(() => fs.readdirSync(${JSON.stringify(join(homedir(), 'Desktop'))})),
				blocked(() => fs.writeFileSync("../changed","bad")),
				blocked(() => fetch("http://127.0.0.1:${port}/")),
				blocked(() => Bun.spawnSync(["/bin/sh","-c","true"]))
			]))});`);
		const until = Date.now() + 1800;
		expect(await startGuestServer(root, '../serve.js', until)).toBe(false);
		expect(await startGuestServer(root, 'serve.js', until)).toBe(true);
		const result = await fetch('http://127.0.0.1:' + preview);
		expect(await result.json()).toEqual([true, true, true, true, true]);
		expect(await Bun.file(join(outer, 'changed')).exists()).toBe(false);
		await Bun.sleep(1450);
		await expect(fetch('http://127.0.0.1:' + preview)).rejects.toThrow();
	} finally {
		host.stop(true);
		await rm(outer, { recursive: true, force: true });
	}
});
