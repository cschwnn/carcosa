<script>
	import PickList from './PickList.svelte';
	import { commandsOf, matching } from './commands.js';

	// The commands that match, while one is typed after a / at the start of the message. `own` are the chat's,
	// `provider` is the program that would get the others and `by` its name. `usable` says which of those there's any use for now,
	// and `refusal` why one can't be used, if so. `within` is as in ModelPicker, and `onpick` as in PickList.
	let { query, own, provider, by, folder, usable, refusal, within, onpick } = $props();

	let list = $state();
	let theirs = $state.raw([]);
	let loading = $state(false);

	$effect(() => {
		let gone = false;
		loading = Boolean(provider);
		commandsOf(provider, folder).then((all) => {
			if (gone) return;
			theirs = all.map((command) => ({ ...command, by }));
			loading = false;
		});
		return () => (gone = true);
	});
	const rows = $derived(matching([own, theirs.filter(usable)], query));

	/** See PickList. */
	export const key = (name) => list.key(name);
</script>

<PickList bind:this={list} {rows} loading={loading ? `${by}’s commands` : ''} label="Commands" {within} {onpick} group={(command) => command.by ?? 'This chat'}>
	{#snippet row(command)}
		{const no = $derived(refusal(command))}
		<span class={['w-[17ch] shrink-0 truncate', no && 'text-soft']}>/{command.name}</span>
		<span class="min-w-0 flex-1 truncate text-soft" title={command.about}>{command.about}</span>
		{#if no}<span class="shrink-0 text-tiny text-soft">{no.short}</span>{/if}
	{/snippet}
</PickList>
