<script>
	import { tick } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import { copyText } from './browser.js';
	import './menu.css';

	// The three dots beside a reply: which model wrote it, what that took, and what can be done with it.
	// `onagain` asks for another one, if there can be.
	// `line` is how far down from here the line starts that the dots belong to.
	// `within` is the conversation, which the card has to fit in.
	let { about, reply, line, within, disabled, onagain, onafresh = null, onopinion = null, bar = false } = $props();

	const id = $props.id();
	let open = $state(false);
	let up = $state(false);
	let root = $state();
	let button = $state();
	let card = $state();
	let from; // the scroll position it was opened at
	let copied = $state(false);

	async function copy() {
		copied = await copyText(reply.trim());
		if (copied) setTimeout(() => (copied = open = false), 900);
	}

	const acts = $derived(
		[
			reply && { name: copied ? 'Copied' : 'Copy reply', icon: copied ? 'check' : 'copy', run: copy, stays: true },
			onagain && { name: reply ? 'Another answer' : 'Try again', icon: 'again', run: onagain },
			onafresh && { name: 'Undo and answer again', icon: 'again', run: onafresh, rare: true },
			onopinion && { name: 'Second opinion', icon: 'eye', run: onopinion }
		].filter(Boolean)
	);

	const quick = $derived(bar ? acts.filter(({ rare }) => !rare) : []);
	const listed = $derived(bar ? acts.filter(({ rare }) => rare) : acts);

	const count = (tokens, what) => `${tokens.toLocaleString()}\u00a0${what}`; // stays together when the row wraps
	const tokens = ({ read, cached, written }) => {
		// The first replies with dots were saved without `cached`.
		const input = cached === undefined ? [count(read, 'in')] : [count(read - cached, 'new'), count(cached, 'cached')];
		return [...input, count(written, 'out')].join(', ');
	};
	const rows = $derived(
		[
			['Model', about.model],
			['Effort', about.effort],
			['Speed', about.fast && 'Fast'],
			['Program', about.by],
			['Time', about.ms && duration(about.ms)],
			['Tokens', about.read && tokens(about)],
			['Finished', about.at && new Date(about.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })]
		].filter(([, value]) => value)
	);

	function duration(ms) {
		if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
		const seconds = Math.round(ms / 1000);
		return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
	}

	async function toggle() {
		if (open) return (open = false);
		const [at, box] = [button.getBoundingClientRect(), within.getBoundingClientRect()];
		from = within.scrollTop;
		open = true;
		await tick();
		// Down, unless it only fits above. Clear of the message box and of the buttons in the top corners.
		const below = box.bottom - parseFloat(getComputedStyle(within).paddingBottom) + 24 - at.bottom;
		const above = at.top - box.top - 54;
		up = card.offsetHeight > below && card.offsetHeight <= above;
	}
</script>

<svelte:window
	onscrollcapture={() => {
		// Scrolled along, it would end up on top of the message box.
		if (open && Math.abs(within.scrollTop - from) > 24) open = false;
	}}
	onpointerdown={(event) => {
		if (!root.contains(event.target)) open = false;
	}}
	onkeydown={(event) => {
		if (event.key !== 'Escape' || !open) return;
		open = false;
		button.focus();
	}}
/>

<!-- It takes no height, so nothing moves when the reply is finished: the dots sit in the margin, next to its first line. -->
<div bind:this={root} data-reply class={bar ? 'acts' : 'relative h-0'} style:--line="{line}px">
	{#each quick as { name, icon, run } (name === 'Copied' ? 'Copy reply' : name)}
		<button type="button" class="quick" aria-label={name} title={name} {disabled} onclick={run}><Icon name={icon} size={19} /></button>
	{/each}
	<button
		bind:this={button}
		type="button"
		class={bar ? 'quick' : 'dots'}
		aria-label="About this reply"
		title="About this reply"
		aria-expanded={open}
		aria-controls={open ? id : undefined}
		{disabled}
		onclick={toggle}
	>
		<Icon name="dots" size={bar ? 19 : 16} />
	</button>

	{#if open}
		<div bind:this={card} {id} class={['pick-menu card', up ? 'up' : 'down']}>
			{#if listed.length}
				<div class="relative isolate flex flex-wrap gap-1">
					<Glide />
					{#each listed as { name, icon, run, stays } (icon + name)}
						<button
							type="button"
							class="pick-row act"
							onclick={() => {
								if (!stays) open = false;
								run();
							}}><Icon name={icon} size={14} />{name}</button
						>
					{/each}
				</div>
			{/if}
			{#if rows.length}
				<dl class={listed.length && 'lined'}>
					{#each rows as [name, value] (name)}
						<dt class="text-soft">{name}</dt>
						<dd>{value}</dd>
					{/each}
				</dl>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* As far from the text as the arrow above is from the flower, counting the air inside the icons. */
	.dots {
		position: absolute;
		top: var(--line);
		right: calc(100% + 10px);
		display: flex;
		height: 20px;
		align-items: center;
		border-radius: 4px;
		color: var(--color-soft);
		cursor: pointer;
		animation: appear 200ms;
	}
	.dots:hover,
	.dots[aria-expanded='true'] {
		color: var(--color-ink);
	}
	.dots:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.dots:disabled {
		cursor: default;
	}
	/* Easier to hit than it looks. */
	.dots::before {
		content: '';
		position: absolute;
		inset: -4px -8px -4px -2px;
	}
	/* Fingers need still more, even if that covers the first letter of the last lines. */
	@media (pointer: coarse) {
		.dots::before {
			inset: -12px -20px -12px -2px;
		}
	}

	.acts {
		position: relative;
		display: flex;
		gap: 2px;
		margin: 10px 0 0 -10px;
	}
	.quick {
		display: grid;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		place-items: center;
		color: var(--color-soft);
		cursor: pointer;
	}
	.quick:active,
	.quick[aria-expanded='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.quick:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	.acts .card {
		left: 10px;
	}
	.card {
		left: 0;
	}
	.act {
		gap: 7px;
	}
	.act:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	dl {
		display: grid;
		grid-template-columns: auto auto;
		gap: 5px 16px;
		padding: 6px 8px;
	}
	dl.lined {
		margin-top: 4px;
		padding-top: 9px;
		border-top: 1px solid var(--color-line);
	}
	.card.up {
		bottom: calc(6px - var(--line));
	}
	.card.down {
		top: calc(var(--line) + 26px);
	}
	.acts .card.up {
		bottom: calc(100% + 6px);
	}
	.acts .card.down {
		top: calc(100% + 6px);
	}
	@keyframes appear {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dots {
			animation: none;
		}
	}
</style>
