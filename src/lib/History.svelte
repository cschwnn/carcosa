<script>
	import { onMount, tick } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import { hasMouse } from './browser.js';
	import * as saved from './history.js';
	import { SAYS } from './history.js';
	import { lastUsed } from './when.js';
	import { blocked, isPushed, needsHome, possible, want, wanted } from './notify.js';

	// The saved chats, with a field to search everything that was said in them. `states` says which ones
	// are running, waiting for the person or have a new reply: chat id → state. It scrolls inside the menu around it.
	let { current, states, onopen, onforget, hiding, dropped, onundo, settings = [], onsettings } = $props();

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
	<div class="pick-scroll relative isolate min-h-0 flex-1 p-1">
		<Glide rows=".row" />
		<ul bind:this={list}>
			{#each shown ?? [] as entry, i (entry.id)}
				<li class="flex items-center">
					<button data-open type="button" aria-current={entry.id === current} class="row min-w-0 flex-1 gap-2.5" onclick={() => onopen(entry)}>
						{#if states[entry.id]}<span class={['state', states[entry.id]]} title={SAYS[states[entry.id]]}><span class="sr-only">{SAYS[states[entry.id]]}</span></span>{/if}
						<span class="min-w-0 flex-1">
							<span class={['block truncate', entry.id === current && 'font-semibold']}>{entry.title}</span>
							{#if entry.excerpt}<span class="block truncate text-tiny text-soft">{entry.excerpt}</span>{/if}
						</span>
						<span class="shrink-0 text-tiny text-soft">{lastUsed(entry.at)}</span>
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
	<div class="foot flex shrink-0 items-center gap-1 p-1">
		<span class="ml-2 shrink-0 text-soft"><Icon name="search" size={14} /></span>
		<input
			bind:this={field}
			bind:value={query}
			type="text"
			aria-label="Search chats"
			placeholder="Search"
			autocomplete="off"
			class="h-8 min-w-0 flex-1 bg-transparent px-1.5 outline-none pointer-coarse:h-11 pointer-coarse:text-main"
		/>
		{#if possible() || needsHome()}
			<button
				type="button"
				class={['row bell shrink-0', bell ? 'text-ink' : 'text-soft']}
				aria-pressed={bell}
				aria-label="Notify me about replies"
				title={stuck ? 'Notifications are blocked for this page in the browser’s settings' : bell ? (pushed ? 'Notifications are on' : 'Notifications are on while this page is open') : 'Notify me when a reply is ready or needs me'}
				disabled={stuck || ringing}
				onclick={ring}
			>
				<Icon name="bell" size={15} />
			</button>
		{/if}
	</div>
	{#if settings.length}
		<div class="foot shelf" role="group" aria-label="Settings">
			{#each settings as { id, name, short, icon, badge } (id)}
				<button type="button" data-menu-button aria-label={name} onclick={() => onsettings(id)}>
					<span class="relative"><Icon name={icon} size={22} />{#if badge}<span class={['state badge', badge]}></span>{/if}</span>
					<span aria-hidden="true">{short}</span>
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.row {
		display: flex;
		min-height: 34px;
		align-items: center;
		padding: 5px 10px;
		border-radius: var(--round);
		text-align: left;
		cursor: pointer;
	}
	.undo:hover,
	.bell:enabled:hover,
	.bell[aria-pressed='true'] {
		background: var(--color-line);
	}
	.row:disabled {
		cursor: default;
		opacity: 0.5;
	}
	.row:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	.foot {
		border-top: 1px solid var(--color-line);
	}
	.shelf {
		display: flex;
		flex: none;
		overflow-x: auto;
		padding-top: 6px;
		scrollbar-width: none;
	}
	.shelf button {
		display: grid;
		min-width: 72px;
		height: 54px;
		flex: 1;
		align-content: center;
		justify-items: center;
		gap: 3px;
		border-radius: var(--round);
		color: var(--color-soft);
		font-size: var(--text-tiny);
		line-height: var(--text-tiny--line-height);
	}
	.shelf button:active {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.badge {
		position: absolute;
		top: -2px;
		right: -4px;
	}
	@media (pointer: coarse) {
		.row {
			min-height: 44px;
		}
	}
</style>
