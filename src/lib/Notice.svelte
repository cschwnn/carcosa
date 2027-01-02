<script>
	import Icon from './Icon.svelte';

	let { text, failed = false, done = false, action = null, other = null, onclose = null } = $props();
</script>

<div role={done ? 'status' : 'alert'} class={['notice', failed && 'failed']}>
	<span class="mark"><Icon name={done ? 'check' : 'alert'} size={14} /></span>
	<p>{text}</p>
	{#if action || [other].flat().some(Boolean)}
		<div class="acts">
			{#each [other, action].flat().filter(Boolean) as { name, run, off } (name)}
				<button type="button" class="pick-choice act" disabled={off} onclick={run}>{name}</button>
			{/each}
		</div>
	{/if}
	{#if onclose}
		<button type="button" class="pick-icon shut" aria-label="Dismiss" title="Dismiss" onclick={onclose}><Icon name="close" size={14} /></button>
	{/if}
</div>

<style>
	.notice {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 6px 8px;
		border-radius: 10px;
		background: var(--color-card);
		box-shadow: inset 0 0 0 1px var(--color-line);
		font-size: var(--text-small);
		line-height: 1.5;
		animation: arrive 180ms ease-out;
	}
	.failed {
		padding: 8px 8px 8px 12px;
		border-radius: 12px;
		background: var(--color-field);
		font-size: var(--text-main);
		line-height: 1.5;
	}
	.mark {
		display: grid;
		flex: none;
		height: 18px;
		place-items: center;
		color: var(--color-soft);
	}
	.failed .mark {
		height: var(--button);
		color: var(--color-danger);
	}
	p {
		min-width: 0;
		flex: 1;
		overflow-wrap: anywhere;
	}
	.failed p {
		padding: calc((var(--button) - 1.5em) / 2) 0;
	}
	.shut {
		isolation: isolate;
		margin: calc((1.5em - var(--button)) / 2) -8px calc((1.5em - var(--button)) / 2) 0;
	}
	/* The notice is no higher than the button, so what shows under the pointer is smaller than what can be pressed. */
	.shut:enabled:hover {
		background: none;
	}
	.shut::before {
		position: absolute;
		z-index: -1;
		inset: calc((var(--button) - 24px) / 2);
		border-radius: 6px;
		content: '';
	}
	.shut:hover::before {
		background: var(--color-line);
	}
	.shut:focus-visible {
		outline-offset: -4px;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 6px;
	}
	.notice:has(.act:nth-child(3)) {
		flex-wrap: wrap;
	}
	.notice:has(.act:nth-child(3)) p {
		flex-basis: calc(100% - 60px);
	}
	.acts:has(.act:nth-child(3)) {
		flex-basis: 100%;
	}
	@media (width < 560px) {
		.notice:has(.act + .act) {
			flex-wrap: wrap;
		}
		.notice:has(.act + .act) p {
			flex-basis: calc(100% - 60px);
		}
		.acts:has(.act + .act) {
			flex-basis: 100%;
		}
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.notice {
			animation: none;
		}
	}
</style>
