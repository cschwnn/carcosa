import { asJson } from '../browser.js';

const TICK = 1000;
const HOUR = 3_600_000;
const LONG = 180_000;
const AFTER = 'carcosa.updating';

export const update = $state({ said: null, looking: false, going: false, problem: '', finished: false });

let instance = '';
let asking = null;

const ask = async (method = 'GET', body, query = '') => {
	const response = await fetch(`/api/update${query}`, body ? asJson(method, body) : {}).catch(() => null);
	const said = await response?.json().catch(() => null);
	if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
	return said;
};

export async function look(now = false) {
	if (update.going) return;
	const said = await ask('GET', null, now ? '?now' : '').catch((cause) => now && update.said && { ...update.said, step: '', problem: cause.message });
	if (!said || update.going) return;
	update.said = said;
	if (said.step) follow();
}

export function lookNow() {
	update.looking = true;
	return (asking ??= look(true).finally(() => {
		asking = null;
		update.looking = false;
	}));
}

export function watch() {
	try {
		update.finished = sessionStorage.getItem(AFTER) !== null;
		sessionStorage.removeItem(AFTER);
	} catch {}
	look();
	const timer = setInterval(look, HOUR);
	return () => clearInterval(timer);
}

export async function begin() {
	if (update.going) return;
	update.problem = '';
	update.finished = false;
	try {
		update.said = await ask('POST', {});
		follow();
	} catch (cause) {
		update.problem = cause.message;
	}
}

function reload() {
	try {
		sessionStorage.setItem(AFTER, '1');
	} catch {}
	location.reload();
}

async function follow() {
	update.going = true;
	instance ||= update.said.instance;
	for (let lost = 0; ; ) {
		await new Promise((done) => setTimeout(done, TICK));
		const said = await ask().catch(() => null);
		if (!said) {
			lost ||= Date.now();
			if (Date.now() - lost < LONG) continue;
			update.problem = 'Carcosa isn’t back yet. Run “carcosa” in a terminal on the computer.';
			break;
		}
		lost = 0;
		if (said.instance !== instance) return reload();
		update.said = said;
		if (!said.step) break;
	}
	update.going = false;
}
