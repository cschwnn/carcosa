<script>
	import Icon from './Icon.svelte';

	// One attached file, in the message box (with `onremove`) or above a sent message.
	let { file, src, onremove } = $props();
</script>

<li class={['flex h-8 max-w-[210px] min-w-0 items-center gap-1.5 rounded-[10px] bg-line pr-2.5 pl-1 text-small', onremove && 'phone:h-11 phone:shrink-0 phone:pr-1']} title={file.name}>
	{#if src}
		<img {src} alt="" class="size-6 shrink-0 rounded-[7px] object-cover" />
	{:else}
		<span class="grid size-6 shrink-0 place-items-center text-soft"><Icon name="file" /></span>
	{/if}
	<span class="truncate">{file.name}</span>
	{#if onremove}
		<button
			type="button"
			class="relative -mr-1 grid size-5 shrink-0 cursor-pointer place-items-center rounded-full text-soft before:absolute before:-inset-1.5 hover:text-ink focus-visible:outline-2 focus-visible:outline-ink phone:size-11 phone:before:inset-0"
			aria-label="Remove {file.name}"
			onclick={onremove}
		>
			<Icon name="close" size={12} />
		</button>
	{/if}
</li>
