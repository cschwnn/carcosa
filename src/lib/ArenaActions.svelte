<script>
	import Diff from './Diff.svelte';
	import { arena as arenas, isWorking, keep, lines, undo } from './settings/arena.svelte.js';
	import './menu.css';

	// What there is to do with one version in the arena: look at it, open its chat, see its changes, and keep it.
	// `beside` says that its chat shows right there, next to the others.
	let { arena, entry, beside = false, mirrored = false, onopen, onview } = $props();

	let shown = $state.raw(null); // the changed lines, { text, cut }, once they're asked for
	const { changes, state: stage } = $derived(entry);

	async function toggle() {
		if (shown) return (shown = null);
		const mine = (shown = { text: null });
		arenas.problem = '';
		const said = await lines(arena.id, entry.id).catch((cause) => void (arenas.problem = cause.message));
		if (shown === mine) shown = said ?? null;
	}
</script>

<div class={['actions', mirrored && 'mirrored']}>
	{#if entry.server}<button type="button" class="pick-choice go" onclick={() => onview(arena, entry)}>Look at it</button>{/if}
	{#if entry.chat}<button type="button" class="pick-choice" onclick={() => onopen(entry.chat)}>{beside ? 'On its own' : stage === 'waiting' ? 'Answer' : 'Chat'}</button>{/if}
	{#if changes && (arena.copies || changes.files.length)}
		<button type="button" class="pick-choice" disabled={!changes.files.length} aria-expanded={!!shown} onclick={toggle}>
			{#if changes.files.length}{changes.files.length === 1 ? '1 file' : `${changes.files.length} files`} <span class="text-bloom">+{changes.added}</span> <span class="text-danger">−{changes.removed}</span>{:else}No changes{/if}
		</button>
	{/if}
	{#if arena.copies && !arena.kept && changes?.files.length && !isWorking(entry)}
		<button type="button" class="pick-choice far" disabled={!!arenas.busy} onclick={() => keep(arena.id, entry.id)}>{arenas.busy === `keep ${entry.id}` ? 'Keeping…' : arena.alone ? 'Bring into the project' : 'Keep this one'}</button>
	{:else if arena.kept === entry.id}
		<button type="button" class="pick-choice far" disabled={!!arenas.busy} onclick={() => undo(arena.id)}>{arenas.busy === `undo ${arena.id}` ? 'Undoing…' : 'Undo'}</button>
	{/if}
</div>
{#if shown}<Diff text={shown.text} cut={shown.cut} />{/if}

<style>
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.far {
		margin-left: auto;
	}
	@container (width >= 760px) {
		.mirrored {
			flex-direction: row-reverse;
		}
		.mirrored .far {
			margin-right: auto;
			margin-left: 0;
		}
	}
</style>
