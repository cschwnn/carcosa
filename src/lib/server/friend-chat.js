import { abilitiesOf } from '../settings/abilities.js';
import { everything, statusOf } from './agents/index.js';
import { nowhere } from './local.js';
import { hands, RULES } from './friend-folder.js';
import { begin, find } from './runs.js';

const KEEP = 10_000;
const AT_ONCE = 2;
const TELLS = /too long|look at pictures|used up all its room/;

const going = (globalThis[Symbol.for('carcosa.friends')] ??= new Map());
const lists = new Map();

async function talking() {
	const { on, providers } = await everything();
	return Object.entries(providers).filter(([id, provider]) => on.includes(id) && provider.reply && abilitiesOf(provider).lends);
}

export const lenders = async () => (await talking()).map(([id, provider]) => ({ id, name: provider.name, confines: Boolean(provider.confines) }));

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

export const modeForFriend = () => 'read';

export async function answer(share, { run, provider: id, model, text, earlier }) {
	const [, provider] = (await talking()).find(([other]) => other === id && share.providers.includes(id)) ?? [];
	if (!provider || !(await modelsOf(id, provider)).some((one) => one.id === model)) return { status: 400, why: 'This model isn’t here any more. Pick another one.' };
	if (find(run)) return { status: 400, why: 'Unknown message.' };
	if (going.size >= AT_ONCE) return { status: 429, why: 'It’s busy with other replies. Try again in a moment.' };
	const mode = modeForFriend(share);
	if (abilitiesOf(provider).works && !share.folder) return { status: 403, why: 'Make a new link with its own sandbox folder.' };
	const work = async ({ signal, emit, ask, takes, switches }) => {
		const past = earlier.map(({ text, reply }) => ({ text, reply, files: [] }));
		await provider.reply({ text, files: [], earlier: past, cwd: abilitiesOf(provider).works ? share.folder : await nowhere(), mode, temporary: !provider.keeps, ...(abilitiesOf(provider).works && { confinement: { writes: share.files === true || share.servers === true, servers: share.servers === true, until: share.until } }), model, signal, emit, ask, takes, switches, ...(share.folder && share.files !== false && !abilitiesOf(provider).works && { tools: hands(share, emit), rules: RULES(share.folder) }) }).catch((cause) => {
			throw new Error(TELLS.test(cause.message) ? cause.message : 'The model didn’t finish its reply. Try again.');
		});
	};
	const started = begin({ id: run, chat: null, mode, provider: id, by: provider.name }, work);
	going.set(run, share.secret);
	started.over.finally(() => going.delete(run));
	return { started };
}

export const replyOf = (share, run) => (going.get(run) === share.secret && find(run)) || null;
