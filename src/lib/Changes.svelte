<script>
	import Diff from './Diff.svelte';
	import { askPast } from './past.js';
	import './menu.css';

	let { run, point, folder, later = null, instead = [], jumped = false, disabled, onmoved } = $props();

	let shown = $state.raw(null);
	let busy = $state('');
	let problem = $state('');
	let blocked = $state(false);

	const files = $derived(point.files === 1 ? '1 file' : `${point.files} files`);

	async function lines() {
		if (shown) return (shown = null);
		shown = { text: null };
		const said = await askPast(folder, 'diff', [run]).catch((cause) => void (problem = cause.message));
		if (shown) shown = said ?? null;
	}

	async function move(does, runs = [run], others) {
		if (busy) return;
		busy = does;
		problem = '';
		blocked = false;
		try {
			await askPast(folder, does, runs, others);
		} catch (cause) {
			problem = cause.message;
			blocked = cause.blocked && does === 'undo';
		}
		await onmoved();
		busy = '';
	}
</script>

<div data-reply class="mt-2 text-small">
	<div class="row">
		<button type="button" class="link" aria-expanded={Boolean(shown)} title="See the changed lines" onclick={lines}>
			<span class={{ gone: point.out }}>{files} <span class="text-bloom">+{point.added}</span> <span class="text-danger">−{point.removed}</span></span>
		</button>
		{#if jumped}
			<button type="button" class="link" disabled={disabled || !!busy} onclick={() => move('unrestore', [])}>{busy ? 'Undoing…' : 'Undo that'}</button>
		{:else if point.out}
			<span class="text-soft">Not in the project</span>
			<button type="button" class="link" disabled={disabled || !!busy} onclick={() => move('redo', [run], instead)}>{busy ? 'Putting it back…' : instead.length ? 'Use this version' : 'Put back'}</button>
		{:else}
			<button type="button" class="link" title="Take these changes out of the project" disabled={disabled || !!busy} onclick={() => move('undo')}>{busy === 'undo' ? 'Undoing…' : 'Undo'}</button>
			{#if later}<button type="button" class="link" title="Take out what this and all later replies changed" disabled={disabled || !!busy} onclick={() => move('undo', later)}>Undo from here on</button>{/if}
		{/if}
	</div>
	{#if jumped}<p class="mt-1 text-soft" role="status">The whole project is as it was before this reply, without your own changes since then.</p>{/if}
	{#if problem}
		<p class="mt-1 text-danger" role="alert">{problem}</p>
		{#if blocked}<button type="button" class="pick-choice mt-1.5" disabled={disabled || !!busy} title="You can undo this" onclick={() => move('restore')}>Put the whole project back to before this reply</button>{/if}
	{/if}
	{#if shown}
		{#if point.mixed}<p class="mt-1 text-soft">Another reply was changing files here at the same time, so some of this can be from that one.</p>{/if}
		<Diff {...shown} />
	{/if}
</div>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px 14px;
	}
	.link {
		position: relative;
		border-radius: 4px;
		color: var(--color-soft);
		cursor: pointer;
	}
	.link::before {
		content: '';
		position: absolute;
		inset: -5px;
	}
	.link:enabled:hover,
	.link[aria-expanded='true'] {
		color: var(--color-ink);
	}
	.link:disabled {
		cursor: default;
		opacity: 0.5;
	}
	.link:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: 2px;
	}
	.gone {
		opacity: 0.6;
		text-decoration: line-through;
	}
	@media (pointer: coarse) {
		.row {
			gap: 14px 20px;
		}
		.link::before {
			inset: -12px -8px;
		}
	}
</style>
