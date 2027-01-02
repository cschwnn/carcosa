import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { AGES } from '../settings/usage.js';
import { limitsOf } from './agents/index.js';
import { DIR, load, SHARED, spentOn, store } from './settings/remote.js';

// How much of a plan's 5-hour limit goes to a friend. The programs only say how much is used in all, so what's
// added while a friend's reply is in progress counts as theirs, and starts over when the limit does.

export const PARTS = [10, 25, 50];
const HOUR = 3600_000;
const WATCH = 5000;
export const USED_UP = 'Your part of the 5-hour limit is used up.';
const LATE = 10_000; // ms in which the last of a reply may still turn up in the limit

const meters = (globalThis[Symbol.for('carcosa.friend-meters')] ??= new Map()); // share id → promise of { [provider]: { resets, spent, last, going } }
let writing = Promise.resolve();

const metersOf = (share) => {
	const { id } = share;
	if (!meters.has(id)) meters.set(id, load(spentOn(share)).catch(() => null).then((all) => Object.fromEntries(Object.entries(all ?? {}).map(([name, meter]) => [name, { ...meter, going: 0 }]))));
	return meters.get(id);
};

function write(share, all) {
	writing = writing
		.then(async () => {
			const current = async () => (await load(SHARED))?.id === share.id;
			if (!(await current())) return;
			await store(spentOn(share), all);
			if (!(await current())) await rm(join(DIR, spentOn(share)), { force: true }); // the link ended meanwhile
		})
		.catch((cause) => console.error('[friend]', cause.message));
}

export const isFiveHours = ({ name }) => name === 'h';
export const capped = (share, provider) => Boolean(share.most && provider.usage);

/** Counts what has been used since the last look. `left` is in percent of the whole limit. */
async function look(share, id, provider, age) {
	const limit = (await limitsOf(provider, age)).find(isFiveHours);
	if (!limit) throw new Error('No 5-hour limit to go by.');
	const resets = limit.resets ?? Date.now() + 5 * HOUR;
	const used = 100 - limit.left;
	const all = await metersOf(share);
	const meter = (all[id] ??= { resets, spent: 0, last: used, going: 0 });
	const before = JSON.stringify(meter);
	if (resets - meter.resets > HOUR) Object.assign(meter, { spent: 0, last: 0 });
	if (meter.going) meter.spent += Math.max(0, used - meter.last);
	meter.last = Math.max(meter.last, used);
	meter.resets = resets;
	if (JSON.stringify(meter) !== before) write(share, all);
	return { meter, resets, left: Math.max(0, Math.min(share.most - meter.spent, limit.left)) };
}

/** What a friend may still use of a limited program: { left, resets }. Rejects if the program doesn't say. */
export const allowance = (share, id, provider) => look(share, id, provider, AGES.reply);

/** Does the work of a friend's reply, and ends it when their part of the limit is used up. */
export async function within(share, id, provider, signal, work) {
	if (!capped(share, provider)) return work(signal);
	const over = new AbortController();
	const { meter } = await look(share, id, provider, AGES.reply);
	const check = (age) => look(share, id, provider, age).then(({ left }) => left || over.abort(), (cause) => console.error('[friend]', cause.message));
	meter.going++;
	const timer = setInterval(check, WATCH, AGES.reply);
	try {
		await work(AbortSignal.any([signal, over.signal]));
	} finally {
		clearInterval(timer);
		check(0)
			.then(() => new Promise((resolve) => setTimeout(resolve, LATE).unref()))
			.then(() => check(0))
			.finally(() => meter.going--);
	}
	if (over.signal.aborted && !signal.aborted) throw new Error(USED_UP);
}

/** The limits as a friend sees them: of the 5-hour one, only their own part. */
export async function limitsFor(share, id, provider, age) {
	const limits = await limitsOf(provider, age);
	if (!capped(share, provider)) return limits;
	const { left } = await look(share, id, provider, age);
	return limits.map((limit) => (isFiveHours(limit) ? { ...limit, left: Math.floor((left / share.most) * 100) } : limit));
}

/** How much of the 5-hour limit has gone to the friend so far, in percent. */
export async function spentBy(share) {
	const all = Object.values(await metersOf(share)).filter(({ resets }) => resets > Date.now());
	return Math.max(0, ...all.map(({ spent }) => spent));
}
