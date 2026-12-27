<script>
	import { tick } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import { MODES } from './settings/modes.js';
	import './menu.css';

	// What the model may do in this chat, see settings/modes.js. It sits below the message box and opens as a small menu,
	// up or down, wherever there's room in the element `within`. Full access is only picked after a warning.
	// `asking` says that a question is open right now, which full access would answer too.
	let { mode, within, asking = false, talks = false, waits = false, onpick, ondone } = $props();

	const EARLY = 400; // ms in which a click was meant for what was here before

	const id = $props.id();
	let open = $state(false);
	let up = $state(false);
	let keys = $state(false); // they're using the keyboard
	let warning = $state(false); // the menu shows what full access means instead
	let warned = 0; // since when
	let root, trigger;
	let menu = $state();

	const current = $derived(MODES.find((entry) => entry.id === mode));
	const rows = $derived(up ? MODES.toReversed() : MODES); // the least is always the closest

	async function toggle(event) {
		if (open) return (open = false);
		keys = event.detail === 0;
		warning = false;
		open = true;
		await fit();
		menu.querySelector('[aria-checked=true]').focus({ preventScroll: true });
	}

	async function fit() {
		await tick();
		const [all, button, box] = [within, trigger, menu].map((el) => el.getBoundingClientRect());
		const free = all.bottom - (box.left - all.left < 48 ? 48 : 16); // clear of the buttons in the corners
		up = free - button.bottom < menu.offsetHeight + 6;
		await tick();
	}

	/** Says what full access means, and picks it only if they still want it. */
	export async function warn() {
		if (talks) return;
		warning = open = true;
		warned = Date.now();
		await fit();
		menu?.querySelector('button').focus({ preventScroll: true }); // Cancel
	}

	function pick(entry) {
		if (entry.id === 'full' && mode !== 'full' && !warning) return warn();
		if (warning && Date.now() - warned < EARLY) return; // the second half of a double click
		open = false;
		onpick(entry.id);
		ondone();
	}

	function onkeydown(event) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			open = false;
			return ondone();
		}
		const step = { ArrowDown: 1, ArrowUp: -1, ...(warning && { ArrowRight: 1, ArrowLeft: -1 }) }[event.key];
		if (!step) return;
		event.preventDefault();
		keys = true;
		const all = [...menu.querySelectorAll('button')];
		all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
	}
</script>

<svelte:window
	onresize={() => (open = false)}
	onpointerdown={(event) => {
		if (!root?.contains(event.target)) open = false;
	}}
/>

<div bind:this={root} class="place">
	<button
		bind:this={trigger}
		type="button"
		class={['pick-trigger', mode === 'full' && !talks && 'full']}
		disabled={talks}
		aria-label={talks ? 'Only talks' : `What it may do: ${current.name}${waits ? ', from your next message' : ''}`}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-controls={open ? id : undefined}
		title={talks ? 'This model only sees the chat, and what you attach or point at with an @' : current.about}
		onclick={toggle}
	>
		<Icon name={talks ? 'eye' : current.icon} size={15} />
		{talks ? 'Only talks' : current.name}
		{#if waits && !talks}<span class="waits">from your next message</span>{/if}
		<span class={['arrow rotate-90', up && open && '-rotate-90']}><Icon name="more" size={11} /></span>
	</button>
	{#if open}
		<!-- svelte-ignore a11y_interactive_supports_focus -->
		<div
			bind:this={menu}
			{id}
			role={warning ? 'alertdialog' : 'menu'}
			aria-label={warning ? 'Turn on full access?' : 'What it may do'}
			aria-describedby={warning ? `${id}-about` : undefined}
			class={['pick-menu modes', up ? 'up' : 'down', keys && 'keys']}
			{onkeydown}
			onfocusout={({ relatedTarget }) => {
				if (relatedTarget && !root.contains(relatedTarget)) open = false;
			}}
		>
			{#if warning}
				<div class="warning">
					<p class="flex items-center gap-2 font-medium text-danger"><Icon name="unlock" size={15} />Turn on full access?</p>
					<div id="{id}-about">
						<p>In this chat it will change and delete files, run any command and use your MCP servers, anywhere on this computer, without asking.</p>
						<p class="text-soft">A page or a file it reads could talk it into something harmful, and not everything can be undone.</p>
						{#if asking}<p class="text-danger">What it’s asking for right now will be allowed too.</p>{/if}
					</div>
					<div class="flex flex-wrap justify-end gap-1.5">
						<button type="button" class="choice" onclick={() => ((open = false), ondone())}>Cancel</button>
						<button type="button" class="choice sure" onclick={() => pick(MODES.find((entry) => entry.id === 'full'))}>Turn on</button>
					</div>
				</div>
			{:else}
				<Glide />
				{#each rows as entry (entry.id)}
					<button
						type="button"
						role="menuitemradio"
						aria-checked={entry.id === mode}
						class={['pick-row mode', entry.id]}
						onclick={() => pick(entry)}
					>
						<Icon name={entry.icon} size={15} />
						<span class="min-w-0 flex-1">
							<span class="name block">{entry.name}</span>
							<span class="block text-soft">{entry.about}</span>
						</span>
						<span class="w-3.5 shrink-0">{#if entry.id === mode}<Icon name="check" size={14} />{/if}</span>
					</button>
				{/each}
			{/if}
		</div>
	{/if}
</div>

<style>
	.place {
		position: relative;
		display: flex;
		justify-content: center;
	}
	/* It's easy to forget that nothing asks any more. */
	.full,
	.full:enabled:hover,
	.full[aria-expanded='true'],
	.mode.full .name {
		color: var(--color-danger);
	}
	.waits {
		color: var(--color-soft);
		animation: appear 0.15s 0.3s backwards;
	}
	@media (width < 560px) {
		.pick-trigger {
			translate: var(--aside, 0);
			transition: translate 300ms;
		}
		.waits {
			position: absolute;
			top: calc(100% - 7px);
			left: 50%;
			translate: -50%;
			font-size: 10px;
			line-height: 12px;
			white-space: nowrap;
		}
	}
	@keyframes appear {
		from {
			opacity: 0;
		}
	}
	.modes {
		width: min(400px, 100%);
	}
	.modes.up {
		bottom: calc(100% + 6px);
	}
	.modes.down {
		top: calc(100% + 6px);
	}
	.warning {
		display: grid;
		gap: 8px;
		padding: 8px;
		line-height: 1.5;
	}
	.warning p + p {
		margin-top: 6px;
	}
	.choice {
		height: 28px;
		padding: 0 12px;
		border-radius: 14px;
		background: var(--color-line);
		cursor: pointer;
	}
	.choice:hover {
		opacity: 0.85;
	}
	.choice.sure {
		background: var(--color-danger);
		color: var(--color-field);
	}
	.choice:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: 2px;
	}
	@media (pointer: coarse) {
		.choice {
			height: 44px;
			border-radius: 22px;
		}
	}
	.mode {
		width: 100%;
		height: auto;
		align-items: flex-start;
		gap: 10px;
		padding-block: 7px;
		line-height: 1.5;
	}
	.mode :global(svg) {
		margin-top: 1px;
	}
	.mode.full :global(svg:first-child) {
		color: var(--color-danger);
	}
</style>
