import { MediaQuery } from 'svelte/reactivity';

export const phone = new MediaQuery('(pointer: coarse) and ((width < 600px) or (height < 500px))', false);

let room = $state(0);

export const keyboard = {
	get room() {
		return room;
	}
};

export function watchKeyboard() {
	const view = window.visualViewport;
	if (!view) return;
	const look = () => {
		const up = phone.current && Math.abs(view.scale - 1) < 0.01 && innerHeight - view.height > 100;
		room = up ? Math.round(view.height) : 0;
		if (up && view.offsetTop) scrollTo(0, 0);
	};
	look();
	view.addEventListener('resize', look);
	view.addEventListener('scroll', look);
	return () => {
		view.removeEventListener('resize', look);
		view.removeEventListener('scroll', look);
	};
}

const FAR = 60;

function scrollsAside(el, top) {
	for (; el && el !== top; el = el.parentElement)
		if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
	return false;
}

export const swipe = (ways) => (box) => {
	let from = null;
	const start = ({ touches, target }) => {
		from = touches.length === 1 && !target.closest('input, textarea, select, .pick-menu') && !scrollsAside(target, box) ? touches[0] : null;
	};
	const end = ({ changedTouches: [to] }) => {
		if (!from) return;
		const [x, y] = [to.clientX - from.clientX, to.clientY - from.clientY];
		from = null;
		if (Math.abs(x) > FAR && Math.abs(x) > 2 * Math.abs(y)) ways[x > 0 ? 'right' : 'left']?.();
		else if (y > FAR && y > 2 * Math.abs(x)) ways.down?.();
	};
	box.addEventListener('touchstart', start, { passive: true });
	box.addEventListener('touchend', end, { passive: true });
	return () => {
		box.removeEventListener('touchstart', start);
		box.removeEventListener('touchend', end);
	};
};
