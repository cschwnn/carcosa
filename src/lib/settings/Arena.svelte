<script>
	import { onMount } from 'svelte';
	import ArenaActions from '../ArenaActions.svelte';
	import ChatRow from '../ChatRow.svelte';
	import Dropped from '../Dropped.svelte';
	import Glide from '../Glide.svelte';
	import Loading from '../Loading.svelte';
	import ProviderLogo from '../ProviderLogo.svelte';
	import { arena as arenas, isWorking, saysOf, watch } from './arena.svelte.js';
	import '../menu.css';

	// The arenas so far, each one row like in the list of chats, and below them the copies that chats of their own work in.
	// `states`, `hiding`, `dropped` and `onundo` are as in History, and `ondelete` takes a copy away.
	let { home, current, states, hiding, dropped, onundo, onopen, onview, onnew, onsplit, onforget, ondelete } = $props();

	const shown = $derived((arenas.all ?? []).filter(({ id, alone }) => !alone && !hiding.has(id)));
	const copies = $derived((arenas.all ?? []).filter(({ alone }) => alone));
	const rowOf = ({ id, at, text, entries }) => ({ id, at, title: text.replace(/\s+/g, ' ').slice(0, 200), arena: { chats: entries.flatMap(({ chat }) => chat ?? []), names: entries.map(({ name }) => name) } });
	const winner = ({ kept, entries }) => kept && entries.find(({ id }) => id === kept);

	let sure = $state(''); // the one they're asked about before it's deleted

	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);

	let going = $state(''); // the one that's being deleted

	async function drop(arena) {
		if (sure !== arena.id) return (sure = arena.id);
		sure = '';
		going = arena.id;
		await ondelete(arena);
		going = '';
	}

	onMount(watch);
</script>

{#snippet card(arena, entry)}
	{const { state } = $derived(entry)}
	<li class={['card', arena.kept === entry.id && 'own']}>
		<div class="flex items-center gap-2">
			<ProviderLogo id={entry.provider} size={13} />
			<span class="min-w-0 truncate font-medium">{entry.name}</span>
			<span class={['ml-auto shrink-0 text-tiny', state === 'waiting' || state === 'failed' ? 'text-danger' : 'text-soft']} role="status">{saysOf(arena, entry)}</span>
			{#if isWorking(entry)}<span class={['state', state === 'waiting' ? 'waiting' : 'running']}></span>{/if}
		</div>
		{#if entry.problem}<p class="mt-1 text-danger">{entry.problem}</p>
		{:else if entry.step}<p class="mt-1 truncate text-soft">{entry.step}</p>
		{:else if entry.reply}<p class="words mt-1 text-soft">{entry.reply}</p>{/if}
		<div class="mt-2"><ArenaActions {arena} {entry} {onopen} {onview} /></div>
	</li>
{/snippet}

<div class="flex min-h-0 flex-1 flex-col">
	{#if !arenas.all}
		<Loading what="arenas" problem={arenas.silent} />
	{:else}
		<div class="pick-scroll relative isolate min-h-0 flex-1 p-1">
			<Glide rows=".row" />
			{#if arenas.problem}<p class="px-2 pt-1 text-danger" role="alert">{arenas.problem}</p>{/if}
			{#if shown.length}
				<h2 class="px-2.5 pt-1.5 pb-1 text-tiny text-soft">Recent battles</h2>
				<ul aria-label="Recent battles">
					{#each shown as arena (arena.id)}
						{const entry = $derived(rowOf(arena))}
						<ChatRow {entry} {states} current={arena.id === current} onopen={() => onsplit(arena.id)} onforget={() => onforget(entry)}>
							{#if winner(arena)}<span class="text-ink">{winner(arena).name} kept</span> over {arena.entries.filter(({ id }) => id !== arena.kept).map(({ name }) => name).join(' and ')}
							{:else}{entry.arena.names.join(' and ')}{/if}
						</ChatRow>
					{/each}
				</ul>
			{:else if !copies.length}<p class="px-2.5 py-1.5 text-soft">Battles between two models will show up here.</p>{/if}
			{#if copies.length}<h2 class={['px-2.5 pb-1 text-tiny text-soft', shown.length ? 'pt-4' : 'pt-1.5']}>Copies that chats work in</h2>{/if}
			{#each copies as arena (arena.id)}
				<section aria-label={arena.text} class="px-1 pb-2">
					<h3 class="words px-1 font-medium">{arena.text}</h3>
					<p class="truncate px-1 pb-1.5 text-tiny text-soft">In a copy of {short(arena.folder)}</p>
					<ul class="grid gap-1.5">{#each arena.entries as entry (entry.id)}{@render card(arena, entry)}{/each}</ul>
					<div class="mt-1.5 flex items-center gap-2 px-1">
						<p class="min-w-0 flex-1 text-tiny text-soft" role="status">
							{#if sure === arena.id}{arena.entries.some(isWorking) ? 'What’s still working stops.' : ''} The copy will be gone for good.{arena.kept ? ' The changes stay in the project.' : ''}
							{:else if arena.kept}The changes are in the project, not committed yet.{/if}
						</p>
						{#if sure === arena.id}<button type="button" class="pick-choice" onclick={() => (sure = '')}>Cancel</button>{/if}
						<button type="button" class={['pick-choice', sure === arena.id && 'sure']} disabled={!!arenas.busy || !!going} onclick={() => drop(arena)}>{going === arena.id ? 'Deleting…' : 'Delete the copy'}</button>
					</div>
				</section>
			{/each}
		</div>
		{#if dropped?.arena}<Dropped entry={dropped} {onundo} />{/if}
		<div class="pick-foot"><button type="button" class="pick-row new" onclick={onnew}>New battle…</button></div>
	{/if}
</div>

<style>
	.card {
		min-width: 0;
		padding: 8px;
		border-radius: 10px;
		background: var(--color-card);
		box-shadow: inset 0 0 0 1px var(--color-line);
	}
	.card.own {
		box-shadow: inset 0 0 0 1.5px var(--color-bloom);
	}
	.words {
		display: -webkit-box;
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}
	.new {
		width: 100%;
	}
	.new:hover {
		background: var(--color-line);
	}
</style>
