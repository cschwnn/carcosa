// The panels along the message box: the folder, the model and the effort. They open up or down, wherever
// there's room, and take turns in what looks like one box.

import { reduced } from './browser.js';

/** The room around the message box that `root` is in, inside the element `within`. */
export function around(root, within, beside = root.closest('form')) {
	const [box, at] = [beside, within].map((el) => el.getBoundingClientRect());
	return {
		wide: box.width >= 480, // enough for columns side by side
		// Clear of the buttons in the window's corners. In a wide window the bottom ones are off to the side.
		above: box.top - at.top - 62,
		below: at.bottom - box.bottom - (box.left - at.left < 48 ? 62 : 16)
	};
}

/**
 * Which way a panel this tall opens, and the height it has to do with if it doesn't fit.
 * One that takes over from another stays on its side if it can: `was` says whether that's up.
 */
export function fit(height, { above, below }, was) {
	const stays = was !== undefined && height <= (was ? above : below);
	const up = stays ? was : below < height && above > below;
	return { up, room: !stays && Math.max(above, below) < height ? (up ? above : below) : null };
}

const TALLEST = 300;

export function fitBelow(height, { above, below }) {
	const up = below < TALLEST && above > below;
	const free = up ? above : below;
	return { up, room: free < height ? free : null };
}

/* ---------- taking turns ---------- */

// What's in the box slides out to one side, what's next comes in from the other, and the height follows.
// `place` says where a panel's button is in the row, so that it moves the same way as they do.
// A panel is an element with the class `paged`, and all it shows is in a `pick-page` in there.

const TIME = 340; // ms
const SOFT = 'cubic-bezier(0.2, 0.7, 0.3, 1)';
const FAR = 200; // px, or less in a narrow window
const ID = 'turn';

let shown = null; // the panel that's open: { box, place, up, shut }
let last = null; // the one that's making way for it, and `old`, what it looked like

/** Whether a press, or the focus, went to something outside of `root`. Pressing the button of another panel doesn't count, since that one takes over. */
export function elsewhere({ type, target, relatedTarget }, root) {
	const left = type === 'focusout';
	const to = left ? relatedTarget : target;
	const group = root?.querySelector('[data-panel]')?.dataset.panel;
	return Boolean(to) && !root?.contains(to) && !to.closest?.(`[data-panel="${group}"]:enabled${left ? ':active' : ''}`);
}

/** For a panel that's about to open: closes the one that's open, and returns whether that opened upwards. */
export function takeOver() {
	last = shown && { ...shown, old: look(shown.box) };
	shown = null;
	last?.shut();
	return last?.up;
}

/** The `out:` transition of every panel. It keeps one that makes way for another until that's done. */
export function leave(box) {
	if (shown?.box === box) shown = null;
	return { duration: last?.box === box && !reduced() ? TIME : 0 };
}

/** For a panel that has just opened, once it has its size. `shut` closes it, and a `loose` one is as tall as what's in it, see `follow`. */
export function arrive(next) {
	const from = last;
	[shown, last] = [next, null];
	if (!from || reduced()) return; // it rises, see menu.css
	if (from.up !== next.up) return from.box.animate({ opacity: [1, 0] }, { duration: 100, fill: 'forwards' });
	next.box.style.animation = 'none';

	const { old } = from;
	from.box.getAnimations({ subtree: true }).forEach((motion) => motion.id === ID && motion.cancel()); // it was still coming in

	const now = look(next.box);
	const side = Math.sign(next.place - from.place) * Math.min(FAR, next.box.offsetWidth * 0.4);
	const box = {
		'--bar': Array(2).fill('transparent'),
		width: [`${old.width}px`, `${now.width}px`],
		alignItems: Array(2).fill(next.align ?? 'flex-end'),
		height: [`${old.height}px`, `${now.height}px`],
		maxHeight: ['none', 'none'],
		overflow: ['hidden', 'hidden'],
		justifyContent: Array(2).fill(next.up ? 'flex-end' : 'flex-start') // the edge at the message box stays put
	};
	const through = { background: 'transparent', boxShadow: 'none', zIndex: '2', pointerEvents: 'none' }; // only the new one is a box
	const pin = ({ tall, broad }, loose) => ({ width: Array(2).fill(`${broad}px`), ...(!loose && { height: Array(2).fill(`${tall}px`), flex: ['none', 'none'] }) });
	const page = (at, loose, ...x) => ({ transform: x.map((x) => `translateX(${x}px)`), ...pin(at, loose) });
	const play = (el, frames, timing) => el.animate(frames, { duration: TIME, easing: SOFT, fill: 'both', id: ID, ...timing });

	play(from.box, { ...box, ...Object.fromEntries(Object.entries(through).map(([name, value]) => [name, [value, value]])) });
	play(old.page, page(old, false, old.x, -side));
	play(old.page, { opacity: [old.opacity, 0] }, { duration: TIME * 0.5 });
	play(next.box, box, { fill: 'backwards' });
	play(now.page, page(now, next.loose, side, 0), { fill: 'backwards' });
	play(now.page, { opacity: [0, 1] }, { duration: TIME * 0.7, delay: TIME * 0.1, fill: 'backwards' });
}

// Where a panel is right now, also in the middle of a turn. Layout pixels, even if a parent scales the chat.
function look(box) {
	const page = box.querySelector(':scope > .pick-page');
	const { transform, opacity } = getComputedStyle(page);
	return { page, height: box.offsetHeight, width: box.offsetWidth, tall: page.offsetHeight, broad: page.offsetWidth, x: new DOMMatrixReadOnly(transform).e, opacity: Number(opacity) };
}

export function follow(box) {
	let goal = box.offsetHeight;
	const moving = () => box.getAnimations().some(({ id, playState }) => id === ID && playState === 'running');

	function natural() {
		box.style.setProperty('height', 'auto', 'important');
		box.style.setProperty('max-height', 'var(--most)', 'important');
		const height = box.offsetHeight;
		box.style.removeProperty('height');
		box.style.removeProperty('max-height');
		return height;
	}

	const changes = new MutationObserver(() => {
		const from = moving() ? box.offsetHeight : goal;
		const to = natural();
		if (to === goal) return;
		goal = to;
		if (!reduced()) box.animate({ height: [`${from}px`, `${to}px`], '--bar': ['transparent', 'transparent'] }, { duration: TIME, easing: SOFT, id: ID });
	});
	const sizes = new ResizeObserver(() => {
		if (!moving()) goal = box.offsetHeight;
	});
	changes.observe(box, { subtree: true, childList: true, characterData: true });
	sizes.observe(box);
	return () => {
		changes.disconnect();
		sizes.disconnect();
	};
}
