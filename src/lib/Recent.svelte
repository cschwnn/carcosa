<script>
	import * as saved from './history.js';
	import Icon from './Icon.svelte';
	import { SAYS } from './history.js';
	import { lastUsed } from './when.js';
	import './menu.css';

	let { states, hiding, onopen, onall } = $props();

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

{#if shown.length}
	<div class="heading">
		<h2>Recent chats</h2>
		<button type="button" data-menu-button onclick={onall}>View all <Icon name="more" size={12} /></button>
	</div>
	<ul aria-label="Recent chats">
		{#each shown as entry (entry.id)}
			{const state = $derived(states[entry.id])}
			<li>
				<button type="button" onclick={() => onopen(entry)}>
					<span class={['symbol', state]}>
						<Icon name={state === 'waiting' ? 'hand' : 'chats'} size={18} />
						{#if state}<span class={['state', state]}></span>{/if}
					</span>
					<span class="min-w-0 flex-1">
						<span class="block truncate">{entry.title}</span>
						{#if state || entry.folder}
							<span class={['detail block truncate', state]}>{SAYS[state] ?? (entry.folder.split('/').pop() || '/')}</span>
						{/if}
					</span>
					<span class="shrink-0 text-tiny text-soft">{lastUsed(entry.at)}</span>
				</button>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.heading {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding-left: 8px;
	}
	h2 {
		font-size: var(--text-small);
		font-weight: 600;
		letter-spacing: -0.03em;
	}
	.heading button {
		gap: 4px;
		min-height: 44px;
		font-size: var(--text-tiny);
		color: var(--color-accent);
		padding-inline: 8px;
	}
	ul {
		border-radius: 18px;
		box-shadow: 0 0 0 1px var(--color-line);
		background: var(--color-field);
		margin-bottom: 16px;
	}
	li + li {
		position: relative;
	}
	li + li::before {
		content: '';
		position: absolute;
		inset: 0 14px auto 56px;
		height: 1px;
		background: var(--color-line);
	}
	button {
		display: flex;
		align-items: center;
		border-radius: 16px;
		text-align: left;
		cursor: pointer;
	}
	li button {
		width: 100%;
		min-height: 62px;
		gap: 12px;
		padding: 6px 14px 6px 12px;
	}
	.symbol {
		position: relative;
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: var(--color-card);
		color: var(--color-soft);
	}
	.state {
		position: absolute;
		top: 0;
		right: 0;
	}
	.detail {
		color: var(--color-soft);
		font-size: var(--text-tiny);
		line-height: var(--text-tiny--line-height);
	}
	.running, .unread {
		color: var(--color-accent);
	}
	.symbol.running, .symbol.unread {
		background: var(--color-bubble);
	}
	.waiting {
		color: var(--color-danger);
	}
	button:active {
		background: var(--color-line);
	}
	@container welcome (height < 430px) {
		li button { min-height: 52px; }
		ul { margin-bottom: 10px; }
	}
	@container welcome (height < 350px) {
		li:nth-child(n+3) { display: none; }
	}
</style>
