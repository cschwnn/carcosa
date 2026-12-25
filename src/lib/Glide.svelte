<script>
	import { onMount } from 'svelte';
	import './menu.css';

	// The highlight of a menu. There's only one, and it moves from row to row. It goes to the row they point at
	// or reach with the keyboard, and otherwise rests on the one that's picked.
	// Put it in the element the rows are in, which has to be positioned. `rows` is a selector.
	// Without `pointing` it only follows what the menu itself marks as picked. `rests` are the ones it rests on, the first that's there.
	const RESTS = ['[aria-expanded=true]', ':focus', '[aria-checked=true], [aria-selected=true], [aria-current=true]'];
	let { rows = '.pick-row', pointing = true, rests = RESTS } = $props();

	let light;

	onMount(() => {
		const list = light.parentElement;
		let pointed = null; // the row under the pointer
		let on = null; // the row it's at
		let place = '';
		let byKeys = false; // rows that scroll by under a resting pointer don't count

		// A menu can have another one in it, with a highlight of its own.
		const own = (row) => row?.closest(':has(> .pick-glide)') === list;
		const rowAt = (target) => [target.closest(rows)].find((row) => row && own(row) && !row.disabled) ?? null;

		function resting() {
			const all = [...list.querySelectorAll(rows)].filter(own);
			for (const kind of rests) {
				const row = all.find((row) => row.matches(kind));
				if (row) return row;
			}
		}

		function follow(slide = true) {
			if (!light) return; // the menu has just closed
			if (!pointed?.isConnected) pointed = null;
			const next = (pointing && pointed) || resting();
			light.classList.toggle('on', Boolean(next));
			light.classList.toggle('focused', next === document.activeElement);
			if (!next) {
				on = null;
				// Where a row used to be, it would still give the list something to scroll to.
				if (!slide) [place, light.style.cssText] = ['', 'transition:none'];
				return;
			}
			const [at, box] = [next, list].map((el) => el.getBoundingClientRect());
			const [x, y] = [at.left - box.left - list.clientLeft + list.scrollLeft, at.top - box.top - list.clientTop + list.scrollTop];
			const view = next.closest('[data-scroll]')?.getBoundingClientRect() ?? at;
			const cut = Math.max(0, view.top - at.top);
			const height = Math.max(0, Math.min(at.bottom, view.bottom) - at.top - cut);
			const there = `translate:${x}px ${y + cut}px;width:${at.width}px;height:${height}px;`;
			slide &&= Boolean(on?.isConnected); // it comes up in place, not from somewhere else
			on = next;
			if (there === place) return;
			place = there;
			light.style.cssText = slide ? there : `${there}transition:none`;
			if (slide) return;
			light.offsetWidth; // so that it's there before it may move again
			light.style.cssText = there;
		}

		function point({ target }) {
			const row = rowAt(target);
			if (row === pointed) return;
			if (!row && !resting()) return; // between rows it waits at the last one, to move on from there
			pointed = row;
			follow();
		}

		const heard = {
			pointermove(event) {
				byKeys = false;
				point(event);
			},
			pointerover: (event) => byKeys || point(event),
			wheel: () => (byKeys = false),
			keydown: () => (byKeys = true),
			pointerleave() {
				pointed = null;
				follow();
			},
			focusin({ target }) {
				if (!pointed?.contains(target)) pointed = null; // a click leaves it where it is
				follow();
			},
			focusout: () => queueMicrotask(follow)
		};
		for (const [type, act] of Object.entries(heard)) list.addEventListener(type, act, { passive: true });

		const scrolled = ({ target }) => target !== list && follow(false);
		list.addEventListener('scroll', scrolled, { capture: true, passive: true });

		// Another row gets picked: it moves there. The rows themselves change: it's there at once.
		const changes = new MutationObserver((all) => {
			const others = all.filter(({ target }) => target !== light);
			if (others.length) follow(others.every(({ type }) => type === 'attributes'));
		});
		changes.observe(list, { subtree: true, childList: true, attributeFilter: ['aria-expanded', 'aria-checked', 'aria-selected', 'aria-current'] });
		const sizes = new ResizeObserver(() => follow(false));
		sizes.observe(list);
		follow(false);
		return () => {
			list.removeEventListener('scroll', scrolled, { capture: true });
			changes.disconnect();
			sizes.disconnect();
		};
	});
</script>

<span bind:this={light} class="pick-glide" aria-hidden="true"></span>
