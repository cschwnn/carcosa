import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { save } from './disk.js';
import { background } from './settings/environment.js';

const FILE = background.push;
const CURVE = 'prime256v1';
const KEPT = 24 * 3600;
const SIGNED = 12 * 3600;
const CONTACT = 'https://example.com';
const MOST = 20;

async function kept() {
	try {
		return JSON.parse(await readFile(FILE, 'utf8'));
	} catch (cause) {
		if (cause.code === 'ENOENT') return { keys: null, devices: [] };
		console.error('[push]', cause);
		throw new Error(`Couldn’t read which devices get notifications, in ${FILE}.`);
	}
}

let last = Promise.resolve();

function change(how) {
	const work = last.then(async () => {
		const now = await kept();
		const said = await how(now);
		await save(FILE, JSON.stringify(now, null, '\t'));
		return said;
	});
	last = work.catch(() => {});
	return work;
}

const bytes = (text) => Buffer.from(text, 'base64url');

function newKeys() {
	const pair = createECDH(CURVE);
	pair.generateKeys();
	return { public: pair.getPublicKey('base64url'), private: pair.getPrivateKey().toString('hex').padStart(64, '0') };
}

export const publicKey = () => change((now) => (now.keys ??= newKeys()).public);

export const isDevice = (one) =>
	typeof one?.endpoint === 'string' && one.endpoint.length < 2000 && URL.canParse(one.endpoint) && new URL(one.endpoint).protocol === 'https:' &&
	typeof one.keys?.p256dh === 'string' && bytes(one.keys.p256dh).length === 65 && typeof one.keys.auth === 'string' && bytes(one.keys.auth).length === 16;

export const add = ({ endpoint, keys: { p256dh, auth } }) =>
	change((now) => {
		now.devices = [...now.devices.filter((other) => other.endpoint !== endpoint), { endpoint, p256dh, auth, at: Date.now() }].slice(-MOST);
	});

export const remove = (endpoint) => change((now) => void (now.devices = now.devices.filter((other) => other.endpoint !== endpoint)));

export const count = async () => (await kept()).devices.length;

export function seal(text, { p256dh, auth }, salt = randomBytes(16), own = null) {
	const pair = createECDH(CURVE);
	if (own) pair.setPrivateKey(own);
	else pair.generateKeys();
	const [mine, theirs] = [pair.getPublicKey(), bytes(p256dh)];
	const derive = (from, salt, info, length) => Buffer.from(hkdfSync('sha256', from, salt, info, length));
	const shared = derive(pair.computeSecret(theirs), bytes(auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32);
	const cipher = createCipheriv('aes-128-gcm', derive(shared, salt, 'Content-Encoding: aes128gcm\0', 16), derive(shared, salt, 'Content-Encoding: nonce\0', 12));
	const size = Buffer.alloc(4);
	size.writeUInt32BE(4096);
	return Buffer.concat([salt, size, Buffer.from([mine.length]), mine, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

function signature(endpoint, keys) {
	const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
	const said = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + SIGNED, sub: CONTACT })}`;
	const point = bytes(keys.public);
	const jwk = { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url'), d: Buffer.from(keys.private, 'hex').toString('base64url') };
	const key = createPrivateKey({ key: jwk, format: 'jwk' });
	return `vapid t=${said}.${sign('sha256', Buffer.from(said), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${keys.public}`;
}

export async function send(news, topic) {
	const { keys, devices } = await kept();
	await Promise.all(
		devices.map(async (device) => {
			const { host } = new URL(device.endpoint);
			try {
				const response = await fetch(device.endpoint, {
					method: 'POST',
					headers: {
						authorization: signature(device.endpoint, keys),
						'content-encoding': 'aes128gcm',
						'content-type': 'application/octet-stream',
						ttl: String(KEPT),
						urgency: 'high',
						topic
					},
					body: seal(JSON.stringify(news), device),
					redirect: 'error',
					signal: AbortSignal.timeout(20_000)
				});
				if ([404, 410].includes(response.status)) await remove(device.endpoint);
				else if (!response.ok) console.error(`[push] ${host} answered ${response.status}:`, (await response.text()).slice(0, 200));
			} catch (cause) {
				console.error(`[push] Couldn’t reach ${host}:`, cause.message);
			}
		})
	);
}
