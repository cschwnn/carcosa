import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { error, json } from '@sveltejs/kit';
import { dev } from '$app/env';
import { codeFile, prepareRuntime, runtime } from '#lib/server/access.js';
import { save } from '#lib/server/disk.js';
import { globalProgram, onlyOwnPage } from '#lib/server/local.js';
import { hold, letGo } from '#lib/server/runs.js';
import { given } from '#lib/server/settings/environment.js';
import { copyAt, newerThan, progress } from '#lib/server/update.js';

const OFTEN = 60_000;
const SELDOM = 6 * 3_600_000;
const RETRY = 10 * 60_000;
const HOLD = 60_000;
const root = process.cwd();
const instance = randomUUID();
const fromOutside = (request) => request.headers.has('x-local-chat-remote');

let looked = null;
let looking = null;
let child = null;
let code = null;

function look(most) {
	if (looked && Date.now() - looked.at < Math.min(most, looked.problem ? RETRY : SELDOM)) return looked;
	return (looking ??= (async () => {
		const copy = await copyAt(root);
		const found = { at: Date.now(), copy, newer: null, problem: '' };
		try {
			found.newer = await newerThan(root, copy);
		} catch (cause) {
			found.problem = cause.message;
		}
		return (looked = found);
	})().finally(() => (looking = null)));
}

async function state(most) {
	const going = await progress(root);
	const step = going?.step || (child ? 'Starting' : '');
	const { copy, newer, problem } = step && looked ? looked : await look(most);
	return {
		instance,
		step,
		failed: step || !going || (going.commit && going.commit !== newer?.commit) ? '' : going.problem,
		version: copy.at,
		known: Boolean(copy.commit),
		newer: newer && { at: newer.at, changes: newer.changes, count: newer.count },
		reason: (dev && 'Carcosa runs in development mode here. Update it with git.') || (newer?.reason ?? copy.reason),
		problem
	};
}

export const GET = async ({ url }) => json(await state(url.searchParams.has('now') ? OFTEN : SELDOM));

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const body = await request.json();
	if (typeof body.hold === 'string') {
		const mine = { root, dev, pid: process.pid, port: Number(url.port || 80), env: Object.fromEntries([...given(), ['PATH', process.env.PATH ?? '']]) };
		if (body.hold !== root || dev) return json(mine);
		const held = hold(HOLD);
		if (held && code) await save(codeFile, code);
		return json({ ...mine, held });
	}

	if (dev) error(409, 'Carcosa runs in development mode here. Update it with git.');
	if (body.code != null && !/^[\w-]{32}$/.test(body.code)) error(400, 'That can’t be used as a code.');
	if (child || (await progress(root))?.step) error(409, 'It’s being updated already.');
	const copy = await copyAt(root);
	if (copy.reason) error(409, copy.reason);
	const bun = /(^|\/)bun$/.test(process.execPath) ? process.execPath : globalProgram('bun');
	if (!bun) error(409, 'Bun, which runs Carcosa, wasn’t found.');
	if (child) error(409, 'It’s being updated already.');
	prepareRuntime();
	code = fromOutside(request) ? null : (body.code ?? null);
	const log = openSync(join(runtime, 'update.log'), 'w', 0o600);
	child = spawn(bun, [join(root, 'scripts', 'update.js'), root], { cwd: '/', detached: true, stdio: ['ignore', log, log] });
	closeSync(log);
	const over = () => {
		child = code = looked = null;
		letGo();
	};
	child.on('exit', over).on('error', over);
	child.unref();
	return json(await state(SELDOM));
}

export function DELETE({ request, url }) {
	onlyOwnPage(request, url);
	letGo();
	return json({});
}
