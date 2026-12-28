import { abilitiesOf } from '../settings/abilities.js';
import { everything } from './agents/index.js';
import { hands, RULES } from './friend-folder.js';
import { begin, find } from './runs.js';

const KEEP = 10_000;
const AT_ONCE = 2;
const CLOUD = /[:-]cloud$/i;
const TELLS = /too long|look at pictures|used up all its room/;

const going = (globalThis[Symbol.for('carcosa.friends')] ??= new Map());
const lists = new Map();

async function talking() {
	const { on, providers } = await everything();
	return Object.entries(providers).filter(([id, provider]) => on.includes(id) && provider.reply && abilitiesOf(provider).lends);
}

export const lenders = async () => (await talking()).map(([id, provider]) => ({ id, name: provider.name }));

async function modelsOf(id, provider) {
	const kept = lists.get(id);
	if (kept && Date.now() - kept.at < KEEP) return kept.asked;
	const asked = provider.status().then(({ models = [] }) => models.filter((model) => !CLOUD.test(model.id)).map(({ id, name }) => ({ id, name, efforts: [] })), () => []);
	lists.set(id, { at: Date.now(), asked });
	return asked;
}

export async function offered({ providers }) {
	const all = (await talking()).filter(([id]) => providers.includes(id));
	const found = await Promise.all(all.map(async ([id, provider]) => ({ id, name: provider.name, on: true, state: 'ready', ...abilitiesOf(provider), models: await modelsOf(id, provider) })));
	return found.filter(({ models }) => models.length);
}

export async function answer(share, { run, provider: id, model, text, earlier }) {
	const [, provider] = (await talking()).find(([other]) => other === id && share.providers.includes(id)) ?? [];
	if (!provider || !(await modelsOf(id, provider)).some((one) => one.id === model)) return { status: 400, why: 'This model isn’t here any more. Pick another one.' };
	if (find(run)) return { status: 400, why: 'Unknown message.' };
	if (going.size >= AT_ONCE) return { status: 429, why: 'It’s busy with other replies. Try again in a moment.' };
	const work = async ({ signal, emit }) => {
		const past = earlier.map(({ text, reply }) => ({ text, reply, files: [] }));
		await provider.reply({ text, files: [], earlier: past, cwd: null, model, signal, emit, ...(share.folder && { tools: hands(share, emit), rules: RULES(share.folder) }) }).catch((cause) => {
			throw new Error(TELLS.test(cause.message) ? cause.message : 'The model didn’t finish its reply. Try again.');
		});
	};
	const started = begin({ id: run, chat: null, mode: 'read', provider: id, by: provider.name }, work);
	going.set(run, share.secret);
	started.over.finally(() => going.delete(run));
	return { started };
}

export const replyOf = (share, run) => (going.get(run) === share.secret && find(run)) || null;
