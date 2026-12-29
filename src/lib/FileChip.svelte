<script>
	import Icon from './Icon.svelte';

	// One attached file, in the message box (with `onremove`) or above a sent message.
	let { file, src, onremove } = $props();
</script>

<li class="flex h-(--button) max-w-[210px] min-w-0 items-center gap-1.5 rounded-[10px] bg-line pr-2.5 pl-1 text-small" title={file.name}>
	{#if src}
		<img {src} alt="" class="size-6 shrink-0 rounded-[7px] object-cover" />
	{:else}
		<span class="grid size-6 shrink-0 place-items-center text-soft"><Icon name="file" /></span>
	{/if}
	<span class="truncate">{file.name}</span>
	{#if onremove}
		<button
			type="button"
			class="pick-icon -mr-2.5"
			aria-label="Remove {file.name}"
			onclick={onremove}
		>
			<Icon name="close" size={14} />
		</button>
	{/if}
</li>
