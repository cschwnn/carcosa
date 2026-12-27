const NOTE = /(^|\n)\s*<remember(?:\s+instead="([\w-]*)")?\s*>([\s\S]*?)<\/remember>[ \t]*/g;
const BEGUN = /(^|\n)\s*<remember\b[^\n]*(\n[\s\S]*)?$/;
const OPENING = '<remember';

const fenced = (text) => (text.match(/^\s*(```|~~~)/gm)?.length ?? 0) % 2 === 1;

export function apart(raw, ended = false) {
	const notes = [];
	let shown = raw.replace(NOTE, (all, _, instead, text, at) => {
		if (fenced(raw.slice(0, at))) return all;
		notes.push({ text: text.trim(), ...(instead && { instead }) });
		return '';
	});
	if (!ended) {
		const from = shown.search(BEGUN);
		if (from >= 0 && !fenced(shown.slice(0, from))) shown = shown.slice(0, from);
		else {
			const line = shown.lastIndexOf('\n') + 1;
			const last = shown.slice(line).trimStart();
			if (last && OPENING.startsWith(last) && !fenced(shown.slice(0, line))) shown = shown.slice(0, line);
		}
	}
	return { shown, notes };
}

export function sift(emit) {
	let raw = '';
	let sent = '';
	let doubt = false;
	const update = (ended) => {
		const { shown, notes } = apart(raw, ended);
		doubt = shown !== raw;
		if (!shown.startsWith(sent)) {
			let same = 0;
			while (same < shown.length && shown[same] === sent[same]) same++;
			emit({ type: 'unsaid', length: sent.length - same });
			sent = sent.slice(0, same);
		}
		if (shown.length > sent.length) emit({ type: 'text', delta: shown.slice(sent.length) });
		sent = shown;
		return notes;
	};
	return {
		emit(event) {
			if (event.type === 'text') {
				raw += event.delta;
				if (doubt || event.delta.includes('<')) return void update();
				sent += event.delta;
				return emit(event);
			}
			if (event.type === 'unsaid') {
				raw = raw.slice(0, raw.length - event.length);
				return void update();
			}
			emit(event);
		},
		end: () => (doubt || raw.includes(OPENING) ? update(true) : [])
	};
}
