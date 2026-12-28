<script>
	import Icon from './Icon.svelte';

	// One saved chat in a list, or one arena with all its chats: { id, title, at, arena }. `states` is as in History,
	// and `children` the smaller line below the title.
	let { entry, current = false, states, onopen, onforget, children } = $props();

	const SAYS = { waiting: 'Asks you something', running: 'Replying', unread: 'New reply' };
	const state = $derived(entry.arena ? Object.keys(SAYS).find((one) => entry.arena.chats.some((chat) => states[chat] === one)) : states[entry.id]);

	function when(at) {
		const date = new Date(at);
		return date.toDateString() === new Date().toDateString()
			? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
			: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	}
</script>

<li class="flex min-w-0 items-center">
	<button data-open type="button" aria-current={current} class="row min-w-0 flex-1 gap-2.5" onclick={onopen}>
		{#if state}<span class={['state', state]} title={SAYS[state]}><span class="sr-only">{SAYS[state]}</span></span>{/if}
		{#if entry.arena}<span class="shrink-0 text-soft" title="Arena"><Icon name="versions" size={14} /></span>{/if}
		<span class="min-w-0 flex-1">
			<span class={['block truncate', current && 'font-semibold']}>{entry.title}</span>
			{#if children}<span class="block truncate text-tiny text-soft">{@render children()}</span>{/if}
		</span>
		<span class="shrink-0 text-tiny text-soft">{when(entry.at)}</span>
	</button>
	<button type="button" class="row shrink-0 text-soft" aria-label="Delete “{entry.title}”" title="Delete" onclick={onforget}>
		<Icon name="close" size={12} />
	</button>
</li>

<style>
	.row {
		display: flex;
		min-height: 34px;
		align-items: center;
		padding: 5px 10px;
		border-radius: var(--round);
		text-align: left;
		cursor: pointer;
	}
	.row:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	@media (pointer: coarse) {
		.row {
			min-height: 44px;
		}
	}
</style>
