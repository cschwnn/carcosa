import { readdir, readFile, realpath } from 'node:fs/promises';
import { basename, sep, join } from 'node:path';
import { find } from '../files.js';
import { instructions, isNowhere } from '../local.js';
import { agents } from '../settings/environment.js';

const PROBE = 2000;
const MOST = 100_000;
const PICTURE_LIMIT = 10 * 1024 * 1024;
const MENTION = /(?:^|\s)@(?:"([^"]+)"|(\S+))/g;
const TALKS = `You only talk here: you can't open files, run commands or search the web.
What the person attached or pointed at with an @ is included in their message. If you need more, ask for it.`;

const ALONE = 'You only talk here: you can\'t open files, run commands or search the web.';

const loopback = (url) => ['localhost', '[::1]'].includes(url.hostname) || /^127\.\d+\.\d+\.\d+$/.test(url.hostname);

function parseAddress(text) {
	const typed = text.trim();
	if (/^[\w+.-]+:\/\//.test(typed) && !/^https?:\/\//i.test(typed)) throw new Error('Unsupported address.');
	const explicit = /^https?:\/\//i.test(typed);
	let url = new URL(explicit ? typed : `https://${typed}`);
	if (!explicit && loopback(url)) url = new URL(`http://${typed}`);
	if (url.username || url.password) throw new Error('Leave the name and password out of the address.');
	return url;
}

const secure = (url) => url.protocol === 'https:' || (url.protocol === 'http:' && loopback(url));

function base(url) {
	const path = url.pathname.replace(/\/+$/, '');
	return `${url.origin}${path || '/v1'}`;
}

// Check again at the point of use for addresses saved before HTTPS was required.
export function addressOf(text) {
	const url = parseAddress(text);
	if (!secure(url)) throw new Error('Model servers outside this computer need HTTPS.');
	return base(url);
}

function ollama() {
	const host = agents.ollama;
	const fallback = 'http://127.0.0.1:11434/v1';
	if (!host) return fallback;
	const whole = /^https?:\/\//i.test(host);
	let url;
	try {
		url = parseAddress(host);
	} catch {
		return fallback;
	}
	if (!whole && !url.port) url.port = '11434';
	if (['0.0.0.0', '[::]'].includes(url.hostname)) {
		url.hostname = '127.0.0.1';
		if (!whole) url.protocol = 'http:';
	}
	return base(url);
}

export const KNOWN = [
	{ category: 'local', id: 'ollama', name: 'Ollama', url: ollama(), native: true },
	{ category: 'local', id: 'lmstudio', name: 'LM Studio', url: 'http://127.0.0.1:1234/v1' },
	{ category: 'local', id: 'llamacpp', name: 'llama.cpp', url: 'http://127.0.0.1:8080/v1' }
];

const headers = (key) => ({ 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) });

export async function modelsAt({ url, key }) {
	const response = await fetch(`${addressOf(url)}/models`, { headers: headers(key), signal: AbortSignal.timeout(PROBE), redirect: 'error' });
	if ([401, 403].includes(response.status)) return { refused: true };
	const { data } = response.ok ? await response.json() : {};
	if (!Array.isArray(data)) throw new Error(`No list of models at ${url}.`);
	return {
		models: data
			.filter(({ id }) => typeof id === 'string' && !/embed/i.test(id))
			.map(({ id }) => ({ id, name: id.startsWith('/') ? basename(id) : id, about: id, efforts: [] }))
	};
}

async function* linesOf(body) {
	const decoder = new TextDecoder();
	let rest = '';
	for await (const part of body) {
		const lines = (rest + decoder.decode(part, { stream: true })).split('\n');
		rest = lines.pop();
		yield* lines;
	}
	if (rest.trim()) yield rest;
}

async function* eventsOf(body) {
	for await (const line of linesOf(body)) {
		if (!line.startsWith('data:')) continue;
		const data = line.slice(5).trim();
		if (data === '[DONE]') return;
		if (data) yield JSON.parse(data);
	}
}

async function* nativeEventsOf(body) {
	for await (const line of linesOf(body)) {
		if (!line.trim()) continue;
		const { message = {}, done, done_reason: reason, prompt_eval_count: read, eval_count: written, error } = JSON.parse(line);
		yield {
			error,
			choices: [{ delta: { content: message.content, reasoning: message.thinking, tool_calls: message.tool_calls }, finish_reason: done ? (reason ?? 'stop') : null }],
			usage: done && read ? { prompt_tokens: read, completion_tokens: written } : undefined
		};
	}
}

const ROOMS = [8192, 16_384, 32_768, 65_536];
const SMALL = 5 * 1024 ** 3;
const ANSWER = 6000;
const PICTURE = 1000;
const KEPT = 60_000;
const SHARE = 0.6;
const EMPTY = 'Take a look at what I attached.';

const tokensIn = (text) => {
	const wide = text.match(/[^\x00-\x7f]/g)?.length ?? 0;
	return Math.ceil((text.length - wide) / 3.5 + wide / 2);
};
const weight = ({ text, pictures = [] }) => tokensIn(text) + pictures.length * PICTURE;
const sum = (turns) => turns.reduce((all, turn) => all + weight(turn), 0);

async function sizesOf(root, model) {
	const ask = (path, body) =>
		fetch(`${root}/api/${path}`, { ...(body && { method: 'POST', body: JSON.stringify(body) }), signal: AbortSignal.timeout(PROBE), redirect: 'error' })
			.then((response) => (response.ok ? response.json() : null))
			.catch(() => null);
	const [shown, tags, running] = await Promise.all([ask('show', { model }), ask('tags'), ask('ps')]);
	if (!shown) return null;
	const named = (list) => list?.models?.find(({ name }) => name === model || name === `${model}:latest`);
	const longest = Object.entries(shown.model_info ?? {}).find(([key]) => key.endsWith('.context_length'))?.[1] ?? Infinity;
	const set = Number(shown.parameters?.match(/^num_ctx\s+(\d+)/m)?.[1] ?? 0);
	const small = (named(tags)?.size ?? Infinity) < SMALL;
	const least = Math.max(ROOMS[small ? 1 : 0], set, named(running)?.context_length ?? 0);
	return { least: Math.min(least, longest), most: Math.min(Math.max(ROOMS[small ? 3 : 2], least), longest) };
}

function fitted({ least, most }, system, turns) {
	const answer = Math.min(ANSWER, Math.floor(most / 2));
	const fixed = tokensIn(system) + answer;
	let kept = turns;
	while (kept.length > 1 && fixed + sum(kept) > most) {
		const next = kept.findIndex(({ role }, i) => i > 0 && role === 'user');
		kept = kept.slice(next < 0 ? kept.length - 1 : next);
	}
	const need = fixed + sum(kept);
	const room = [least, ...ROOMS].filter((size) => size >= least && size <= most).find((size) => size >= need) ?? most;
	return { kept, room };
}

const asNative = (messages) =>
	messages.map(({ role, content }) =>
		typeof content === 'string'
			? { role, content }
			: { role, content: content[0].text, images: content.slice(1).map(({ image_url: { url } }) => url.slice(url.indexOf(',') + 1)) }
	);

const TOO_LONG = /context (length|size|window)|exceed/i;
const BLIND = /(does not|doesn't|not) support(ed)?\b.*\b(media|image|images|vision)\b|\b(image|images|vision|media)\b.*\b(not support|unsupported|mmproj)/i;
const NO_PICTURES = 'This model can’t look at pictures. Send the message without them, or pick a model that can.';

const STEPS = 24;
const AT_ONCE = 8;
const HANDLESS = /tools?\b.*\b(not support|unsupported)|(does not|doesn't|not) support(ed)?\b.*\btools?\b/i;

function gather(calls, parts) {
	for (const { index, id, function: { name, arguments: input } = {} } of parts) {
		const call = typeof input === 'object' || index === undefined ? null : calls.find((one) => one.index === index);
		if (!call) calls.push({ index, id, name: name ?? '', input: input ?? '' });
		else {
			call.name += name ?? '';
			call.input += input ?? '';
		}
	}
}

function finished({ id, name, input }) {
	const call = { id: id ?? crypto.randomUUID(), name, input };
	if (typeof input !== 'string') return call;
	try {
		return { ...call, input: JSON.parse(input || '{}') };
	} catch {
		return { ...call, input: {} };
	}
}

const asCalls = (calls, native) => ({
	role: 'assistant',
	content: '',
	tool_calls: calls.map(({ id, name, input }) => (native ? { function: { name, arguments: input } } : { id, type: 'function', function: { name, arguments: JSON.stringify(input) } }))
});
const asResult = ({ id, name }, content, native) => (native ? { role: 'tool', tool_name: name, content } : { role: 'tool', tool_call_id: id, content });

function apart(onText, onThought) {
	const [open, close] = ['<think>', '</think>'];
	let held = '';
	let at = 'start';
	const pass = (to, text) => text && to(text);
	return {
		push(text) {
			held += text;
			if (at === 'start') {
				const begin = held.trimStart();
				if (begin.length < open.length && open.startsWith(begin)) return;
				at = begin.startsWith(open) ? 'thought' : 'text';
				if (at === 'thought') held = begin.slice(open.length);
			}
			if (at === 'thought') {
				const end = held.indexOf(close);
				const safe = end < 0 ? Math.max(0, held.length - close.length) : end;
				pass(onThought, held.slice(0, safe));
				held = held.slice(end < 0 ? safe : end + close.length);
				if (end < 0) return;
				held = held.trimStart();
				at = 'text';
			}
			pass(onText, held);
			held = '';
		},
		end: () => pass(at === 'thought' ? onThought : onText, held)
	};
}

async function contents(path) {
	const bytes = await readFile(path).catch(() => null);
	if (!bytes || bytes.includes(0)) return '(not a text file, so its contents aren’t here)';
	const text = bytes.toString('utf8');
	return text.length > MOST ? `${text.slice(0, MOST)}\n(cut off here, the file goes on)` : text;
}

const block = (name, text) => `\n\n<file name=${JSON.stringify(name)}>\n${text}\n</file>`;

async function mentioned(text, cwd) {
	const root = await realpath(cwd);
	const names = new Set([...text.matchAll(MENTION)].map(([, quoted, plain]) => quoted ?? plain));
	const all = await Promise.all(
		[...names].map(async (name) => {
			const places = [...new Set([name, name.replace(/[.,;:!?)]+$/, '')])];
			for (const place of places) {
				const path = await realpath(join(root, place)).catch(() => null);
				if (!path || !(path === root || path.startsWith(root === sep ? sep : root + sep))) continue;
				const entries = await readdir(path, { withFileTypes: true }).catch(() => null);
				return block(place, entries ? entries.map((entry) => `${entry.name}${entry.isDirectory() ? '/' : ''}`).join('\n') : await contents(path));
			}
			return '';
		})
	);
	return all.join('');
}

async function said(text, ids, cwd, lost) {
	const files = await Promise.all(ids.map(find));
	if (lost && files.includes(null)) throw new Error(lost);
	const here = files.filter(Boolean);
	const shown = here.filter(({ picture, size }) => picture && size <= PICTURE_LIMIT);
	const texts = await Promise.all(
		here.filter((file) => !shown.includes(file)).map(async (file) => block(file.name, await contents(file.text ?? file.path)))
	);
	const pictures = await Promise.all(
		shown.map(async ({ path, picture }) => ({ type: 'image_url', image_url: { url: `data:${picture};base64,${(await readFile(path)).toString('base64')}` } }))
	);
	return { role: 'user', text: (text || EMPTY) + (text && cwd ? await mentioned(text, cwd) : '') + texts.join(''), pictures };
}

async function enclose(turn, ids, free) {
	const { text, pictures } = await said('', ids);
	const words = text.slice(EMPTY.length);
	let room = Math.min(free, KEPT);
	const shown = pictures.filter(() => (room -= PICTURE) >= 0);
	room = Math.max(0, room);
	const fits = Math.max(0, Math.min(1, room / (tokensIn(words) || 1)));
	turn.text += fits < 1 ? `${words.slice(0, Math.floor(words.length * fits))}\n(cut off here, the project’s files go on)` : words;
	turn.pictures = [...(turn.pictures ?? []), ...shown];
	return fits < 1 || shown.length < pictures.length;
}

function asMessages(system, turns, pictured) {
	const messages = [];
	for (const [i, { role, text, pictures: all = [] }] of turns.entries()) {
		const pictures = pictured || i === turns.length - 1 ? all : [];
		const before = messages.at(-1);
		if (before?.role === role) {
			before.text += `\n\n${text}`;
			before.pictures.push(...pictures);
		} else messages.push({ role, text, pictures: [...pictures] });
	}
	return [
		{ role: 'system', content: system },
		...messages.map(({ role, text, pictures }) => ({ role, content: pictures.length ? [{ type: 'text', text }, ...pictures] : text }))
	];
}

const reasonOf = (text) => {
	try {
		const { error, message } = JSON.parse(text);
		return error?.message ?? (typeof error === 'string' ? error : message);
	} catch {
		return '';
	}
};

export function server({ id, name, url, key, category, native }) {
	const silent = () => new Error(`${name} isn’t answering at ${new URL(url).host}. Start it, then try again.`);

	async function status() {
		if (!secure(new URL(url))) return { state: 'insecure' };
		const { models, refused } = await modelsAt({ url, key }).catch(() => ({}));
		if (refused) return { state: 'refused' };
		if (!models) return { state: 'silent' };
		return { state: models.length ? 'ready' : 'empty', models };
	}

	async function reply({ text, files, earlier, reference = [], cwd: picked, model, signal, emit, tools, rules }) {
		const cwd = picked && !(await isNowhere(picked)) ? picked : null;
		const endpoint = addressOf(url);
		const past = [];
		for (const turn of earlier) {
			past.push(await said(turn.text, turn.files, cwd));
			if (turn.reply) past.push({ role: 'assistant', text: turn.reply });
		}
		const turns = [...past, await said(text, files, cwd, 'An attached file is no longer here. Attach it again.')];
		const talks = await instructions(cwd, [], cwd ? TALKS : ALONE);
		const works = tools ? await instructions(cwd, [], rules) : talks;
		const systemFor = (hands) => (hands ? works : talks);
		const root = endpoint.replace(/\/v1$/, '');
		const sizes = native ? await sizesOf(root, model) : null;
		if (reference.length) {
			const free = sizes ? (sizes.most - tokensIn(works) - Math.min(ANSWER, Math.floor(sizes.most / 2)) - weight(turns.at(-1))) * SHARE : Infinity;
			if (await enclose(turns.at(-1), reference, free)) emit({ type: 'stage', id: 'project', kind: 'note', text: 'Left out part of the project’s files, they don’t fit this model' });
		}
		const { kept, room } = sizes ? fitted(sizes, works, turns) : { kept: turns };
		if (kept.length < turns.length)
			emit({ type: 'stage', id: 'room', kind: 'note', text: 'Left out the start of this chat, it doesn’t fit this model' });
		const extra = [];
		let hands = tools;
		let spoke = false;
		for (let left = STEPS; ; left--) {
			const calls = await round(left > 0);
			if (!calls.length || signal.aborted) return;
			extra.push(asCalls(calls, sizes));
			for (const call of calls) extra.push(asResult(call, signal.aborted ? '' : await hands.call(call.name, call.input), sizes));
		}

		async function round(acts) {
			const system = systemFor(hands);
			const using = acts && hands ? { tools: hands.list } : {};
			const send = (pictured) =>
				fetch(sizes ? `${root}/api/chat` : `${endpoint}/chat/completions`, {
					method: 'POST',
					redirect: 'error',
					headers: headers(key),
					body: JSON.stringify(
						sizes
							? { model, messages: [...asNative(asMessages(system, kept, pictured)), ...extra], stream: true, truncate: false, shift: false, options: { num_ctx: tools ? sizes.most : room }, ...using }
							: { model, messages: [...asMessages(system, turns, pictured), ...extra], stream: true, stream_options: { include_usage: true }, ...using }
					),
					signal,
					timeout: false
				}).catch((cause) => {
					throw signal.aborted ? cause : silent();
				});

			const blind = (problem) => turns.at(-1).pictures?.length && BLIND.test(problem);
			emit({ type: 'about', model });
			let response = await send(true);
			if (!response.ok && past.some(({ pictures }) => pictures?.length)) response = await send(false);
			if (!response.ok) {
				const problem = await response.text().catch(() => '');
				if (hands && !extra.length && HANDLESS.test(problem)) {
					hands = undefined;
					emit({ type: 'stage', id: 'handless', kind: 'note', text: 'This model can’t work with files, so it only talks' });
					return round(acts);
				}
				console.error(`[${id}]`, response.status, problem.slice(0, 2000));
				if (sizes && TOO_LONG.test(problem)) throw new Error('This message is too long for this model. Shorten it, or pick a model with more room.');
				if (blind(problem)) throw new Error(NO_PICTURES);
				throw new Error(reasonOf(problem) || `${name} refused that message (${response.status}).`);
			}

			let thoughts = '';
			let wrote = false;
			let ended = false;
			let full = false;
			const calls = [];
			const thinking = (detail) => emit({ type: 'stage', id: 'thinking', kind: 'thought', text: 'Thinking it through', detail });
			const parts = apart(
				(delta) => {
					if (!wrote) {
						if (thoughts.trim()) thinking(thoughts.trim().slice(0, 4000));
						emit({ type: 'writing' });
						if (spoke) emit({ type: 'text', delta: '\n\n' });
					}
					wrote = spoke = true;
					emit({ type: 'text', delta });
				},
				(delta) => {
					if (!thoughts) thinking();
					thoughts += delta;
				}
			);
			try {
				for await (const { choices, usage, error } of (sizes ? nativeEventsOf : eventsOf)(response.body)) {
					if (error) throw new Error(blind(error.message ?? String(error)) ? NO_PICTURES : (error.message ?? String(error)));
					const { delta, finish_reason: finish } = choices?.[0] ?? {};
					const thought = delta?.reasoning_content ?? delta?.reasoning;
					if (thought) {
						if (!thoughts) thinking();
						thoughts += thought;
					}
					if (delta?.content) parts.push(delta.content);
					if (hands && delta?.tool_calls) gather(calls, delta.tool_calls);
					if (finish) ended = true;
					if (finish === 'length') {
						full = true;
						emit({ type: 'stage', id: 'length', kind: 'note', text: 'Cut off, there was no more room' });
					}
					if (usage) emit({ type: 'about', read: usage.prompt_tokens, cached: usage.prompt_tokens_details?.cached_tokens, written: usage.completion_tokens });
				}
			} catch (cause) {
				if (signal.aborted) return [];
				throw cause;
			}
			parts.end();
			if (!ended) throw new Error(`${name} stopped before the reply was finished.`);
			if (calls.length && acts) return calls.slice(0, AT_ONCE).map(finished);
			if (!wrote && full) throw new Error('The model used up all its room on thinking, before it got to the answer. Ask for something shorter, or pick a bigger model.');
			if (!wrote) throw new Error(`${name} sent an empty reply.`);
			return [];
		}
	}

	// Discovery is only for built-in loopback addresses. A configured server
	// stays in the list without receiving requests until it is switched on.
	const address = new URL(url);
	const found = category === 'local' && loopback(address) ? () => modelsAt({ url }).then(() => true) : () => true;
	return { name, category, where: address.host, found, status, reply };
}
