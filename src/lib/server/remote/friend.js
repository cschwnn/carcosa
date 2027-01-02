import { dropAll } from '../friend-pictures.js';
import { stopGuestServer } from '../friend-sandbox.js';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { rm, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DIR, load, SHARED, spentOn, store } from '../settings/remote.js';

export const HOURS = [1, 4, 24];

export const canPreview = (share, server) => share.servers === true && typeof share.folder === 'string' && server.carcosa === false && (server.folder === share.folder || server.folder.startsWith(`${share.folder}/`));

const COOKIE = '__Host-carcosa-friend';
const LINK = /^\/~friend\/([\w-]{43})$/;
const TOOLS = /^\/+(__(open-in-editor|nextjs_|nuxt_devtools|vitest|inspect)|_next\/mcp)/i;

const PLACES = /^\/(friend(\/__data\.json)?|api\/friend(\/[\w-]+)*|_app\/[\w./-]+|favicon\.(ico|svg)|apple-touch-icon\.png|icon-\d+\.png|manifest\.webmanifest)$/;

export const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookie = (headers) => /(?:^|;\s*)__Host-carcosa-friend=([\w-]{43})(?:;|$)/.exec(headers.cookie ?? '')?.[1] ?? '';

export async function shared() {
	const share = await load(SHARED).catch(() => null);
	return share?.secret && share.until > Date.now() ? share : null;
}

const given = async () => (await load(SHARED).catch(() => null)) ?? {};

/** Only once the link is gone, so that nothing of it is kept after this. */
async function clear({ id, chat, made, folder }) {
	if (id && chat) {
		await dropAll({ id });
		await rm(join(DIR, spentOn({ id })), { force: true });
	}
	if (chat && made && folder) {
		stopGuestServer(folder);
		await rmdir(folder).catch(() => {});
	}
}

export async function share({ hours, ...what }) {
	const before = await given();
	await store(SHARED, { ...what, id: randomUUID(), until: Date.now() + hours * 3600_000, secret: randomBytes(32).toString('base64url') });
	await clear(before);
}

export async function unshare() {
	const before = await given();
	await rm(join(DIR, SHARED), { force: true });
	await clear(before);
}

export const linkTo = (host, { secret }) => `https://${host}/~friend/${secret}`;

export function withoutPass(cookies) {
	return cookies.split(/;\s*/).filter((one) => !one.startsWith(`${COOKIE}=`) && !one.startsWith('__Host-carcosa-preview=')).join('; ');
}

function plain(path) {
	try {
		return decodeURIComponent(path.split('?')[0]);
	} catch {
		return null;
	}
}

export async function guest(secret) {
	const now = await shared();
	return now?.chat && same(secret, now.secret) ? now : null;
}

export async function admitFriend({ headers, method, path, ws }, find) {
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
				['location', now.chat ? '/friend' : '/'],
				['set-cookie', `${COOKIE}=${now.secret}; Path=/; Max-Age=${left}; Secure; HttpOnly; SameSite=Lax`],
				['referrer-policy', 'no-referrer'],
				['x-robots-tag', 'noindex'],
				...(had ? [] : [['clear-site-data', '"cache", "storage"']])
			]
		};
	}
	if (!had) return over;
	const still = async () => (await shared())?.secret === now.secret;
	if (now.chat && now.servers === true && now.folder) {
		const opening = /^\/~preview\/(\d+)\/$/.exec(place ?? '');
		const selected = /(?:^|;\s*)__Host-carcosa-preview=(\d+)(?:;|$)/.exec(headers.cookie ?? '')?.[1];
		const fromChat = (() => { try { return new URL(headers.referer).pathname === '/friend'; } catch { return false; } })();
		const resource = selected && (!fromChat || headers['sec-fetch-dest'] === 'iframe') && headers['sec-fetch-dest'] !== 'document' && !/^\/(api\/)?friend(?:\/|$)/.test(place ?? '');
		if (opening || resource) {
			const to = find({ ...now, chat: false, port: Number(opening?.[1] ?? selected), preview: true });
			if (!to || to.carcosa !== false) return { refused: 404, why: 'This server is not shared.' };
			if (opening) return { refused: 303, why: '', headers: [['location', '/'], ['set-cookie', `__Host-carcosa-preview=${to.port}; Path=/; Max-Age=${Math.ceil((now.until - Date.now()) / 1000)}; Secure; HttpOnly; SameSite=Lax`], ['cache-control', 'no-store']] };
			return { chat: false, preview: true, to, still };
		}
	}
	if (now.chat) {
		if (place === '/' && method === 'GET') return { refused: 303, why: '', headers: [['location', '/friend']] };
		if (ws || place !== path.split('?')[0] || place.includes('..') || !PLACES.test(place)) return { refused: 403, why: 'This part isn’t shared.' };
		const home = find(now);
		return home ? { chat: true, to: home, still, pass: now.secret } : { refused: 502, why: 'The chat isn’t running on the computer right now. Try again in a moment.' };
	}
	if (place === null || TOOLS.test(place)) return { refused: 403, why: 'This part isn’t shared.' };
	const to = find(now);
	if (to?.carcosa !== false) return { refused: 404, why: 'This server isn’t running right now.' };
	return { chat: false, to, still };
}
