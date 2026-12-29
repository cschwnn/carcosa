<script>
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import { AT, AT_BACK, TOTAL, TOTAL_BACK } from './motion.js';

	// The welcome-to-chat transition on a timeline (F9). Chat.svelte moves the open chat,
	// this only shows where it is. The way back has a clock of its own.
	let { time, playing, speed, back, preview, words, onseek, onplay, onspeed, ondirection, onclose } = $props();

	const NAMES = {
		fold: 'Flower folds',
		bloom: 'Flower opens',
		word: 'Greeting',
		markX: 'Flower, sideways',
		markY: 'Flower, up',
		markScale: 'Flower, size',
		travel: 'Box and message',
		bubble: 'Message fades',
		draft: 'Text in the box',
		chevron: 'Arrow',
		status: 'Status',
		placeholder: 'Placeholder',
		rest: 'Rest of the chat',
		pulse: 'Flower pulses'
	};
	const HURRIED = ['draft', 'placeholder']; // on the way back these only move if the message hadn't arrived yet
	const FRAME = 1000 / 60;

	let track = $state();
	let slider = $state();

	const length = $derived(back ? TOTAL_BACK : TOTAL);

	const lanes = $derived(
		Object.entries(back ? AT_BACK : AT)
			.filter(([key]) => !(back && HURRIED.includes(key)) && !(preview && key === 'rest'))
			.map(([key, { at, for: duration, each = 0 }]) => {
				const to = key === 'pulse' ? TOTAL : at + duration + each * (words - 1);
				return { key, name: NAMES[key] ?? key, from: at, to };
			})
			.sort((a, b) => a.from - b.from)
	);

	const seek = (to) => onseek(Math.max(0, Math.min(length, to)));

	function drag(event) {
		if (event.type === 'pointermove' && !event.buttons) return;
		if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId);
		const box = track.getBoundingClientRect();
		seek(((event.clientX - box.left) / box.width) * length);
	}

	function onkeydown(event) {
		if (event.key === ' ' && !event.target.closest('button')) onplay();
		else if (event.key === 'ArrowLeft') seek(time - (event.shiftKey ? 100 : FRAME));
		else if (event.key === 'ArrowRight') seek(time + (event.shiftKey ? 100 : FRAME));
		else if (event.key === 'Home') seek(0);
		else if (event.key === 'End') seek(length);
		else return;
		event.preventDefault();
	}

	onMount(() => {
		slider.focus({ preventScroll: true });
		// Scrolling over the timeline moves through it. Not passive, or the page would scroll too.
		const onwheel = (event) => {
			event.preventDefault();
			seek(time + (event.deltaX + event.deltaY) * 1.5);
		};
		slider.addEventListener('wheel', onwheel, { passive: false });
		return () => slider?.removeEventListener('wheel', onwheel);
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class="panel" aria-label="Transition debugger" {onkeydown}>
	<div class="bar">
		<button type="button" class="icon" aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'} onclick={onplay}>
			<Icon name={playing ? 'pause' : 'play'} size={16} />
		</button>
		<span class="w-[118px] whitespace-nowrap tabular-nums">{Math.round(time)} / {length} ms</span>
		<div class="flex gap-0.5" role="group" aria-label="Direction">
			<button type="button" aria-pressed={!back} onclick={() => ondirection(false)}>Send</button>
			<button type="button" aria-pressed={back} onclick={() => ondirection(true)}>New chat</button>
		</div>
		<div class="flex gap-0.5" role="group" aria-label="Speed">
			{#each [0.1, 0.25, 0.5, 1] as rate (rate)}
				<button type="button" aria-pressed={speed === rate} onclick={() => onspeed(rate)}>{rate}×</button>
			{/each}
		</div>
		<button type="button" class="icon ml-auto" aria-label="Close" title="Close (F9)" onclick={onclose}><Icon name="close" size={14} /></button>
	</div>

	<div
		bind:this={slider}
		class="lanes"
		role="slider"
		tabindex="0"
		aria-label="Position in the transition"
		aria-valuemin="0"
		aria-valuemax={length}
		aria-valuenow={Math.round(time)}
		aria-valuetext="{Math.round(time)} milliseconds"
		onpointerdown={drag}
		onpointermove={drag}
	>
		<div class="names">
			{#each lanes as lane (lane.key)}
				<span class={['lane', time >= lane.from && time <= lane.to && 'on']}>
					<span class="truncate">{lane.name}</span>
					<span class="range">{Math.round(lane.from)}–{Math.round(lane.to)}</span>
				</span>
			{/each}
		</div>
		<div bind:this={track} class="track">
			{#each lanes as lane (lane.key)}
				<span class={['lane', time >= lane.from && time <= lane.to && 'on']}>
					<span class="block" style:left="{(lane.from / length) * 100}%" style:width="{((lane.to - lane.from) / length) * 100}%"></span>
				</span>
			{/each}
			<span class="head" style:left="{(time / length) * 100}%"></span>
		</div>
	</div>
</section>

<style>
	.panel {
		flex: none;
		border-top: 1px solid var(--color-line);
		background: var(--color-field);
		color: var(--color-soft);
		font-size: var(--text-tiny);
		line-height: 1.4;
		user-select: none;
		-webkit-user-select: none;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 12px;
		padding: 6px 8px;
	}
	button {
		min-width: var(--button);
		height: var(--button);
		padding: 0 8px;
		border-radius: 8px;
		cursor: pointer;
	}
	.icon {
		display: grid;
		width: var(--button);
		padding: 0;
		place-items: center;
		color: var(--color-ink);
	}
	button:hover,
	button[aria-pressed='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	button:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.lanes {
		display: flex;
		max-height: 34dvh;
		overflow-y: auto;
		gap: 12px;
		padding: 2px 16px 10px 12px;
		outline: none;
		cursor: ew-resize;
		touch-action: none;
	}
	.lanes:focus-visible .head {
		box-shadow: 0 0 0 1px var(--color-ink);
	}
	.names {
		width: min(210px, 38%);
		flex: none;
	}
	.lane {
		position: relative;
		display: flex;
		height: 15px;
		justify-content: space-between;
		gap: 8px;
		white-space: nowrap;
	}
	.lane.on {
		color: var(--color-ink);
	}
	.range {
		font-variant-numeric: tabular-nums;
	}
	.track {
		position: relative;
		flex: 1;
	}
	.block {
		position: absolute;
		top: 4px;
		height: 7px;
		border-radius: 4px;
		background: currentColor;
		opacity: 0.35;
	}
	.on .block {
		opacity: 1;
	}
	.head {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 1px;
		background: var(--color-ink);
	}
	@media (max-width: 560px) {
		.range {
			display: none;
		}
	}
</style>
