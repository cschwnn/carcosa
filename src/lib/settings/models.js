import { changes } from './abilities.js';

// A model can appear twice under a program's default alias and its full ID.
export function battlePool(programs, mode) {
	const choices = new Map();
	for (const program of programs) {
		if (!program.on || (mode !== 'read' && !changes(program))) continue;
		for (const model of program.models) {
			choices.set(`${program.id}:${model.full ?? model.id}`, {
				provider: program.id, model: model.id, effort: model.effort, name: model.name
			});
		}
	}
	return [...choices.values()];
}

// Only an exact provider and model ID may take over an existing private chat.
export function selection(ready, picked, fixed) {
	const selected = ready.find(({ id }) => id === picked?.provider);
	if (fixed) return { provider: selected, model: selected?.models.find(({ id }) => id === picked.model) };

	const provider = selected ?? ready[0];
	// Older saved chats kept display names instead of IDs.
	const find = (id) => id && (provider?.models.find((model) => model.id === id) ?? provider?.models.find(({ full, name }) => id === full || id === name));
	return { provider, model: find(picked?.model) ?? find(provider?.usual?.model) ?? provider?.models[0] };
}

// Prefer another agent. With one agent, compare two of its models, or two efforts of its only model.
export function opponent(programs, choice) {
	const { provider, model } = selection(programs, choice, false);
	if (!model) return null;
	const other = programs.find((one) => one !== provider) ?? provider;
	const usual = selection([other], null, false).model;
	const next = other !== provider ? usual : other.models.find((one) => one !== model) ?? model;
	const effort = next === model ? next.efforts.find(({ id }) => id !== choice?.effort)?.id : next.effort;
	return { provider: other.id, model: next.id, effort: effort ?? next.effort };
}
