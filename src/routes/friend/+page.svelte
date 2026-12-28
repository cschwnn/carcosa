<script>
	import Chat from '#lib/Chat.svelte';
	import { visit } from '#lib/guest.svelte.js';

	const guest = visit();
</script>

<main class="h-dvh">
	<Chat {guest} />
</main>
