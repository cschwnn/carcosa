import { randomBytes, timingSafeEqual } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, save } from './disk.js';

// Only this account can create a sign-in code or answer the keeper's socket.
export const runtime = join(DATA, 'run');
export const codeFile = join(runtime, 'login');
export const socketFor = (port) => join(runtime, `chat-${port}.sock`);

export function prepareRuntime() {
	mkdirSync(runtime, { recursive: true, mode: 0o700 });
	const parent = lstatSync(DATA);
	if (!parent.isDirectory() || parent.uid !== process.getuid() || (parent.mode & 0o022)) {
		throw new Error(`${DATA} must be owned by this account and writable only by it.`);
	}
	const info = lstatSync(runtime);
	if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) {
		throw new Error(`${runtime} must be a private directory owned by this account.`);
	}
}

const secret = () => randomBytes(32).toString('base64url');
// Vite and SvelteKit share these only in this server process, including across dev reloads.
const keys = (globalThis[Symbol.for('carcosa.access')] ??= { local: secret(), remote: secret() });
export const remoteProof = keys.remote;

const matches = (value, wanted) => {
	if (typeof value !== 'string' || value.length !== wanted.length) return false;
	const bytes = Buffer.from(value);
	return bytes.length === wanted.length && timingSafeEqual(bytes, Buffer.from(wanted));
};

export function authenticated(request) {
	const proof = request.headers.get('x-local-chat-remote');
	return proof !== null ? matches(proof, remoteProof) : matches(request.headers.get('authorization'), `Bearer ${keys.local}`);
}

export async function newCode() {
	prepareRuntime();
	const code = randomBytes(24).toString('base64url');
	await save(codeFile, code);
	return code;
}

// A local browser exchanges a one-use code for a session lasting until the server restarts.
export function signIn(code) {
	prepareRuntime();
	try {
		const info = lstatSync(codeFile);
		if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077) || Date.now() - info.mtimeMs > 300_000) return null;
		const wanted = readFileSync(codeFile, 'utf8');
		if (wanted.length !== 32 || !matches(code, wanted)) return null;
		unlinkSync(codeFile);
		return keys.local;
	} catch (cause) {
		if (cause.code === 'ENOENT') return null;
		throw cause;
	}
}
