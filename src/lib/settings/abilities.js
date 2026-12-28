import { MODES, mayChange } from './modes.js';

const TALKS = { ...MODES[0], name: 'Only talks', about: 'Sees only the chat, and what you attach or point at with an @.', alone: 'It only sees this message. It can’t open files, search the web or run anything.' };

export function abilitiesOf({ where, usage, commands, connections, forgetful, keeps, plans }) {
	const works = !where;
	return {
		works,
		modes: works ? MODES.map(({ id }) => id).filter((id) => id !== 'plan' || plans) : [TALKS.id],
		adds: works,
		limits: Boolean(usage),
		commands: Boolean(commands),
		connects: Boolean(connections),
		forgetful: Boolean(forgetful),
		private: !keeps
	};
}

export const modesOf = (program) => (program?.works ? MODES.filter(({ id }) => program.modes.includes(id)) : [TALKS]);
export const changing = ({ id }) => mayChange(id);
export const changes = (program) => modesOf(program).some(changing);

export function modeIn(program, wanted) {
	const all = modesOf(program);
	const most = MODES.findIndex(({ id }) => id === wanted);
	return all.findLast(({ id }) => MODES.findIndex((mode) => mode.id === id) <= most) ?? all[0];
}

export const modeFor = (program, wanted, aim) => modeIn(program, aim?.kind === 'review' ? MODES[0].id : wanted).id;

export const effortIn = (model, wanted) => (model?.efforts?.some(({ id }) => id === wanted) ? wanted : model?.effort);
