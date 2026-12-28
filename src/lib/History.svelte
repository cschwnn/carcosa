<script>
	import { onMount, tick } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import { hasMouse } from './browser.js';
	import Flower from './Flower.svelte';
	import * as saved from './history.js';
	import { PAGES } from './settings/categories.js';
	import { blocked, isPushed, needsHome, possible, want, wanted } from './notify.js';

	// The saved chats, with a field to search everything that was said in them, and the way to the pages. `states` says which ones
	// are running, waiting for the person or have a new reply: chat id → state. It scrolls inside the menu around it.
	let { current, place, badges, states, onopen, onnew, onpage, onclose, onforget, hiding, dropped, onundo } = $props();

	let chats = $state.raw(saved.known());
	const shown = $derived(chats?.filter(({ id }) => !hiding.has(id)));
	let query = $state('');
	let bell = $state(false);
	let stuck = $state(false); // the browser doesn't let the chat notify
	let pushed = $state(false);
	let ringing = $state(false);
	let hint = $state(false);
	let field = $state();
	let list = $state();
	let asked = 0;

	async function load() {
		const mine = ++asked;
		const found = await saved.list(query);
		if (mine === asked) chats = found ?? chats ?? [];
	}

	async function ring() {
		if (needsHome()) return (hint = !hint);
		ringing = true;
		bell = await want(!bell);
		[stuck, pushed, ringing] = [blocked(), isPushed(), false];
	}

	async function forget(entry, row) {
		onforget(entry);
		await tick();
		(list.children[Math.min(row, list.children.length - 1)]?.querySelector('button') ?? field).focus();
	}

	// Up and down go through the chats, and from the field into them.
	function onkeydown(event) {
		const rows = [...list.querySelectorAll('[data-open]')];
		const at = rows.indexOf(event.target);
		if (event.key === 'Enter' && event.target === field) rows[0]?.click();
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (!step || !rows.length) return;
		event.preventDefault();
		if (at < 0) rows.at(step > 0 ? 0 : -1).focus();
		else (rows[at + step] ?? field).focus();
	}

	onMount(() => {
		bell = wanted();
		[stuck, pushed] = [blocked(), isPushed()];
		if (hasMouse()) field.focus({ preventScroll: true });
	});
	$effect(() => {
		states; // one of them started or finished, or they typed something
		load();
	});
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="flex min-h-0 flex-1 flex-col" {onkeydown}>
	<div class="head">
		<button type="button" class="home" onclick={onnew}><span class="block size-6 text-bloom"><Flower /></span>carcosa</button>
		<span class="flex-1"></span>
		{#if possible() || needsHome()}
			<button
				type="button"
				class={['tool', bell && 'on']}
				aria-pressed={bell}
				aria-label="Notify me about replies"
				title={stuck ? 'Notifications are blocked for this page in the browser’s settings' : bell ? (pushed ? 'Notifications are on' : 'Notifications are on while this page is open') : 'Notify me when a reply is ready or needs me'}
				disabled={stuck || ringing}
				onclick={ring}
			>
				<Icon name="bell" size={19} />
			</button>
		{/if}
		<button type="button" class="tool" aria-label="New chat" title="New chat" onclick={onnew}><Icon name="write" size={19} /></button>
		<button type="button" class="tool" aria-label="Close" title="Close" onclick={onclose}><Icon name="close" size={19} /></button>
	</div>
	<input bind:this={field} bind:value={query} type="text" aria-label="Search chats" placeholder="Search" autocomplete="off" class="find" />
	<div class="pick-scroll relative isolate min-h-0 flex-1 px-2">
		<Glide rows=".row" />
		<ul bind:this={list}>
			{#each shown ?? [] as entry, i (entry.id)}
				<li class="flex items-center">
					<button data-open type="button" aria-current={entry.id === current} class="row min-w-0 flex-1 gap-2.5" onclick={() => onopen(entry)}>
						<span class="min-w-0 flex-1">
							<span class={['block truncate', entry.id === current && 'font-semibold']}>{entry.title}</span>
							{#if entry.excerpt}<span class="block truncate text-tiny text-soft">{entry.excerpt}</span>{/if}
						</span>
						<span class={['shrink-0 text-small', states[entry.id] && states[entry.id] !== 'running' ? 'font-medium text-bloom' : 'text-soft']}>{saved.SAYS[states[entry.id]] ?? saved.dayOf(entry.at)}</span>
					</button>
					<button type="button" class="row shrink-0 text-soft" aria-label="Delete “{entry.title}”" title="Delete" onclick={() => forget(entry, i)}>
						<Icon name="close" size={12} />
					</button>
				</li>
			{:else}
				{#if shown}<li class="px-2.5 py-1.5 text-soft">{query.trim() ? 'Nothing found.' : 'Saved chats will show up here.'}</li>{/if}
			{/each}
		</ul>
	</div>
	{#if dropped}
		<div class="foot flex shrink-0 items-center gap-1 p-1" role="status">
			<span class="ml-2.5 min-w-0 flex-1 truncate text-soft">Deleted “{dropped.title}”</span>
			<button type="button" class="row undo shrink-0" onclick={onundo}>Undo</button>
		</div>
	{/if}
	{#if hint}
		<p class="foot shrink-0 px-3.5 py-2.5 text-small text-soft" role="status">For notifications, add this page to your Home Screen: Share, then Add to Home Screen. Open it from there and tap the bell.</p>
	{/if}
	<nav class="foot" aria-label="Pages">
		{#each PAGES as { id, name } (id)}
			<button type="button" class="row" aria-current={id === place} onclick={() => onpage(id)}>{name}{#if badges[id]}<span class={['state ml-2', badges[id]]}></span>{/if}</button>
		{/each}
	</nav>
</div>

<style>
	.row {
		display: flex;
		min-height: 40px;
		align-items: center;
		padding: 5px 12px;
		border-radius: 12px;
		text-align: left;
		cursor: pointer;
	}
	.undo:hover,
	nav .row:hover {
		background: var(--color-bubble);
	}
	.row[aria-current='true'] {
		font-weight: 600;
	}
	.head {
		display: flex;
		height: var(--bar);
		flex: none;
		align-items: center;
		padding: 0 8px;
	}
	.home {
		display: flex;
		height: 44px;
		align-items: center;
		gap: 11px;
		padding: 0 10px;
		border-radius: 12px;
		font-weight: 500;
		cursor: pointer;
	}
	.tool {
		display: grid;
		width: 40px;
		height: 44px;
		flex: none;
		place-items: center;
		border-radius: 12px;
		color: var(--color-soft);
		cursor: pointer;
	}
	.tool:enabled:hover {
		background: var(--color-bubble);
		color: var(--color-ink);
	}
	.tool:disabled {
		opacity: 0.5;
	}
	.on {
		color: var(--color-bloom);
	}
	.find {
		height: 44px;
		flex: none;
		margin: 0 8px 8px;
		padding: 0 12px;
		border-radius: 12px;
		background: var(--color-bubble);
		outline: none;
	}
	.find:focus-visible {
		outline: 1.5px solid var(--color-soft);
		outline-offset: -1.5px;
	}
	nav {
		display: grid;
		flex: none;
		grid-template-columns: 1fr 1fr;
		padding: 8px;
	}
	.row:disabled {
		cursor: default;
		opacity: 0.5;
	}
	.row:focus-visible,
	.home:focus-visible,
	.tool:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	.foot {
		border-top: 1px solid var(--color-line);
	}
	@media (pointer: coarse) {
		.row {
			min-height: 44px;
		}
	}
</style>
