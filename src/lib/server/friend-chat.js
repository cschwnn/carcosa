import { abilitiesOf } from '../settings/abilities.js';
import { AGES } from '../settings/usage.js';
import { timeLeft } from '../when.js';
import { everything, limitsOf, statusOf } from './agents/index.js';
import { allowance, capped, isFiveHours, limitsFor, USED_UP, within } from './friend-limits.js';
import { owned } from './friend-pictures.js';
import { nowhere } from './local.js';
import { hands, RULES } from './friend-folder.js';
import { begin, find } from './runs.js';

const KEEP = 10_000;
const AT_ONCE = 2;
const BUSY = 'It’s busy with other replies. Try again in a moment.';
const TELLS = /too long|look at pictures|used up all its room/;

const going = (globalThis[Symbol.for('carcosa.friends')] ??= new Map());
const lists = new Map();

async function talking() {
	const { on, providers } = await everything();
	return Object.entries(providers).filter(([id, provider]) => on.includes(id) && provider.reply && abilitiesOf(provider).lends);
}

export const lenders = async () => (await talking()).map(([id, provider]) => ({ id, name: provider.name, confines: Boolean(provider.confines), limits: Boolean(provider.usage) }));

/** Whether each of these programs that has limits says how much of a 5-hour one is left. */
export async function hasFiveHours(ids) {
	const limited = (await talking()).filter(([id, { usage }]) => ids.includes(id) && usage);
	const all = await Promise.all(limited.map(([, provider]) => limitsOf(provider, AGES.look).catch(() => [])));
	return all.length > 0 && all.every((limits) => limits.some(isFiveHours));
}

async function modelsOf(id, provider) {
	const kept = lists.get(id);
	if (kept && Date.now() - kept.at < KEEP) return kept.asked;
	const asked = statusOf(provider).then(({ models = [] }) => models.map(({ id, name }) => ({ id, name, efforts: [] })), () => []);
	lists.set(id, { at: Date.now(), asked });
	return asked;
}

export async function offered({ providers }) {
	const all = (await talking()).filter(([id]) => providers.includes(id));
	const found = await Promise.all(all.map(async ([id, provider]) => ({ id, name: provider.name, on: true, state: 'ready', ...abilitiesOf(provider), models: await modelsOf(id, provider) })));
	return found.filter(({ models }) => models.length);
}

export async function limitsSeen(share, age) {
	const limited = (await talking()).filter(([id, { usage }]) => share.providers.includes(id) && usage);
	const all = await Promise.all(limited.map(async ([id, provider]) => [id, await limitsFor(share, id, provider, Math.max(age, AGES.reply)).catch(() => [])]));
	return Object.fromEntries(all.filter(([, limits]) => limits.length));
}

export const modeForFriend = () => 'read';

export async function answer(share, { run, provider: id, model, text, files = [], earlier }) {
	const [, provider] = (await talking()).find(([other]) => other === id && share.providers.includes(id)) ?? [];
	if (!provider || !(await modelsOf(id, provider)).some((one) => one.id === model)) return { status: 400, why: 'This model isn’t here any more. Pick another one.' };
	const mode = modeForFriend(share);
	if (abilitiesOf(provider).works && !share.folder) return { status: 403, why: 'Make a new link with its own sandbox folder.' };
	if ((await owned(share, files)).length < files.length) return { status: 400, why: 'A picture is no longer here. Attach it again.' };
	if (capped(share, provider)) {
		const { left, resets } = await allowance(share, id, provider).catch(() => ({}));
		if (left === undefined) return { status: 503, why: 'Couldn’t look up how much of the limit is left. Try again in a moment.' };
		if (!left) return { status: 429, why: `${USED_UP} It starts over ${timeLeft(resets)}.` };
	}
	const past = await Promise.all(earlier.map(async ({ text, reply, files = [] }) => ({ text, reply, files: await owned(share, files) })));
	if (find(run)) return { status: 400, why: 'Unknown message.' };
	if (going.size >= AT_ONCE) return { status: 429, why: BUSY };
	const work = ({ signal: stopped, emit, ask, takes, switches }) => within(share, id, provider, stopped, async (signal) => {
		await provider.reply({ text, files, earlier: past, cwd: abilitiesOf(provider).works ? share.folder : await nowhere(), mode, temporary: !provider.keeps, ...(abilitiesOf(provider).works && { confinement: { writes: share.files === true || share.servers === true, servers: share.servers === true, until: share.until } }), model, signal, emit, ask, takes, switches, ...(share.folder && share.files !== false && !abilitiesOf(provider).works && { tools: hands(share, emit), rules: RULES(share.folder) }) }).catch((cause) => {
			throw new Error(TELLS.test(cause.message) ? cause.message : 'The model didn’t finish its reply. Try again.');
		});
	});
	const started = begin({ id: run, chat: null, mode, provider: id, by: provider.name }, work);
	going.set(run, share.secret);
	started.over.finally(() => going.delete(run));
	return { started };
}

export const replyOf = (share, run) => (going.get(run) === share.secret && find(run)) || null;
