<script>
	import * as saved from './history.js';

	let { states, hiding, onopen } = $props();

	const MOST = 6;
	let chats = $state.raw(saved.known());
	const shown = $derived((chats ?? []).filter(({ id }) => !hiding.has(id)).slice(0, MOST));

	$effect(() => {
		states;
		saved.list().then((found) => (chats = found ?? chats));
	});
</script>

<ul aria-label="Past chats">
	{#each shown as entry (entry.id)}
		{const state = $derived(states[entry.id])}
		<li>
			<button type="button" onclick={() => onopen(entry)}>
				<span class="title">{entry.title}</span>
				<span class={['when', state && state !== 'running' && 'calls']}>{saved.SAYS[state] ?? saved.dayOf(entry.at)}</span>
			</button>
		</li>
	{/each}
</ul>

<style>
	ul {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-flow: column wrap;
		margin: clamp(20px, 7cqh, 64px) -12px 12px;
		overflow: hidden;
	}
	li {
		width: 100%;
	}
	button {
		display: flex;
		width: 100%;
		min-height: 44px;
		align-items: center;
		gap: 20px;
		padding: 0 12px;
		border-radius: 12px;
		text-align: left;
		cursor: pointer;
	}
	.title {
		min-width: 0;
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.when {
		flex: none;
		color: var(--color-soft);
		font-size: var(--text-small);
	}
	.calls {
		color: var(--color-bloom);
		font-weight: 500;
	}
	button:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	@media (hover: hover) {
		button:hover {
			background: var(--color-bubble);
		}
	}
	@media (pointer: coarse) {
		button {
			min-height: 48px;
		}
	}
</style>
