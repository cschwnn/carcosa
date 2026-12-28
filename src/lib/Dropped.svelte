<script>
	import './menu.css';

	// For a moment after a chat was deleted from a list, below it.
	let { entry, onundo } = $props();
</script>

<div class="pick-foot flex items-center gap-1" role="status">
	<span class="ml-2.5 min-w-0 flex-1 truncate text-soft">Deleted “{entry.title}”</span>
	<button type="button" class="undo" onclick={onundo}>Undo</button>
</div>

<style>
	.undo {
		min-height: 34px;
		flex: none;
		padding: 5px 10px;
		border-radius: var(--round);
		cursor: pointer;
	}
	.undo:hover {
		background: var(--color-line);
	}
	.undo:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	@media (pointer: coarse) {
		.undo {
			min-height: 44px;
		}
	}
</style>
