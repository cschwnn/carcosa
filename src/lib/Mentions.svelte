<script module>
	// What's being typed after an @, if the caret is right behind it.
	const TYPING = /(?:^|\s)@([^\s@"]{0,80})$/;
	/** The letters after the @ at this place in the text, or null if there's none. */
	export const mentioning = (text, caret) => text.slice(0, caret).match(TYPING)?.[1] ?? null;
	/** The text with that @ filled in, and where the caret goes. */
	export function mention(text, caret, path) {
		const from = caret - mentioning(text, caret).length - 1;
		const filled = `${text.slice(0, from)}@${/\s/.test(path) ? `"${path}"` : path} `;
		return { text: filled + text.slice(caret).replace(/^ /, ''), caret: filled.length };
	}
</script>

<script>
	import Icon from './Icon.svelte';
	import PickList from './PickList.svelte';

	// The files and folders that match, while something is typed after an @. `within` is as in ModelPicker,
	// `onpick` gets a path inside the folder.
	let { query, folder, within, onpick } = $props();

	let found = $state.raw(null);
	let list = $state();
	let asked = 0;

	$effect(() => {
		const mine = ++asked;
		const timer = setTimeout(async () => {
			const response = await fetch(`/api/mentions?folder=${encodeURIComponent(folder)}&q=${encodeURIComponent(query)}`).catch(() => null);
			const paths = response?.ok ? await response.json().catch(() => []) : [];
			if (mine === asked) found = paths;
		}, 60);
		return () => clearTimeout(timer);
	});

	/** See PickList. */
	export const key = (name) => list.key(name);

	const nameOf = (path) => path.replace(/\/$/, '').split('/').pop();
	const inside = (path) => path.slice(0, path.replace(/\/$/, '').length - nameOf(path).length);
</script>

<PickList bind:this={list} rows={found ?? []} loading={found ? '' : 'files'} label="Files in this folder" {within} onpick={(path) => onpick(path)}>
	{#snippet row(path)}
		<span class="shrink-0 text-soft"><Icon name={path.endsWith('/') ? 'folder' : 'file'} size={14} /></span>
		<span class="max-w-[70%] shrink-0 truncate" title={path}>{nameOf(path)}</span>
		<span class="min-w-0 flex-1 truncate text-soft">{inside(path)}</span>
	{/snippet}
</PickList>
