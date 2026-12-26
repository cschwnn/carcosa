const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);

function become(item, other) {
	for (const key of Object.keys(item)) if (!(key in other)) delete item[key];
	Object.assign(item, other);
}

function lists(mine = [], before = [], theirs = []) {
	const [ours, old] = [mine, before].map((all) => new Map(all.map((item) => [item.id, item])));
	const there = new Set(theirs.map(({ id }) => id));
	const kept = theirs
		.filter(({ id }) => ours.has(id) || !old.has(id))
		.map((item) => {
			const own = ours.get(item.id);
			if (!own) return item;
			if (same(own, old.get(item.id))) become(own, item);
			return own;
		});
	return [...kept, ...mine.filter(({ id }) => !there.has(id) && !old.has(id))];
}

export function together(chat, base = {}, theirs) {
	chat.turns = lists(chat.turns, base.turns, theirs.turns);
	chat.queue = lists(chat.queue, base.queue, theirs.queue);
	for (const key of ['title', 'folder', 'mode', 'choice']) if (key in theirs && same(chat[key], base[key])) chat[key] = theirs[key];
	const own = Object.entries(chat.tips ?? {}).filter(([thread, at]) => !same(at, base.tips?.[thread]));
	chat.tips = { ...theirs.tips, ...Object.fromEntries(own) };
}
