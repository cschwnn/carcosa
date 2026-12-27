import { asJson } from './browser.js';

export const NOTHING = { points: {}, copies: false, jumped: null };

export async function askPast(folder, does, runs, instead) {
	const response = await fetch('/api/past', asJson('POST', { folder, does, runs, instead })).catch(() => null);
	const said = await response?.json().catch(() => null);
	if (!response?.ok) throw Object.assign(new Error(said?.message ?? 'The chat server didn’t answer.'), { blocked: said?.blocked === true });
	return said;
}

export const isIn = ({ points }, run) => points[run]?.files > 0 && !points[run].out;

export async function makeCopy(wanted) {
	const response = await fetch('/api/arena/branch', asJson('POST', wanted)).catch(() => null);
	const said = await response?.json().catch(() => null);
	if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
	return said.folder;
}
