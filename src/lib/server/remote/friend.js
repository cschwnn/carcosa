import { randomBytes, timingSafeEqual } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DIR, load, SHARED, store } from '../settings/remote.js';

export const HOURS = [1, 4, 24];

const COOKIE = '__Host-carcosa-friend';
const LINK = /^\/~friend\/([\w-]{43})$/;
const TOOLS = /^\/+(__(open-in-editor|nextjs_|nuxt_devtools|vitest|inspect)|_next\/mcp)/i;

const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookie = (headers) => /(?:^|;\s*)__Host-carcosa-friend=([\w-]{43})(?:;|$)/.exec(headers.cookie ?? '')?.[1] ?? '';

export async function shared() {
	const share = await load(SHARED).catch(() => null);
	return share?.secret && share.until > Date.now() ? share : null;
}

export async function share({ port, folder, hours }) {
	await store(SHARED, { port, folder, until: Date.now() + hours * 3600_000, secret: randomBytes(32).toString('base64url') });
}

export const unshare = () => rm(join(DIR, SHARED), { force: true });

export const linkTo = (host, { secret }) => `https://${host}/~friend/${secret}`;

export function withoutPass(cookies) {
	return cookies.split(/;\s*/).filter((one) => !one.startsWith(`${COOKIE}=`)).join('; ');
}

function plain(path) {
	try {
		return decodeURIComponent(path.split('?')[0]);
	} catch {
		return null;
	}
}

export async function admitFriend({ headers, method, path }, find) {
	const now = await shared();
	const over = { refused: 403, why: 'This link doesn’t work any more. Ask for a new one.' };
	if (!now) return over;
	const place = plain(path);
	const opened = LINK.exec(place ?? '')?.[1];
	const had = same(cookie(headers), now.secret);
	if (opened) {
		if (method !== 'GET' || !same(opened, now.secret)) return over;
		const left = Math.ceil((now.until - Date.now()) / 1000);
		return {
			refused: 303,
			why: '',
			headers: [
				['location', '/'],
				['set-cookie', `${COOKIE}=${now.secret}; Path=/; Max-Age=${left}; Secure; HttpOnly; SameSite=Lax`],
				['referrer-policy', 'no-referrer'],
				['x-robots-tag', 'noindex'],
				...(had ? [] : [['clear-site-data', '"cache", "storage"']])
			]
		};
	}
	if (!had) return over;
	if (place === null || TOOLS.test(place)) return { refused: 403, why: 'This part isn’t shared.' };
	const to = find(now);
	if (to?.carcosa !== false) return { refused: 404, why: 'This server isn’t running right now.' };
	return { chat: false, to, still: async () => (await shared())?.secret === now.secret };
}
