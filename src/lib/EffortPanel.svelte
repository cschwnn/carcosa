<script>
	import Flower from './Flower.svelte';
	import Icon from './Icon.svelte';

	// How hard the model thinks, as a bar from its lowest level to its highest, and whether it
	// answers in fast mode. The bar is a range input that can't be seen: what shows is drawn
	// under it. It takes on colour with every level. At the highest one a light runs up to the handle,
	// the flower blooms in it, and from then on it draws in what drifts along the bar.
	let { model, levels, effort, fast, onpick } = $props();

	let input = $state();
	let aim = $state(null); // where the handle is held, in levels. It can be between two
	let dragging = $state(false); // rather than just pressed
	let moved = $state(false); // since the panel opened
	let byKeys = $state(false); // draw a focus ring only while they use the keyboard
	let from; // where the pointer went down

	const last = $derived(levels.length - 1);
	const picked = $derived(Math.max(0, levels.findIndex(({ id }) => id === effort)));
	const at = $derived(aim === null ? picked : Math.round(aim));
	const full = $derived(at === last);
	const share = (step) => (last ? step / last : 0);

	// The input goes its own way while it's held.
	$effect(() => {
		if (aim === null) input.value = picked;
	});

	function go(step) {
		if (step !== picked) onpick({ effort: levels[step].id });
	}

	// Pressed, the handle slides to the pointer. Dragged, it stays right under it.
	function oninput() {
		aim = input.valueAsNumber;
		if (at !== picked) moved = true;
	}

	// The handle slides on to the nearest level. Nothing outside the bar changes until now, so
	// there's nothing to slow a drag down.
	function release() {
		from = undefined;
		dragging = false;
		if (aim === null) return;
		go(at);
		aim = null;
	}

	function onkeydown(event) {
		const step = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: last }[event.key];
		if (step === undefined) return;
		event.preventDefault();
		byKeys = moved = true;
		go(Math.min(last, Math.max(0, step)));
	}
</script>

<svelte:window
	onpointermove={({ clientX }) => {
		if (from !== undefined && Math.abs(clientX - from) > 2) dragging = true;
	}}
	onpointerup={release}
	onpointercancel={release}
/>

<div class="panel">
	<div class={['bar', full && 'full', full && moved && 'arrived', dragging && 'dragging', byKeys && 'keys']} style:--spot={share(aim ?? picked)}>
		<div class="track">
			<div class="fill">
				{#if full}
					{#each { length: 9 }, i}<i class="speck" style:--n={i}></i>{/each}
					{#if moved}<i class="light"></i>{/if}
				{/if}
			</div>
			{#each levels as { id }, i (id)}
				<i class={['stop', i <= at && 'passed']} style:--at={share(i)}></i>
			{/each}
		</div>
		<div class="slide">
			<div class="handle">
				{#if full && moved}
					<i class="wave"></i>
					{#each { length: 12 }, i}<i class="petal" style:--turn="{i * 30}deg" style:--far="{i % 2 ? -21 : -30}px"></i>{/each}
				{/if}
				<div class="flower"><Flower /></div>
			</div>
		</div>
		<div class="names" aria-hidden="true">
			{#each levels as { id, name }, i (id)}
				<span class={i === at ? 'text-ink' : 'text-soft'} style:--at={share(i)}>{name}</span>
			{/each}
		</div>
		<input
			bind:this={input}
			type="range"
			min="0"
			max={last}
			step="any"
			aria-label="Effort"
			aria-valuetext={levels[at].name}
			title={levels[at].about}
			{oninput}
			onchange={release}
			onpointerdown={({ clientX }) => {
				from = clientX;
				byKeys = false;
			}}
			{onkeydown}
		/>
	</div>

	<!-- Shown first, but Tab goes from the bar to the switch. -->
	<div class="-order-1 flex flex-wrap items-center gap-x-3 px-2">
		<p class="flex h-[30px] items-center gap-2 text-soft">Effort <span class="level text-ink">{levels[at].name}</span></p>
		<p class="note text-soft">{model.fast ?? `${model.name} has no fast mode`}</p>
		<button type="button" role="switch" aria-checked={fast} disabled={!model.fast} class="fast" onclick={() => onpick({ fast: !fast })}>
			<Icon name="bolt" size={12} />Fast<span class="switch"></span>
		</button>
	</div>
</div>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		container-type: inline-size;
	}

	.note {
		margin-left: auto;
	}
	.fast {
		display: flex;
		position: relative;
		height: 22px;
		margin: 4px -5px 4px 0;
		padding: 0 5px;
		align-items: center;
		gap: 5px;
		border-radius: 7px;
		color: var(--color-soft);
		cursor: pointer;
	}
	/* Taller than it looks, for fingers. */
	.fast::before {
		content: '';
		position: absolute;
		inset: -6px 0;
	}
	.fast:enabled:hover,
	.fast[aria-checked='true'] {
		color: var(--color-ink);
	}
	.fast:disabled {
		cursor: default;
		opacity: 0.45;
	}
	.fast:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.switch {
		width: 24px;
		height: 14px;
		margin-left: 3px;
		padding: 2px;
		border-radius: 7px;
		background: color-mix(in oklab, var(--color-soft) 40%, var(--color-line));
		transition: background 160ms;
	}
	.switch::before {
		content: '';
		display: block;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--color-field);
		transition: transform 160ms cubic-bezier(0.2, 0.7, 0.3, 1);
	}
	[aria-checked='true'] > .switch {
		background: var(--color-ink);
	}
	[aria-checked='true'] > .switch::before {
		transform: translateX(10px);
	}

	.bar {
		--handle: 26px;
		--slide: 260ms cubic-bezier(0.2, 0.7, 0.3, 1);
		position: relative;
		margin: 2px 8px 6px;
	}
	.track {
		position: relative;
		height: var(--handle);
		overflow: hidden;
		border-radius: calc(var(--handle) / 2);
		background: var(--color-line);
	}
	/* As wide as the track, and pushed out of it to the left. Only transforms move here: they don't
	   need a new layout for every frame, so the handle keeps up with the pointer. */
	.fill {
		position: absolute;
		inset: 0;
		overflow: hidden;
		border-radius: calc(var(--handle) / 2);
		/* None at the lowest level, so there the handle is all there is. */
		background: color-mix(in oklab, var(--color-bloom) min(var(--spot) * 200%, 15% + var(--spot) * 65%), var(--color-line));
		transform: translateX(calc((var(--spot) - 1) * (100% - var(--handle))));
		transition:
			transform var(--slide),
			background 260ms;
		will-change: transform;
	}
	.slide {
		position: absolute;
		inset: 0 calc(var(--handle) / 2) auto;
		height: var(--handle);
		transform: translateX(calc(var(--spot) * 100%));
		transition: transform var(--slide);
		will-change: transform;
	}
	.dragging .fill,
	.dragging .slide {
		transition: none;
	}
	/* The highest level: a slow current, and lighter patches that go along it at another pace. */
	.fill::before,
	.fill::after {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 200%;
		opacity: 0;
		transition: opacity 500ms;
	}
	.fill::before {
		--deep: color-mix(in oklab, var(--color-bloom) 78%, #0b3a5c);
		background: linear-gradient(90deg, var(--deep), var(--color-bloom), var(--deep), var(--color-bloom), var(--deep));
	}
	.fill::after {
		--pale: color-mix(in oklab, var(--color-bloom) 45%, #fff);
		background:
			radial-gradient(closest-side, var(--pale), transparent) 0 -14px / 50% 40px repeat-x,
			radial-gradient(closest-side, var(--pale), transparent) 0 8px / 25% 30px repeat-x;
	}
	.full .fill::before {
		opacity: 1;
		animation: flow 9s linear infinite;
	}
	.full .fill::after {
		opacity: 0.55;
		animation: flow 5.5s linear infinite;
	}
	.stop,
	.names > span {
		position: absolute;
		left: calc(var(--handle) / 2 + var(--at) * (100% - var(--handle)));
	}
	.stop {
		top: 50%;
		width: 4px;
		height: 4px;
		margin: -2px;
		border-radius: 50%;
		background: color-mix(in oklab, var(--color-soft) 55%, transparent);
		transition: background 200ms;
	}
	.stop.passed {
		background: rgb(255 255 255 / 0.6);
	}
	.handle {
		position: absolute;
		top: 3px;
		left: calc(3px - var(--handle) / 2);
		width: calc(var(--handle) - 6px);
		height: calc(var(--handle) - 6px);
		border-radius: 50%;
		background: light-dark(#fff, #f4f2ee);
		box-shadow:
			0 0 0 0.5px rgb(0 0 0 / 0.1),
			0 1px 4px rgb(0 0 0 / 0.22);
	}
	.keys:focus-within .handle {
		outline: 2px solid var(--color-ink);
		outline-offset: 5px;
	}
	.names {
		position: relative;
		height: 24px;
		line-height: 1.5;
	}
	.names > span {
		top: 6px;
		transform: translateX(-50%);
		white-space: nowrap;
		transition: color 160ms;
	}
	/* The outer ones line up with the edge of the handle. */
	.names > span:first-child {
		left: 3px;
		transform: none;
	}
	.names > span:last-child {
		right: 3px;
		left: auto;
		transform: none;
	}
	.full .names > span:last-child {
		color: var(--color-bloom);
	}
	.level {
		display: none;
	}
	/* Seven names take more room than a phone has. The one that's on goes beside the title then. */
	@container (width < 540px) {
		.names {
			display: none;
		}
		.bar {
			margin-bottom: 10px;
		}
		.level {
			display: inline;
		}
		.fast {
			margin-left: auto;
		}
		.note {
			order: 1;
			width: 100%;
			margin: -4px 0 8px;
			line-height: 1.5;
		}
	}

	:global(.sheet) .bar {
		--handle: 44px;
		margin-block: 6px 12px;
	}
	:global(.sheet) .fast {
		height: 36px;
		margin-block: 0;
	}

	/* Covers the names too, so those can be clicked. Its own handle has to be as wide as the one that shows. */
	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		appearance: none;
		opacity: 0;
		cursor: pointer;
		touch-action: pan-y;
	}
	input::-webkit-slider-thumb {
		width: var(--handle);
		height: var(--handle);
		appearance: none;
	}
	input::-moz-range-thumb {
		width: var(--handle);
		height: var(--handle);
		border: 0;
	}

	/* Getting to the highest level: the light arrives, then the handle and the flower open up. */
	.flower {
		position: absolute;
		inset: 2px;
		scale: 0;
		color: light-dark(var(--color-bloom), #2f7f9b);
		transition: scale 160ms;
	}
	.full .flower {
		scale: 1;
		animation: turn 14s linear infinite;
	}
	.arrived .flower {
		transition: scale 560ms 300ms cubic-bezier(0.34, 1.56, 0.64, 1);
		animation:
			unfurl 900ms 300ms cubic-bezier(0.2, 0.7, 0.3, 1) backwards,
			turn 14s 1200ms linear infinite;
	}
	.arrived .handle {
		animation: swell 520ms 260ms cubic-bezier(0.3, 0, 0.3, 1);
	}
	.handle::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: 50%;
		box-shadow: 0 0 10px 3px color-mix(in oklab, var(--color-bloom) 40%, #fff);
		opacity: 0;
		transition: opacity 400ms;
	}
	.full .handle::after {
		opacity: 0.9;
		animation: breathe 2.6s ease-in-out infinite alternate;
	}
	.light {
		position: absolute;
		inset: 0 auto 0 0;
		width: 40%;
		background: linear-gradient(90deg, transparent, rgb(255 255 255 / 0.75) 80%, transparent);
		opacity: 0;
		animation: run 460ms cubic-bezier(0.5, 0, 0.7, 0.6);
	}
	.speck {
		--y: calc((mod(var(--n) * 7, 17) - 8) * 1px);
		--time: calc(3.2s + mod(var(--n), 3) * 0.9s);
		position: absolute;
		inset: 50% 0 auto;
		opacity: 0;
		animation: drift var(--time) calc(var(--time) * var(--n) / -9) cubic-bezier(0.4, 0.2, 0.8, 0.7) infinite; /* spread out from the start */
	}
	.speck::before {
		content: '';
		position: absolute;
		top: -1.5px;
		width: calc(4px + mod(var(--n), 2) * 2px);
		height: 3px;
		border-radius: 50%;
		background: #fff;
	}
	.wave,
	.petal {
		position: absolute;
		opacity: 0;
	}
	.wave {
		inset: 0;
		border: 1.5px solid var(--color-bloom);
		border-radius: 50%;
		animation: ripple 700ms 400ms cubic-bezier(0.2, 0.7, 0.3, 1);
	}
	.petal {
		top: 50%;
		left: 50%;
		width: 4px;
		height: 7px;
		margin: -3.5px -2px;
		border-radius: 50%;
		background: var(--color-bloom);
		animation: burst 900ms 400ms cubic-bezier(0.15, 0.7, 0.3, 1);
	}
	@keyframes turn {
		to {
			rotate: 360deg;
		}
	}
	@keyframes unfurl {
		from {
			rotate: -200deg;
		}
	}
	@keyframes swell {
		45% {
			scale: 1.22;
		}
	}
	@keyframes breathe {
		to {
			opacity: 0.35;
		}
	}
	@keyframes run {
		from {
			opacity: 1;
			transform: translateX(-100%);
		}
		to {
			opacity: 1;
			transform: translateX(150%);
		}
	}
	@keyframes flow {
		from {
			transform: translateX(-50%);
		}
	}
	@keyframes drift {
		from {
			opacity: 0;
			transform: translate(0, var(--y));
		}
		15%,
		80% {
			opacity: 0.75;
		}
		to {
			opacity: 0;
			transform: translate(calc(100% - 16px), 0);
		}
	}
	@keyframes ripple {
		from {
			opacity: 0.8;
		}
		to {
			opacity: 0;
			scale: 2.7;
		}
	}
	@keyframes burst {
		from {
			opacity: 1;
			transform: rotate(var(--turn)) translateY(-8px);
		}
		60% {
			opacity: 0.8;
		}
		to {
			opacity: 0;
			transform: rotate(calc(var(--turn) + 24deg)) translateY(var(--far)) scale(0.4);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bar,
		.bar *,
		.bar *::before {
			animation: none !important;
			transition: none !important;
		}
		.speck,
		.light {
			display: none;
		}
	}
</style>
