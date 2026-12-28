<script>
	import Loading from './Loading.svelte';

	let { text, cut = false } = $props();

	const HOW = { 'new file': 'new', 'deleted file': 'deleted' };

	const lines = $derived.by(() => {
		const all = [];
		let head = null;
		for (const line of text?.split('\n') ?? []) {
			if (line.startsWith('diff --git ')) all.push((head = { is: 'file', text: line.match(/ b\/(.+)$/)?.[1] ?? line.slice(11) }));
			else if (line.startsWith('@@')) {
				all.push({ is: 'at', text: line });
				head = null;
			} else if (head) {
				const [, how] = line.match(/^(new file|deleted file) mode/) ?? [];
				if (how) head.how = HOW[how];
				else if (/^(Binary files|GIT binary patch)/.test(line)) all.push({ is: 'at', text: 'Not text' });
			} else if (line) all.push({ is: { '+': 'plus', '-': 'minus' }[line[0]], text: line });
		}
		return all;
	});
</script>

{#if text === null}
	<Loading what="the changes" class="mt-2 text-small" />
{:else}
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<pre class="diff" tabindex="0" aria-label="Changed lines">{#each lines as { is, text, how }, n (n)}<span class={is}>{text}{#if how}<small> {how}</small>{/if}</span>{/each}{#if cut}<span class="at">There’s more than fits here.</span>{/if}</pre>
{/if}

<style>
	.diff {
		overflow: auto;
		max-height: 260px;
		margin-top: 8px;
		padding: 6px 0;
		border-radius: 8px;
		background: var(--color-field);
		font-family: var(--font-mono);
		font-variant-ligatures: none;
		font-size: var(--text-tiny);
		line-height: 1.5;
		scrollbar-width: thin;
	}
	.diff:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.diff > span {
		display: block;
		width: max-content;
		min-width: 100%;
		padding: 0 8px;
		white-space: pre;
	}
	.plus {
		background: color-mix(in oklab, var(--color-bloom) 16%, transparent);
	}
	.minus {
		background: color-mix(in oklab, var(--color-danger) 14%, transparent);
	}
	.at {
		color: var(--color-soft);
	}
	.file {
		padding-top: 8px;
		font-weight: 500;
	}
	.file:first-child {
		padding-top: 0;
	}
	small {
		color: var(--color-soft);
		font-size: inherit;
		font-weight: 400;
	}
</style>
