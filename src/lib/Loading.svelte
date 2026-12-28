<script>
	import Flower from './Flower.svelte';

	let { what = '', doing = 'Loading', problem = '', class: place = 'px-3 py-2' } = $props();
</script>

{#if problem}
	<p class={['text-danger', place]} role="alert">{problem}</p>
{:else}
	<p class={['loading text-soft', place]} role="status"><span class="mark"><Flower pulsing /></span><span class="min-w-0 truncate">{doing}{what && ` ${what}`}…</span></p>
{/if}

<style>
	.loading {
		display: flex;
		align-items: center;
		gap: 8px;
		animation: come 160ms 80ms backwards;
	}
	.mark {
		flex: none;
		width: 12px;
		height: 12px;
	}
	@keyframes come {
		from {
			opacity: 0;
		}
	}
</style>
