// Only an exact provider and model ID may take over an existing private chat.
export function selection(ready, picked, fixed) {
	const selected = ready.find(({ id }) => id === picked?.provider);
	if (fixed) return { provider: selected, model: selected?.models.find(({ id }) => id === picked.model) };

	const provider = selected ?? ready[0];
	// Older saved chats kept display names instead of IDs.
	const find = (id) => id && (provider?.models.find((model) => model.id === id) ?? provider?.models.find(({ full, name }) => id === full || id === name));
	return { provider, model: find(picked?.model) ?? find(provider?.usual?.model) ?? provider?.models[0] };
}
