<script>
	import { tick } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import './menu.css';

	// A row of a menu that opens a second list to pick from.
	// `options` are { id, name, about }. The first one ends up closest to the button,
	// so a list that opens upwards is upside down. `within` is the element it has to fit in.
	let { label, text, options, value, within, onpick } = $props();

	let open = $state(false);
	let up = $state(true);
	let room = $state(0); // the most height the list can take
	let nudge = $state(0); // how far left it moves to stay in the window
	let byKeys = $state(false); // draw a focus ring only while they use the keyboard
	let root = $state();
	let button = $state();
	let list = $state();

	const shown = $derived(up ? options.toReversed() : options);

	async function toggle() {
		if (open) return (open = false);
		const [at, box] = [button.getBoundingClientRect(), within.getBoundingClientRect()];
		// Clear of the buttons in the window's corners.
		const above = at.top - box.top - 54;
		const below = box.bottom - at.bottom - 52;
		open = true;
		nudge = 0;
		room = Infinity;
		await tick();
		const { offsetHeight: height, offsetWidth: width } = list;
		up = above >= height || above >= below;
		room = up ? above : below;
		nudge = Math.max(0, at.left + width - (box.right - 8));
		await tick();
		list.scrollTop = up ? list.scrollHeight : 0;
		(list.querySelector('[aria-checked=true]') ?? [...list.querySelectorAll('button')].at(up ? -1 : 0)).focus();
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
	onpointerdown={(event) => {
		if (!root.contains(event.target)) open = false;
	}}
/>

<div bind:this={root} class="relative min-w-0">
	<button
		bind:this={button}
		type="button"
		role="menuitem"
		tabindex="-1"
		class="pick-row w-full"
		aria-label={label}
		title={label}
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={toggle}
	>
		<span class="min-w-0 flex-1 truncate">{text}</span>
		<span class="shrink-0 rotate-90"><Icon name="more" size={13} /></span>
	</button>

	{#if open}
		<div
			bind:this={list}
			role="menu"
			tabindex="-1"
			aria-label={label}
			class={['pick-menu menu', up ? 'up' : 'down', byKeys && 'keys']}
			style:max-height="{room}px"
			style:left="{-nudge}px"
			{onkeydown}
			onpointermove={() => (byKeys = false)}
		>
			<Glide />
			{#each shown as option (option.id)}
				<button
					type="button"
					role="menuitemradio"
					tabindex="-1"
					aria-checked={option.id === value}
					title={option.about}
					class="pick-row w-full"
					onclick={() => {
						close();
						onpick(option.id);
					}}
				>
					<span class="flex-1 whitespace-nowrap">{option.name}</span>
					<span class={option.id !== value && 'invisible'}><Icon name="check" size={13} /></span>
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.menu {
		overflow-y: auto;
		scrollbar-width: none;
	}
	.menu.up {
		bottom: calc(100% + 6px);
	}
	.menu.down {
		top: calc(100% + 6px);
	}
</style>
