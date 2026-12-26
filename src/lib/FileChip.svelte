<script>
	import Icon from './Icon.svelte';
	import { api } from './browser.js';

	// One attached file, in the message box (with `onremove`) or above a sent message.
	let { file, src, onremove } = $props();
	let preview = $state('');
	const saved = $derived(typeof src === 'string' && src.startsWith('/api/files/'));

	// Saved pictures need the same session as the rest of the chat.
	$effect(() => {
		if (!saved) return;
		const controller = new AbortController();
		let url;
		api(src, { signal: controller.signal })
			.then((response) => response.ok && response.blob())
			.then((blob) => {
				if (blob && !controller.signal.aborted) preview = url = URL.createObjectURL(blob);
			})
			.catch(() => {});
		return () => {
			controller.abort();
			if (url) URL.revokeObjectURL(url);
			preview = '';
		};
	});
	const image = $derived(saved ? preview : src);
</script>

<li class="flex h-8 max-w-[210px] min-w-0 items-center gap-1.5 rounded-[10px] bg-line pr-2.5 pl-1 text-[12px]" title={file.name}>
	{#if image}
		<img src={image} alt="" class="size-6 shrink-0 rounded-[7px] object-cover" />
	{:else}
		<span class="grid size-6 shrink-0 place-items-center text-soft"><Icon name="file" /></span>
	{/if}
	<span class="truncate">{file.name}</span>
	{#if onremove}
		<button
			type="button"
			class="relative -mr-1 grid size-5 shrink-0 cursor-pointer place-items-center rounded-full text-soft before:absolute before:-inset-1.5 hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
			aria-label="Remove {file.name}"
			onclick={onremove}
		>
			<Icon name="close" size={12} />
		</button>
	{/if}
</li>
