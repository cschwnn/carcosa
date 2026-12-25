<script>
	import { tick, untrack } from 'svelte';
	import Flower from './Flower.svelte';
	import Icon from './Icon.svelte';
	import { quietLine } from './lines.js';
	import { EASE_BACK } from './motion.js';

	// The flower, what the model is doing right now, and (opened) everything it did and
	// shared of its thinking. The arrow comes before the line, so it stays put while
	// the words change. `hold` keeps the first line still during the welcome transition.
	// `onfold` gets the animation of the list, how much taller the list gets with it, and whether it's another answer's.
	let { turn, hold = false, pulsing = false, elapsed = 0, onfold } = $props();

	const DWELL = 850; // each line stays readable for at least this long
	const ENDINGS = { done: 'Thought process', stopped: 'Stopped', failed: 'Didn’t finish' };
	const EMPTY = {
		running: 'Nothing to show yet.',
		done: 'Answered without any steps to show.',
		stopped: 'Stopped before the first step.',
		failed: 'It failed before the first step.'
	};

	let open = $state(false);
	let box = $state(); // around the list
	let list = $state();
	let motion;
	let line = $state(untrack(() => ENDINGS[turn.status] ?? 'Processing'));
	let seen = 0;
	let queue = [];
	let changed = 0;

	const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	function say(next) {
		if (next === line) return;
		line = next;
		changed = Date.now();
	}

	function update() {
		if (turn.stages.length < seen) seen = 0; // tried again from scratch
		for (const stage of turn.stages.slice(seen)) queue.push(stage.id);
		seen = turn.stages.length;
		if (turn.asks?.length) return say('Waiting for your go-ahead');
		if (Date.now() - changed < DWELL) return;
		if (queue.length > 2) queue = queue.slice(-2); // catching up: skip to the latest
		const next = turn.stages.find((stage) => stage.id === queue[0]);
		if (next) {
			queue.shift();
			return say(next.text);
		}
		if (turn.writing) return say('Writing the reply');
		const quiet = quietLine(turn, Date.now() - turn.heard);
		if (quiet) say(quiet);
	}

	$effect(() => {
		if (hold) return;
		if (turn.status !== 'running') {
			queue = [];
			untrack(() => say(ENDINGS[turn.status]));
			return;
		}
		const timer = setInterval(update, 150);
		return () => clearInterval(timer);
	});

	const arrive = () => ({ duration: reduced() ? 0 : 400, css: (t) => `mask-position: ${(1 - t) * 100}% 0` });
	const leave = () => ({
		duration: reduced() ? 0 : 160,
		css: (t) => `opacity: ${t}; transform: translateY(${(t - 1) * 9}px)`
	});

	// How much of the list shows, at most down to the window's edge.
	function height() {
		const { top, height } = box.getBoundingClientRect();
		return Math.max(0, Math.min(height, innerHeight - top));
	}

	// Folds or unfolds the list, starting from the height it had. What's below the window's edge comes and goes
	// out of sight: with a lot of steps that's most of them, and the rest would just flash by.
	// Nothing is measured before a closed list moves, or the chat would already scroll to where it ends up.
	function fold(first) {
		const last = open ? Math.min(list.offsetHeight, innerHeight) : 0;
		const timing = { duration: reduced() ? 0 : Math.min(480, 220 + Math.abs(last - first) / 3), easing: EASE_BACK.travel };
		motion?.cancel();
		motion = box.animate([{ height: `${first}px` }, { height: `${last}px` }], timing);
		return { timing, grows: last - first };
	}

	async function toggle() {
		const from = height(); // halfway, if it's still moving
		const shade = from && getComputedStyle(list).opacity;
		open = !open;
		await tick();
		const { timing, grows } = fold(from);
		for (const old of list.getAnimations()) old.cancel();
		list.animate([{ opacity: shade }, { opacity: open ? 1 : 0 }], timing);
		onfold?.(motion, grows, false);
	}

	// Another answer has other steps. Scrolled past the top of the list, there's nothing to see of the change.
	let before = null;
	$effect.pre(() => {
		turn.run;
		before = untrack(() => (open && box?.getBoundingClientRect().top >= 0 ? height() : null));
	});
	$effect(() => {
		turn.run;
		if (before === null) return;
		untrack(() => {
			const { grows } = fold(before);
			onfold?.(motion, grows, true);
		});
	});
	const fade = () => ({ duration: before !== null && !reduced() ? 200 : 0, css: (t) => `opacity: ${t}` });

	// A long first sentence is cut in the line above and whole in its detail.
	const cut = (stage) => stage.kind === 'note' && stage.detail && stage.text.endsWith('…');
</script>

<div class="flex h-5 items-center gap-2 text-soft">
	<span data-mark-x class="block shrink-0 text-ink">
		<span data-mark-y class="block size-4"><Flower {pulsing} {elapsed} /></span>
	</span>
	<button
		type="button"
		class="relative flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md text-left before:absolute before:-inset-x-2 before:-inset-y-2.5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
		aria-expanded={open}
		aria-controls="steps-{turn.id}"
		onclick={toggle}
	>
		<span data-chevron class="shrink-0"><span class={['chevron', open && 'open']}><Icon name="more" size={12} /></span></span>
		<span data-status class="sweep grid min-w-0">
			{#key line}<span class="sweep line" in:arrive out:leave>{line}</span>{/key}
		</span>
	</button>
</div>

<div bind:this={box} id="steps-{turn.id}" class={['steps', open && 'open']} inert={!open}>
	{#key turn.run}
		<ol bind:this={list} class="pl-6 text-[12px] leading-[18px]" out:fade>
			{#each turn.stages as stage (stage.id)}
				<li class="flex gap-1.5 pt-2 last:pb-1.5">
					<span class="grid h-[18px] w-3 shrink-0 place-items-center text-soft">
						{#if stage.icon}<Icon name={stage.icon} size={12} />{:else}<span class="size-1 rounded-full bg-current"></span>{/if}
					</span>
					<div class="min-w-0 [overflow-wrap:anywhere]">
						<p class={['whitespace-pre-line', stage.kind === 'thought' ? 'text-soft' : 'text-ink']}>{cut(stage) ? stage.detail : stage.text}</p>
						{#if stage.detail && !cut(stage)}<p class="whitespace-pre-line text-soft">{stage.detail}</p>{/if}
					</div>
				</li>
			{:else}
				<li class="pt-2 pl-[18px] text-soft">
					{EMPTY[turn.status]}
				</li>
			{/each}
		</ol>
	{/key}
</div>

<style>
	.sweep {
		mask: linear-gradient(90deg, #000 34%, transparent 66%) 0 0 / 300% 100% no-repeat;
	}
	.line {
		grid-area: 1 / 1;
		justify-self: start;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.chevron {
		display: block;
		transition: transform 200ms ease-out;
	}
	.chevron.open {
		transform: rotate(90deg);
	}
	.steps {
		display: grid;
		align-items: start;
		height: 0;
		overflow: hidden;
	}
	.steps.open {
		height: auto;
	}
	.steps > ol {
		grid-area: 1 / 1;
		min-width: 0;
	}
	@media (prefers-reduced-motion: reduce) {
		.chevron {
			transition: none;
		}
	}
</style>
