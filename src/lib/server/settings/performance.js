import { readFileSync } from 'node:fs';
import { save } from '../disk.js';
import { isPerformance, USUAL } from '../../settings/performance.js';
import { performance } from './environment.js';

const FILE = performance.file;

function read() {
	try {
		const said = { ...USUAL, ...JSON.parse(readFileSync(FILE, 'utf8')) };
		if (isPerformance(said)) return { unload: said.unload, minutes: said.minutes };
		console.error('[performance]', `${FILE} makes no sense, so the usual settings count.`);
	} catch (cause) {
		if (cause.code !== 'ENOENT') console.error('[performance]', cause.message);
	}
	return USUAL;
}

let now;
export const settings = () => (now ??= read());

export async function change({ unload, minutes }) {
	await save(FILE, JSON.stringify({ unload, minutes }, null, '\t'));
	now = { unload, minutes };
}
