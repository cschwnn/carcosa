<script>
	import { onMount } from 'svelte';
	import ArenaActions from '../ArenaActions.svelte';
	import Loading from '../Loading.svelte';
	import ProviderLogo from '../ProviderLogo.svelte';
	import { arena as arenas, isWorking, saysOf, watch } from './arena.svelte.js';
	import '../menu.css';

	// `onsplit` opens an arena, with its chats in columns, and `ondelete` takes one away with its chats.
	let { home, onopen, onview, onnew, onsplit, ondelete } = $props();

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
		<div class="pick-scroll min-h-0 flex-1 p-1">
			{#if arenas.problem}<p class="px-2 pt-1 text-danger" role="alert">{arenas.problem}</p>{/if}
			{#each arenas.all as arena (arena.id)}
				<section aria-label={arena.text} class="px-1 pb-2">
					<h2 class="words px-1 pt-1.5 font-medium">{arena.text}</h2>
					<div class="flex items-center gap-2 px-1 pb-1.5">
						<p class="min-w-0 flex-1 truncate text-tiny text-soft">{arena.alone ? 'In a copy of' : 'In'} {short(arena.folder)}</p>
						{#if !arena.alone}<button type="button" class="pick-choice" onclick={() => onsplit(arena.id)}>Open</button>{/if}
					</div>
					<ul class="grid gap-1.5">{#each arena.entries as entry (entry.id)}{@render card(arena, entry)}{/each}</ul>
					<div class="mt-1.5 flex items-center gap-2 px-1">
						<p class="min-w-0 flex-1 text-tiny text-soft" role="status">
							{#if sure === arena.id}{arena.entries.some(isWorking) ? 'What’s still working stops.' : ''} {arena.alone ? 'The copy' : arena.kept ? 'Its chats and copies' : 'All versions and their chats'} will be gone for good.{arena.kept ? ' The changes stay in the project.' : ''}
							{:else if arena.kept}The changes are in the project, not committed yet.{/if}
						</p>
						{#if sure === arena.id}<button type="button" class="pick-choice" onclick={() => (sure = '')}>Cancel</button>{/if}
						<button type="button" class={['pick-choice', sure === arena.id && 'sure']} disabled={!!arenas.busy || !!going} onclick={() => drop(arena)}>{going === arena.id ? 'Deleting…' : arena.alone ? 'Delete the copy' : 'Delete'}</button>
					</div>
				</section>
			{/each}
		</div>
		<div class="pick-foot"><button type="button" class="pick-row new" onclick={onnew}>New task…</button></div>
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
