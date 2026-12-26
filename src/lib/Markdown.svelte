<script>
	import { onMount, untrack } from 'svelte';
	import { lexer } from 'marked';
	import Icon from './Icon.svelte';
	import { copyText } from './browser.js';

	// Markdown is parsed to tokens and drawn as elements, never as raw HTML,
	// so nothing in a reply can inject markup.
	let { text, live = false } = $props();

	// Replies arrive in bursts. While live, let the text out at a steady pace.
	let visible = $state(untrack(() => (live ? 0 : Infinity)));
	const animate = untrack(() => live);
	const shown = $derived(visible >= text.length ? text : text.slice(0, visible));
	const tokens = $derived(lexer(shown));

	let copied = $state(-1);

	onMount(() => {
		if (!animate) return;
		let frame;
		const step = () => {
			const behind = text.length - visible;
			if (behind > 0) visible += Math.max(1, Math.ceil(behind / 14));
			if (live || visible < text.length) frame = requestAnimationFrame(step);
			else visible = Infinity;
		};
		step();
		return () => cancelAnimationFrame(frame);
	});

	const ENTITY = /&(?:#\d+|#x[\da-f]+|[a-z][\da-z]*);/gi;
	const reader = document.createElement('textarea');
	const plain = (value) =>
		value.replace(ENTITY, (entity) => {
			reader.innerHTML = entity;
			return reader.value;
		});

	const readable = ({ type, text, raw }) => (type === 'text' ? plain(text) : (text ?? raw));
	const words = (value) => value.match(/\S+\s*|\s+/g) ?? [];
	const safe = (href) => (/^(https?:|mailto:)/i.test(href) ? href : null);

	async function copy(code, index) {
		if (!(await copyText(code))) return;
		copied = index;
		setTimeout(() => (copied = -1), 1500);
	}
</script>

{#snippet inline(tokens)}
	{#each tokens as token, i (i)}
		{#if token.type === 'strong'}<strong>{@render inline(token.tokens)}</strong>
		{:else if token.type === 'em'}<em>{@render inline(token.tokens)}</em>
		{:else if token.type === 'del'}<del>{@render inline(token.tokens)}</del>
		{:else if token.type === 'codespan'}<code>{token.text}</code>
		{:else if token.type === 'checkbox'}<span class="check" role="img" aria-label={token.checked ? 'Done' : 'To do'}>{#if token.checked}<Icon name="check" size={10} />{/if}</span>
		{:else if token.type === 'br'}<br />
		{:else if token.type === 'link' && safe(token.href)}
			<a href={token.href} target="_blank" rel="noreferrer">{@render inline(token.tokens)}</a>
		{:else if token.tokens}{@render inline(token.tokens)}
		{:else if animate}{#each words(readable(token)) as word, w (w)}<span class="word">{word}</span>{/each}
		{:else}{readable(token)}{/if}
	{/each}
{/snippet}

{#snippet blocks(tokens)}
	{#each tokens as token, i (i)}
		{#if token.type === 'heading'}<h3>{@render inline(token.tokens)}</h3>
		{:else if token.type === 'paragraph'}<p>{@render inline(token.tokens)}</p>
		{:else if token.type === 'text' || token.type === 'checkbox'}{@render inline(token.tokens ?? [token])}
		{:else if token.type === 'list'}
			<svelte:element this={token.ordered ? 'ol' : 'ul'} start={token.ordered ? token.start : undefined}>
				{#each token.items as item, n (n)}<li class={{ task: item.task }}>{@render blocks(item.tokens)}</li>{/each}
			</svelte:element>
		{:else if token.type === 'code'}
			<div class="code">
				<pre><code>{token.text}</code></pre>
				<button type="button" onclick={() => copy(token.text, i)}>{copied === i ? 'Copied' : 'Copy'}</button>
			</div>
		{:else if token.type === 'blockquote'}<blockquote>{@render blocks(token.tokens)}</blockquote>
		{:else if token.type === 'table'}
			<div class="table">
				<table>
					<thead>
						<tr>{#each token.header as cell, c (c)}<th>{@render inline(cell.tokens)}</th>{/each}</tr>
					</thead>
					<tbody>
						{#each token.rows as row, r (r)}
							<tr>{#each row as cell, c (c)}<td>{@render inline(cell.tokens)}</td>{/each}</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else if token.type === 'hr'}<hr />
		{:else if token.type !== 'space' && token.type !== 'def'}<p>{token.raw}</p>{/if}
	{/each}
{/snippet}

<div class="markdown">{@render blocks(tokens)}</div>

<style>
	.markdown {
		overflow-wrap: anywhere;
	}
	.markdown > :global(* + *) {
		margin-top: 0.65em;
	}
	h3 {
		font-weight: 600;
	}
	strong {
		font-weight: 600;
	}
	ul,
	ol {
		padding-left: 2.2em;
	}
	ul {
		list-style: disc;
	}
	ol {
		list-style: decimal;
	}
	.task {
		list-style: none;
	}
	.check {
		display: inline-grid;
		width: 14px;
		height: 14px;
		margin: 0 8px 0 -22px;
		place-items: center;
		border-radius: 4px;
		box-shadow: inset 0 0 0 1px var(--color-soft);
		vertical-align: -2px;
	}
	li + li {
		margin-top: 0.15em;
	}
	li::marker {
		color: var(--color-soft);
	}
	a {
		text-decoration: underline;
		text-decoration-color: var(--color-soft);
		text-underline-offset: 3px;
	}
	code {
		font-size: 0.95em;
	}
	:not(pre) > code {
		padding: 0.12em 0.35em;
		border-radius: 5px;
		background: var(--color-line);
	}
	.code {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: start;
		border-radius: 10px;
		background: var(--color-field);
		box-shadow: 0 0 0 1px var(--color-line);
	}
	pre {
		overflow-x: auto;
		scrollbar-width: thin;
		padding: 10px 6px 10px 12px;
		line-height: 1.55;
	}
	.code button {
		min-height: 28px;
		margin: 4px;
		padding: 0 8px;
		border-radius: 8px;
		color: var(--color-soft);
		font-size: 12px;
		cursor: pointer;
	}
	.code button:hover,
	.code button:focus-visible {
		color: var(--color-ink);
	}
	.table {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
	}
	th,
	td {
		padding: 4px 14px 4px 0;
		border-bottom: 1px solid var(--color-line);
		text-align: left;
		vertical-align: top;
	}
	th {
		font-weight: 600;
	}
	blockquote {
		color: var(--color-soft);
		padding-left: 1em;
	}
	hr {
		border-color: var(--color-line);
	}
	.word {
		animation: appear 280ms ease-out;
	}
	@keyframes appear {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.word {
			animation: none;
		}
	}
</style>
