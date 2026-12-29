<script>
	import Glide from './Glide.svelte';
	import Loading from './Loading.svelte';
	import { sizeOf } from './browser.js';
	import { around, fit } from './panel.js';
	import './menu.css';

	// A list along the message box that goes with what's being typed. The focus stays in the message, which passes on its keys.
	// `row` draws one of `rows`, and `group` names the part of the list it's in, if there are any. `within` is as in ModelPicker.
	// `onpick` gets the row and the key it was picked with, if it was a key.
	let { rows, loading = '', label, within, row, group = () => null, onpick } = $props();

	const HEIGHT = sizeOf('button') * 7 + 8;
	let at = $state(0);
	let root = $state();
	let list = $state();
	let place = $state.raw({ up: false });

	$effect(() => {
		rows; // other ones: back to the first
		at = 0;
		if (list) list.scrollTop = 0;
	});
	$effect(() => {
		if (root) place = fit(HEIGHT, around(root, within));
	});

	/** Lets the message box pass on a key. Returns whether it was used. */
	export function key(name) {
		if (!rows.length) return false;
		if (name === 'ArrowDown' || name === 'ArrowUp') {
			at = (at + (name === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
			if (at) list.querySelectorAll('[role=option]')[at].scrollIntoView({ block: 'nearest' });
			else list.scrollTop = 0; // along with the name of its group
			return true;
		}
		if (name !== 'Enter' && name !== 'Tab') return false;
		onpick(rows[at], name);
		return true;
	}
</script>

<div bind:this={root}>
	{#if rows.length || loading}
		<div
			bind:this={list}
			role="listbox"
			aria-label={label}
			class={['pick-menu pick-scroll panel', place.up ? 'up' : 'down']}
			style:max-height="{Math.min(place.room ?? Infinity, HEIGHT)}px"
		>
			<Glide pointing={false} />
			{#each rows as entry, i (entry)}
				{#if group(entry) && (!i || group(rows[i - 1]) !== group(entry))}
					<div role="presentation" class="px-2 pt-1.5 pb-0.5 text-tiny text-soft">{group(entry)}</div>
				{/if}
				<!-- Pressing one mustn't take the focus from the message. -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
				<div
					role="option"
					aria-selected={i === at}
					class="pick-row entry"
					onpointermove={() => (at = i)}
					onpointerdown={(event) => event.preventDefault()}
					onclick={() => onpick(entry)}
				>
					{@render row(entry)}
				</div>
			{/each}
			{#if loading}<Loading what={loading} class="px-2 py-1.5" />{/if}
		</div>
	{/if}
</div>

<style>
	.entry {
		gap: 8px;
	}
</style>
