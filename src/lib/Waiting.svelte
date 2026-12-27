<script>
	import Icon from './Icon.svelte';
	import { inWords, shownOf } from './turn.js';

	let { queue, passing, running, locked, onsend, onback, onremove } = $props();

	const says = ({ id, due }) => (passing.has(id) ? 'Attaching…' : due ? 'Goes when this reply ends' : 'Not sent');
	const count = ({ text, files }) => {
		const shown = shownOf(files);
		return text && shown.length ? ` · ${shown.length === 1 ? shown[0].name : `${shown.length} files`}` : '';
	};
</script>

<ul class="waiting" aria-label="Messages that wait">
	{#each queue as item (item.id)}
		<li>
			<span class="mark"><Icon name="clock" size={14} /></span>
			<div class="min-w-0 flex-1">
				<p class="truncate">{inWords(item)}</p>
				<p class="truncate text-tiny text-soft" role="status">{says(item)}{count(item)}</p>
			</div>
			{#if !passing.has(item.id)}
				<button type="button" class="now" disabled={locked} title={running ? 'Stop this reply and send' : 'Send'} onclick={() => onsend(item)}>{running ? 'Send now' : 'Send'}</button>
				<button type="button" class="small" aria-label="Edit" title="Edit" onclick={() => onback(item)}><Icon name="write" size={14} /></button>
				<button type="button" class="small" aria-label="Remove" title="Remove" onclick={() => onremove(item)}><Icon name="close" size={13} /></button>
			{/if}
		</li>
	{/each}
</ul>

<style>
	.waiting {
		display: flex;
		overflow-y: auto;
		max-height: 156px;
		flex-direction: column;
		gap: 4px;
		margin-bottom: 8px;
		scrollbar-width: none;
	}
	li {
		display: flex;
		flex: none;
		align-items: center;
		gap: 4px;
		padding: 6px 6px 6px 8px;
		border-radius: 10px;
		background: var(--color-card);
		box-shadow: inset 0 0 0 1px var(--color-line);
		font-size: var(--text-small);
		line-height: 1.5;
		animation: arrive 180ms ease-out;
	}
	.mark {
		align-self: flex-start;
		display: grid;
		height: 18px;
		flex: none;
		margin-right: 4px;
		place-items: center;
		color: var(--color-soft);
	}
	button {
		position: relative;
		flex: none;
		height: 26px;
		border-radius: 13px;
		color: var(--color-soft);
		cursor: pointer;
	}
	button::before {
		content: '';
		position: absolute;
		inset: -4px 0;
	}
	button:enabled:hover {
		color: var(--color-ink);
	}
	button:disabled {
		cursor: default;
		opacity: 0.5;
	}
	button:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.now {
		padding: 0 8px;
	}
	.small {
		display: grid;
		width: 26px;
		place-items: center;
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		li {
			animation: none;
		}
	}
</style>
