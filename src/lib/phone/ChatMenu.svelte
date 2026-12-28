<script>
	import Icon from '../Icon.svelte';
	import { reduced } from '../browser.js';

	let { folder, items, onclose } = $props();

	const grow = () => ({ duration: reduced() ? 0 : 200, easing: (t) => 1 - (1 - t) ** 3, css: (t) => `opacity: ${t}; transform: scale(${0.8 + 0.2 * t})` });
</script>

<div data-menu role="menu" tabindex="-1" aria-label="This chat" class="chat-menu" transition:grow>
	<p class="where"><Icon name="folder" size={16} /><span class="truncate">{folder}</span></p>
	{#each items as { name, icon, danger, run } (name)}
		<button type="button" role="menuitem" class={['item', danger && 'text-danger']} onclick={() => (onclose(), run())}><Icon name={icon} size={21} />{name}</button>
	{/each}
</div>

<style>
	.chat-menu {
		position: absolute;
		z-index: 12;
		top: calc(8px + env(safe-area-inset-top));
		right: calc(14px + env(safe-area-inset-right));
		min-width: 248px;
		max-width: calc(100% - 28px);
		padding: 8px;
		border-radius: 28px;
		background: color-mix(in srgb, var(--color-field) 86%, transparent);
		box-shadow:
			inset 0 0 0 1px var(--color-line),
			0 16px 40px light-dark(rgb(0 0 0 / 0.14), rgb(0 0 0 / 0.5));
		-webkit-backdrop-filter: blur(24px);
		backdrop-filter: blur(24px);
		outline: none;
		transform-origin: calc(100% - 28px) 24px;
	}
	.where {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 12px 6px;
		padding: 8px 2px 12px;
		border-bottom: 1px solid var(--color-line);
		color: var(--color-soft);
		font-size: var(--text-small);
	}
	.item {
		display: flex;
		width: 100%;
		min-height: 48px;
		align-items: center;
		gap: 14px;
		padding: 0 14px;
		border-radius: 20px;
		text-align: left;
	}
	.item:active {
		background: var(--color-line);
	}
	.item:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
</style>
