<script>
	import Icon from './Icon.svelte';
	import { copyText } from './browser.js';

	let { text } = $props();

	let copied = $state(false);
	let timer;

	async function copy() {
		if (!(await copyText(text))) return;
		copied = true;
		clearTimeout(timer);
		timer = setTimeout(() => (copied = false), 1500);
	}
</script>

<div class="code">
	<pre><code>{text}</code></pre>
	<button type="button" aria-label={copied ? 'Copied' : 'Copy'} title={copied ? 'Copied' : 'Copy'} onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={14} /></button>
</div>

<style>
	.code {
		--thumb: color-mix(in srgb, var(--color-soft) 40%, transparent);
		position: relative;
		border-radius: 10px;
		background: var(--color-field);
		box-shadow: 0 0 0 1px var(--color-line);
	}
	pre {
		overflow-x: auto;
		border-radius: inherit;
		line-height: 1.5;
	}
	code {
		display: block;
		width: max-content;
		min-width: 100%;
		padding: 8px 48px 8px 12px;
		font-size: var(--text-code);
		font-variant-ligatures: none;
	}
	button {
		position: absolute;
		isolation: isolate;
		top: 4px;
		right: 4px;
		display: grid;
		width: 28px;
		height: 28px;
		place-items: center;
		border-radius: 6px;
		color: var(--color-soft);
		cursor: pointer;
	}
	button::before {
		position: absolute;
		z-index: -1;
		inset: -4px -4px 4px -16px;
		border-top-right-radius: 10px;
		background: linear-gradient(to right, transparent, var(--color-field) 16px);
		content: '';
	}
	button:hover,
	button:focus-visible {
		color: var(--color-ink);
	}
	@supports selector(::-webkit-scrollbar) {
		pre::-webkit-scrollbar {
			height: 8px;
		}
		pre::-webkit-scrollbar-track {
			margin-inline: 12px;
		}
		pre::-webkit-scrollbar-thumb {
			border-bottom: 4px solid transparent;
			border-radius: 2px 2px 6px 6px;
			background: var(--thumb) padding-box;
		}
	}
	@supports not selector(::-webkit-scrollbar) {
		pre {
			scrollbar-width: thin;
			scrollbar-color: var(--thumb) transparent;
		}
	}
</style>
