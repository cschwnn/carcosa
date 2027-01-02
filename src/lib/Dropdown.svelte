<script>
	import { tick } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import './menu.css';

	// A button in a menu that opens a second list to pick from, on top of everything.
	// `options` are { id, name, about }. The first one ends up closest to the button,
	// so a list that opens upwards is upside down. `within` is the element it has to fit in.
	let { label, options, within, onpick } = $props();

	let open = $state(false);
	let up = $state(false);
	let room = $state(0); // the most height the list can take
	let place = $state('');
	let byKeys = $state(false); // draw a focus ring only while they use the keyboard
	let root = $state();
	let button = $state();
	let layer = $state();
	let list = $state();

	const shown = $derived(up ? options.toReversed() : options);

	async function toggle() {
		if (open) return (open = false);
		const [at, box] = [button.getBoundingClientRect(), within.getBoundingClientRect()];
		// Clear of the buttons in the window's corners.
		const above = at.top - box.top - 54;
		const below = box.bottom - at.bottom - 52;
		open = true;
		room = Infinity;
		await tick();
		layer.showPopover();
		const { offsetHeight: height, offsetWidth: width } = list;
		up = below < height && above > below;
		room = up ? above : below;
		const left = Math.max(box.left + 8, at.right - width);
		place = `left:${left}px;${up ? `bottom:${innerHeight - at.top}px` : `top:${at.bottom}px`}`;
		await tick();
		list.scrollTop = up ? list.scrollHeight : 0;
		[...list.querySelectorAll('button')].at(up ? -1 : 0).focus();
	}

	function close() {
		open = false;
		button.focus();
	}

	function onkeydown(event) {
		const rows = [...list.querySelectorAll('button')];
		const at = rows.indexOf(event.target);
		const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
		if (event.key === 'Tab') return (open = false);
		if (event.key === 'Escape') close();
		else if (next !== undefined) {
			byKeys = true;
			rows.at(next % rows.length).focus();
		} else return;
		event.preventDefault();
	}
</script>

<svelte:window
	onresize={() => (open = false)}
	onscrollcapture={({ target }) => {
		if (target.contains(root)) open = false;
	}}
	onpointerdown={(event) => {
		if (!root.contains(event.target)) open = false;
	}}
/>

<div bind:this={root}>
	<button
		bind:this={button}
		type="button"
		role="menuitem"
		tabindex="-1"
		class="pick-row square"
		aria-label={label}
		title={label}
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={toggle}
	>
		<span class="shrink-0 rotate-90"><Icon name="more" size={13} /></span>
	</button>

	{#if open}
		<div bind:this={layer} popover="manual" class={['layer', up ? 'up' : 'down']} style={place}>
			<div
				bind:this={list}
				role="menu"
				tabindex="-1"
				aria-label={label}
				class={['pick-menu pick-scroll menu', byKeys && 'keys']}
				style:max-height="{room}px"
				{onkeydown}
				onpointermove={() => (byKeys = false)}
			>
				<Glide />
				{#each shown as option (option.id)}
					<button
						type="button"
						role="menuitem"
						tabindex="-1"
						title={option.about}
						class="pick-row w-full"
						onclick={() => {
							close();
							onpick(option.id);
						}}
					>
						<span class="flex-1 whitespace-nowrap">{option.name}</span>
					</button>
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	.layer {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 0;
		border: 0;
		overflow: visible;
		background: none;
		color: var(--color-ink);
	}
	.layer.up {
		padding-bottom: 6px;
	}
	.layer.down {
		padding-top: 6px;
	}
	.menu {
		position: relative;
		min-width: 160px;
	}
</style>
