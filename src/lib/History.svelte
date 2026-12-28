<script>
	import { onMount, tick } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import Loading from './Loading.svelte';
	import { hasMouse } from './browser.js';
	import Project from './Project.svelte';
	import ProjectHead from './ProjectHead.svelte';
	import Projects from './Projects.svelte';
	import * as saved from './history.js';
	import { look, projectBy, projects } from './projects.svelte.js';
	import { blocked, isPushed, needsHome, possible, want, wanted } from './notify.js';

	// The saved chats, with a field to search everything that was said in them. `states` says which ones
	// are running, waiting for the person or have a new reply: chat id → state. It scrolls inside the menu around it.
	let { current, states, onnew, onclose, onopen, onforget, hiding, dropped, onundo, home, usual, workplace, project = $bindable(null), moves, onstart, onmove, onmemory } = $props();

	const SAYS = { waiting: 'Asks you something', running: 'Replying', unread: 'New reply' };
	let chats = $state.raw(saved.known());
	const NEWS = ['waiting', 'running', 'unread'];
	const stateOf = ({ id, arena }) => (arena ? NEWS.find((state) => arena.chats.some((chat) => states[chat] === state)) : states[id]);
	const here = $derived(project && projectBy(project));
	const joins = $derived(here && moves(here));
	const there = $derived(chats?.filter(({ id }) => !hiding.has(id)));
	const shown = $derived(here ? there?.filter((chat) => chat.project === here.id) : there);
	const under = ({ excerpt, arena, project }) => excerpt || [arena?.names.join(' and '), !here && projectBy(project)?.name].filter(Boolean).join(' · ');
	const counts = $derived.by(() => {
		const all = {};
		for (const { project } of chats ?? []) if (project) all[project] = (all[project] ?? 0) + 1;
		return all;
	});
	let query = $state('');
	let bell = $state(false);
	let stuck = $state(false); // the browser doesn't let the chat notify
	let pushed = $state(false);
	let ringing = $state(false);
	let hint = $state(false);
	let field = $state();
	let list = $state();
	let scroller;
	let asked = 0;
	let searching = $state(false);
	let silent = $state(false);

	async function load() {
		const mine = ++asked;
		const slow = setTimeout(() => (searching = Boolean(query.trim())), 150);
		const found = await saved.list(query);
		clearTimeout(slow);
		if (mine !== asked) return;
		searching = false;
		silent = !found;
		chats = found ?? chats;
	}

	async function ring() {
		if (needsHome()) return (hint = !hint);
		ringing = true;
		const next = !bell;
		bell = next;
		bell = await want(next).catch(() => !next);
		[stuck, pushed, ringing] = [blocked(), isPushed(), false];
	}

	async function forget(entry, row) {
		onforget(entry);
		await tick();
		(list.children[Math.min(row, list.children.length - 1)]?.querySelector('button') ?? field).focus();
	}

	function when(at) {
		const date = new Date(at);
		return date.toDateString() === new Date().toDateString()
			? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
			: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	}

	// Up and down go through the chats, and from the field into them.
	function onkeydown(event) {
		const rows = [...scroller.querySelectorAll('[data-open]')];
		const at = rows.indexOf(event.target);
		if (event.key === 'Enter' && event.target === field) list.querySelector('[data-open]')?.click();
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (!step || !rows.length) return;
		event.preventDefault();
		if (at < 0) rows.at(step > 0 ? 0 : -1).focus();
		else (rows[at + step] ?? field).focus();
	}

	onMount(() => {
		look();
		bell = wanted();
		[stuck, pushed] = [blocked(), isPushed()];
		if (hasMouse()) field.focus({ preventScroll: true });
	});
	$effect(() => {
		states; // one of them started or finished, or they typed something
		projects.all;
		load();
	});
</script>

{#snippet shut()}
	<button type="button" class="row icon shrink-0 text-soft" aria-label="Close" title="Close" onclick={onclose}><Icon name="close" size={14} /></button>
{/snippet}

{#snippet tools()}
	<button type="button" class="row new w-full gap-2.5" disabled={here?.gone} onclick={() => (here ? onstart(here) : onnew())}><Icon name="write" size={15} /><span class="truncate">New chat</span></button>
	<label class="search">
		<span class="shrink-0 text-soft"><Icon name="search" size={14} /></span>
		<input
			bind:this={field}
			bind:value={query}
			type="text"
			aria-label="Search chats"
			placeholder={here ? 'Search these chats' : 'Search'}
			autocomplete="off"
			class="h-full min-w-0 flex-1 bg-transparent outline-none"
		/>
	</label>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="flex min-h-0 flex-1 flex-col" {onkeydown}>
	{#if here}
		{#key here.id}<ProjectHead project={here} {home} onback={() => (project = null)}>{@render shut()}</ProjectHead>{/key}
	{:else}
		<header class="flex shrink-0 items-center gap-1 px-2 pt-2 pb-1">
			<h2 class="min-w-0 flex-1 truncate px-2 font-medium">Chats</h2>
			{#if possible() || needsHome()}
				<button
					type="button"
					class={['row icon bell shrink-0', bell ? 'text-ink' : 'text-soft']}
					aria-pressed={bell}
					aria-label="Notify me about replies"
					title={stuck ? 'Notifications are blocked for this page in the browser’s settings' : bell ? (pushed ? 'Notifications are on' : 'Notifications are on while this page is open') : 'Notify me when a reply is ready or needs me'}
					disabled={stuck || ringing}
					onclick={ring}
				>
					<Icon name="bell" size={16} />
				</button>
			{/if}
			{@render shut()}
		</header>
		<div class="shrink-0 px-2 pb-2">{@render tools()}</div>
	{/if}
	<div bind:this={scroller} class="pick-scroll relative isolate min-h-0 flex-1 px-2 pb-2">
		<Glide rows=".row:not(.new)" />
		{#if here}
			{#key here.id}<Project project={here} onmemory={() => onmemory(here)} />{/key}
			<div class="part">
				<h3 class="title">Chats in this project <span class="font-normal text-soft">{counts[here.id] ?? ''}</span></h3>
				{@render tools()}
				{#if joins}<button type="button" class="row new w-full gap-2.5" title={joins.about} disabled={joins.off} onclick={() => onmove(here)}><Icon name="folder" size={15} /><span class="truncate">{joins.name}</span></button>{/if}
			</div>
		{:else}
			<Projects {query} {counts} {home} {usual} {workplace} current={there?.find(({ id }) => id === current)?.project} onpick={(id) => ((project = id), (query = ''))} />
			<div class="part"><h3 class="title">{query.trim() ? 'Chats' : 'All chats'}</h3></div>
		{/if}
		{#if !shown || searching}<Loading doing={searching ? 'Searching' : 'Loading'} what="chats" problem={silent ? 'The chat server didn’t answer.' : ''} class="min-h-[34px] px-2.5" />{/if}
		<ul bind:this={list} aria-label="Chats">
			{#each shown ?? [] as entry, i (entry.id)}
				<li class="flex items-center">
					{const state = $derived(stateOf(entry))}
					<button data-open type="button" aria-current={entry.id === current} class="row min-w-0 flex-1 gap-2.5" onclick={() => onopen(entry)}>
						{#if state}<span class={['state', state]} title={SAYS[state]}><span class="sr-only">{SAYS[state]}</span></span>{/if}
						{#if entry.arena}<span class="shrink-0 text-soft" title="Arena"><Icon name="versions" size={14} /></span>{/if}
						<span class="min-w-0 flex-1">
							<span class={['block truncate', entry.id === current && 'font-semibold']}>{entry.title}</span>
							{#if under(entry)}<span class="block truncate text-tiny text-soft">{under(entry)}</span>{/if}
						</span>
						<span class="shrink-0 text-tiny text-soft">{when(entry.at)}</span>
					</button>
					<button type="button" class="row shrink-0 text-soft" aria-label="Delete “{entry.title}”" title="Delete" onclick={() => forget(entry, i)}>
						<Icon name="close" size={12} />
					</button>
				</li>
			{:else}
				{#if shown && !searching}<li class="px-2.5 py-1.5 text-soft">{query.trim() ? 'Nothing found.' : here ? 'Chats that work in this project show up here.' : 'Saved chats will show up here.'}</li>{/if}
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
	.icon {
		width: 34px;
		justify-content: center;
		padding: 0;
	}
	.search {
		display: flex;
		height: 34px;
		align-items: center;
		gap: 10px;
		margin-top: 4px;
		padding: 0 10px;
		border-radius: var(--round);
		background: var(--color-line);
	}
	.search:focus-within {
		outline: 1px solid var(--color-soft);
		outline-offset: -1px;
	}
	.part {
		padding-top: 12px;
	}
	.title {
		padding: 4px 10px 6px;
		font-size: var(--text-small);
		font-weight: 600;
	}
	.new:enabled:hover,
	.icon:enabled:hover,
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
	@media (pointer: coarse) {
		.row,
		.search {
			min-height: 44px;
		}
		.icon {
			width: 44px;
		}
	}
</style>
