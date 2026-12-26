import { api, asJson } from '../browser.js';

const TICK = 1000;
const HOUR = 3_600_000;
const LONG = 180_000;
const AFTER = 'carcosa.updating';

export const update = $state({ said: null, going: false, problem: '', finished: false });

let code = '';
let instance = '';

const ask = async (method = 'GET', body, query = '') => {
	const response = await api(`/api/update${query}`, body ? asJson(method, body) : {}).catch(() => null);
	const said = await response?.json().catch(() => null);
	if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
	return said;
};

export async function look(now = false) {
	if (update.going) return;
	const said = await ask('GET', null, now ? '?now' : '').catch(() => null);
	if (!said || update.going) return;
	update.said = said;
	if (said.step) follow();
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
	const bytes = crypto.getRandomValues(new Uint8Array(24));
	code = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
	try {
		update.said = await ask('POST', { code });
		follow();
	} catch (cause) {
		update.problem = cause.message;
	}
}

function reload() {
	try {
		sessionStorage.setItem(AFTER, '1');
	} catch {}
	if (code) history.replaceState(history.state, '', `${location.pathname}${location.search}#code=${code}`);
	location.reload();
}

async function follow() {
	update.going = true;
	instance ||= update.said.instance;
	for (let lost = 0; ; ) {
		await new Promise((done) => setTimeout(done, TICK));
		const door = await api('/api/session').catch(() => null);
		if (door?.status === 401) return reload();
		const said = door?.ok ? await ask().catch(() => null) : null;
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
