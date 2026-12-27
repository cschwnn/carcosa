<script>
	import { onMount } from 'svelte';
	import Chat from '#lib/Chat.svelte';
	import { makeRoom, sheets } from '#lib/phone.svelte.js';

	// It's the same chat window at every address, so it stays while the address changes.
	let { data, children } = $props();

	onMount(makeRoom);
</script>

<main>
	<Chat {...data} />
</main>
<div class={['shade', sheets.size && 'on']}></div>
{@render children()}

<style>
	main {
		height: var(--seen, 100dvh);
		padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) 0 env(safe-area-inset-left, 0px);
	}
	@media (pointer: coarse) {
		main {
			position: fixed;
			inset: var(--shift, 0px) 0 auto;
		}
	}
	.shade {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.45);
		touch-action: none;
		opacity: 0;
		visibility: hidden;
		transition:
			opacity 220ms,
			visibility 0s 400ms;
	}
	.shade.on {
		opacity: 1;
		visibility: visible;
		transition: opacity 220ms;
	}
</style>
