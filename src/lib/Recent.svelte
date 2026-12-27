<script>
	import * as saved from './history.js';
	import { SAYS } from './history.js';
	import { lastUsed } from './when.js';
	import './menu.css';

	let { states, hiding, onopen } = $props();

	const MOST = 3;
	const ORDER = ['waiting', 'unread', 'running'];
	const rank = ({ id }) => (ORDER.indexOf(states[id]) + 1 || ORDER.length + 1);

	let chats = $state.raw(saved.known() ?? []);
	const shown = $derived(chats.filter(({ id }) => !hiding.has(id)).toSorted((a, b) => rank(a) - rank(b)).slice(0, MOST));

	$effect(() => {
		states;
		saved.list().then((found) => found && (chats = found));
	});
</script>

<ul aria-label="Recent chats">
	{#each shown as entry (entry.id)}
		<li>
			<button type="button" onclick={() => onopen(entry)}>
				{#if states[entry.id]}<span class={['state', states[entry.id]]}></span>{/if}
				<span class="min-w-0 flex-1 truncate">{entry.title}</span>
				<span class={['shrink-0 text-tiny', states[entry.id] === 'waiting' ? 'text-danger' : 'text-soft']}>{SAYS[states[entry.id]] ?? lastUsed(entry.at)}</span>
			</button>
		</li>
	{/each}
</ul>

<style>
	button {
		display: flex;
		width: 100%;
		height: 44px;
		align-items: center;
		gap: 10px;
		padding: 0 12px;
		border-radius: 14px;
		text-align: left;
	}
	button:active {
		background: var(--color-line);
	}
</style>
