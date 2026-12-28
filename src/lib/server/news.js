import { titleOf } from '../turn.js';
import { get } from './chats.js';
import { count, send } from './push.js';

const IDLE = 60_000;
const GONE = 12_000;
const SOON = 1500;
const EVERY = 1000;

const there = (globalThis[Symbol.for('carcosa.there')] ??= { pages: new Map(), used: 0 });

export function heard(page, front, idle) {
	if (front) there.pages.set(page, Date.now());
	else there.pages.delete(page);
	there.used = Math.max(there.used, Date.now() - idle);
}

function isThere() {
	for (const [page, at] of there.pages) if (Date.now() - at > GONE) there.pages.delete(page);
	return there.pages.size > 0 && Date.now() - there.used < IDLE;
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms).unref());

async function tell(chat, title, tag, { isOpen, unless = () => false }) {
	const at = Date.now();
	if (!chat || !(await count())) return;
	await pause(SOON);
	while (isThere()) {
		if (isOpen ? !isOpen() : there.used > at) return;
		await pause(EVERY);
	}
	if (isOpen ? !isOpen() : there.used > at) return;
	const saved = await get(chat);
	if (!saved || unless(saved)) return;
	if (saved.made?.blind) title = isOpen ? 'A model needs your go-ahead' : 'An arena reply is ready';
	await send({ title, body: titleOf(saved).slice(0, 80), tag, chat }, chat.replaceAll('-', ''));
}

const failed = (cause) => console.error('[push]', cause.message);

export const asks = ({ chat }, by, id, isOpen) => void tell(chat, `${by} needs your go-ahead`, id, { isOpen }).catch(failed);

export function ended({ id, chat }, by, { type }) {
	if (type === 'stopped') return;
	const goesOn = ({ queue }) => type === 'done' && queue?.some(({ due }) => due);
	tell(chat, type === 'error' ? 'A reply didn’t finish' : `${by} has replied`, id, { unless: goesOn }).catch(failed);
}
