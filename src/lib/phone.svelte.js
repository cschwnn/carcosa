import { untrack } from 'svelte';
import { cubicOut } from 'svelte/easing';
import { MediaQuery, SvelteSet } from 'svelte/reactivity';
import { reduced } from './browser.js';

export const phone = new MediaQuery('(pointer: coarse) and ((width < 600px) or (height < 500px))', false);

const LEAST = 40;
const BAR = 120;
const usual = { upright: 415, sideways: 292 };

let typing = $state(false);
export const keyboard = {
	get open() {
		return typing;
	}
};

export function makeRoom() {
	const view = window.visualViewport;
	const { style } = document.documentElement;
	const least = 110;
	const set = (name, value) => (typing ? style.setProperty(name, `${Math.max(0, value)}px`) : style.removeProperty(name));

	function fit() {
		const all = document.documentElement.clientHeight;
		const lost = all - view.height * view.scale;
		const way = all > window.innerWidth ? 'upright' : 'sideways';
		typing = lost > LEAST;
		if (lost > BAR) usual[way] = lost;
		const more = typing && lost < BAR && navigator.standalone && phone.current ? Math.max(0, Math.min(usual[way], all - least) - lost) : 0;
		set('--seen', view.height - more);
		set('--shift', view.offsetTop);
		set('--keyboard', all - view.height - view.offsetTop + more);
		set('--safe-bottom', 0);
		if (!typing && window.scrollY) window.scrollTo(0, 0);
	}

	const stop = new AbortController();
	for (const type of ['resize', 'scroll']) view?.addEventListener(type, fit, { signal: stop.signal });
	return () => stop.abort();
}

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

export const sheets = new SvelteSet();

export const sheet = (shut) => (el) => {
	if (!phone.current) return;
	return untrack(() => {
		el.popover = 'manual';
		el.showPopover();
		sheets.add(el);
		const stop = pullable(el, shut);
		return () => {
			stop();
			sheets.delete(el);
			el.removeAttribute('popover');
		};
	});
};

export function sink(el) {
	if (!sheets.delete(el) || reduced()) return { duration: 0 };
	const from = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
	const all = el.offsetHeight;
	return { duration: 240, easing: cubicOut, css: (_, way) => `transform: translateY(${from + way * (all - from)}px)` };
}

function pullable(el, shut) {
	let from = null;
	let pulling = false;
	let by = 0;
	let speed = 0;
	let last;

	function listAt(at) {
		for (; at !== el; at = at.parentElement) if (at.scrollHeight > at.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
		return el;
	}

	const heard = {
		touchstart({ touches, target }) {
			[pulling, by, speed] = [false, 0, 0];
			const { clientX: x, clientY: y } = touches[0];
			from = touches.length > 1 || target.closest('input, textarea, select') ? null : { x, y, list: listAt(target) };
		},
		touchmove(event) {
			if (!from) return;
			const { clientX, clientY } = event.touches[0];
			const [aside, down] = [Math.abs(clientX - from.x), clientY - from.y];
			if (!pulling) {
				if (Math.max(aside, Math.abs(down)) < 4) return;
				if (down <= aside || from.list.scrollTop > 0 || !event.cancelable) return (from = null);
				pulling = true;
			}
			event.preventDefault();
			if (last) speed = (clientY - last.y) / Math.max(1, event.timeStamp - last.at);
			last = { y: clientY, at: event.timeStamp };
			by = Math.max(0, down);
			el.style.transform = `translateY(${by}px)`;
		},
		touchend() {
			[from, last] = [null, null];
			if (!pulling) return;
			pulling = false;
			if (by > el.offsetHeight / 3 || (speed > 0.4 && by > 16)) return shut();
			el.style.transform = '';
			if (!reduced()) el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 260, easing: EASE });
		}
	};
	heard.touchcancel = heard.touchend;
	const stop = new AbortController();
	for (const [type, act] of Object.entries(heard)) el.addEventListener(type, act, { passive: type !== 'touchmove', signal: stop.signal });
	return () => stop.abort();
}
