<script>
	import Chat from '#lib/Chat.svelte';

	// It's the same chat window at every address, so it stays while the address changes.
	let { data, children } = $props();
</script>

<main class="h-dvh">
	<Chat {...data} />
</main>
{@render children()}
