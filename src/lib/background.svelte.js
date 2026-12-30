const EVERY = 4000;
const RESTING = 15_000;
const AWAY = 60_000;
const USES = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove', 'focus'];

const me = globalThis.crypto?.randomUUID?.() ?? String(Math.random());
let used = 0;

export const isAway = () => Date.now() - used > AWAY;

export const background = $state({ chats: [], arenas: 0, tasks: 0 });

export async function look() {
	const here = new URLSearchParams({ page: me, idle: Date.now() - used, ...(document.hasFocus() && { front: '' }) });
	const response = await fetch(`/api/background?${here}`).catch(() => null);
	const said = response?.ok ? await response.json().catch(() => null) : null;
	if (said) Object.assign(background, said);
	return said;
}

export function watch(own, on) {
	let before = new Map();
	let stopped = false;
	let timer;
	const next = async () => {
		timer = null;
		const mine = new Set(own());
		const said = await look();
		if (stopped) return;
		if (said) {
			for (const id of own()) mine.add(id);
			const now = new Map(said.chats.filter(({ id }) => !mine.has(id)).map((chat) => [chat.id, chat]));
			for (const [id, chat] of now) if (chat.state === 'waiting' && before.get(id)?.state !== 'waiting') on(chat, 'waiting');
			for (const [id, chat] of before) if (!now.has(id) && !mine.has(id)) on(chat, 'done');
			before = now;
		}
		timer = setTimeout(next, isAway() && said && !said.chats.length ? RESTING : EVERY);
	};
	const use = () => {
		const back = isAway();
		used = Date.now();
		if (!back || !timer) return;
		clearTimeout(timer);
		next();
	};
	const left = () => {
		use();
		look();
	};
	for (const kind of USES) addEventListener(kind, use, { passive: true, capture: true });
	addEventListener('blur', left);
	used = Date.now();
	next();
	return () => {
		stopped = true;
		clearTimeout(timer);
		for (const kind of USES) removeEventListener(kind, use, { capture: true });
		removeEventListener('blur', left);
	};
}
