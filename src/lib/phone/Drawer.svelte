<script>
	import { tick } from 'svelte';
	import Icon from '../Icon.svelte';
	import * as saved from '../history.js';
	import { swipe } from './phone.svelte.js';

	let { open, current, states, hiding, dropped, badge, onopen, onforget, onundo, onnew, onsettings, onclose } = $props();

	const SAYS = { waiting: 'Asks you something', running: 'Replying', unread: 'New reply' };
	const HOLD = 450;

	let chats = $state.raw(saved.known());
	let searching = $state(false);
	let query = $state('');
	let held = $state(null);
	let field = $state();
	let asked = 0;
	let timer;
	let swallow = false;
	const shown = $derived(chats?.filter(({ id }) => !hiding.has(id)));

	async function load() {
		const mine = ++asked;
		const found = await saved.list(query);
		if (mine === asked) chats = found ?? chats ?? [];
	}

	async function search() {
		searching = !searching;
		query = '';
		await tick();
		field?.focus({ preventScroll: true });
	}

	function hold(event, { id }) {
		swallow = false;
		if (event.button) return;
		clearTimeout(timer);
		timer = setTimeout(() => ([held, swallow] = [id, true]), HOLD);
	}
	const release = () => clearTimeout(timer);

	function pick(entry) {
		if (swallow) return (swallow = false);
		held = null;
		onopen(entry);
	}

	$effect(() => {
		states;
		if (open) load();
		else {
			release();
			[searching, query, held] = [false, '', null];
		}
	});
</script>

<div data-menu class="drawer" role="dialog" aria-label="Chats" inert={!open} {@attach swipe({ left: () => onclose() })}>
	<h1>carcosa</h1>
	<div class="head">
		{#if searching}
			<input bind:this={field} bind:value={query} type="text" aria-label="Search chats" placeholder="Search" autocomplete="off" enterkeyhint="search" />
		{:else}<h2>Recents</h2>{/if}
		<button type="button" class="icon" aria-label={searching ? 'Close the search' : 'Search chats'} onclick={search}><Icon name={searching ? 'close' : 'search'} size={20} /></button>
	</div>

	<ul onscroll={release}>
		{#each shown ?? [] as entry (entry.id)}
			<li class={[entry.id === current && 'current']}>
				<button
					type="button"
					class="chat"
					aria-current={entry.id === current}
					onpointerdown={(event) => hold(event, entry)}
					onpointerup={release}
					onpointercancel={release}
					onpointerleave={release}
					oncontextmenu={(event) => {
						event.preventDefault();
						release();
						held = entry.id;
					}}
					onclick={() => pick(entry)}
				>
					<span class="min-w-0 flex-1">
						<span class="block truncate">{entry.title}</span>
						{#if entry.excerpt}<span class="block truncate text-small text-soft">{entry.excerpt}</span>{/if}
					</span>
					{#if states[entry.id]}<span class={['state', states[entry.id]]}><span class="sr-only">{SAYS[states[entry.id]]}</span></span>{/if}
				</button>
				{#if held === entry.id}
					<button type="button" class="delete" onclick={() => ((held = null), onforget(entry))}>Delete</button>
					<button type="button" class="icon" aria-label="Keep it" onclick={() => (held = null)}><Icon name="close" size={16} /></button>
				{/if}
			</li>
		{:else}
			{#if shown}<li class="px-3 py-2 text-soft">{query.trim() ? 'Nothing found.' : 'Saved chats will show up here.'}</li>{/if}
		{/each}
	</ul>

	{#if dropped}
		<div class="undo" role="status">
			<span class="min-w-0 flex-1 truncate">Deleted “{dropped.title}”</span>
			<button type="button" onclick={onundo}>Undo</button>
		</div>
	{/if}
	<div class="foot">
		<button type="button" class="round-glass" aria-label="Settings" onclick={onsettings}>
			<Icon name="gear" size={22} />
			{#if badge}<span class={['state dot', badge]}></span>{/if}
		</button>
		<button type="button" class="new" aria-label="New chat" onclick={onnew}><Icon name="write" size={22} /></button>
	</div>
</div>

<style>
	.drawer {
		position: absolute;
		inset: 0 auto 0 0;
		display: flex;
		width: var(--drawer);
		flex-direction: column;
		padding: calc(14px + env(safe-area-inset-top)) 12px calc(14px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left));
		background: var(--color-card);
		color: var(--color-ink);
		font-size: var(--text-main);
		-webkit-user-select: none;
		user-select: none;
		-webkit-touch-callout: none;
	}
	h1 {
		padding: 4px 12px 14px;
		font-size: var(--text-title);
		font-weight: 600;
		letter-spacing: -0.035em;
		line-height: 1.3;
	}
	.head {
		display: flex;
		height: 48px;
		flex: none;
		align-items: center;
		gap: 4px;
		padding-left: 12px;
	}
	h2 {
		flex: 1;
		color: var(--color-soft);
		font-size: var(--text-small);
		font-weight: 600;
	}
	input {
		min-width: 0;
		height: 40px;
		flex: 1;
		margin-left: -12px;
		padding: 0 14px;
		border-radius: 20px;
		background: var(--color-line);
		outline: none;
	}
	.icon {
		display: grid;
		width: 44px;
		height: 44px;
		flex: none;
		place-items: center;
		border-radius: 50%;
		color: var(--color-soft);
	}
	ul {
		min-height: 0;
		flex: 1;
		overflow: hidden auto;
		scrollbar-width: none;
		overscroll-behavior: contain;
	}
	li {
		display: flex;
		align-items: center;
		border-radius: 14px;
	}
	li.current {
		background: var(--color-line);
	}
	.chat {
		display: flex;
		min-width: 0;
		min-height: 48px;
		flex: 1;
		align-items: center;
		gap: 10px;
		padding: 6px 12px;
		border-radius: 14px;
		text-align: left;
	}
	.chat:active {
		background: var(--color-line);
	}
	.delete {
		flex: none;
		height: 36px;
		padding: 0 14px;
		border-radius: 18px;
		background: var(--color-danger);
		color: var(--color-card);
		font-size: var(--text-small);
	}
	.undo {
		display: flex;
		flex: none;
		align-items: center;
		gap: 8px;
		margin-top: 8px;
		padding: 4px 4px 4px 14px;
		border-radius: 22px;
		background: var(--color-line);
		font-size: var(--text-small);
	}
	.undo button {
		height: 36px;
		padding: 0 14px;
		font-weight: 600;
	}
	.foot {
		display: flex;
		flex: none;
		justify-content: space-between;
		padding: 12px 8px 0;
	}
	.new {
		display: grid;
		width: 48px;
		height: 48px;
		place-items: center;
		border-radius: 50%;
		background: var(--color-ink);
		color: var(--color-field);
	}
	button:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
</style>
