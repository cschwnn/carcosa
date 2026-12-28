<script>
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { hasMouse } from './browser.js';

	// What the person said. It can be put differently: `onedit` gets the new words, and
	// `apart` says that this makes a new chat, because the old one goes on from here.
	let { text, command, apart, onedit, rewinds = null, more = false } = $props();
	const short = $derived(!more && text.length <= 160 && text.split('\n').length < 4);

	const FILES = $derived([
		['now', 'As they are'],
		['before', 'As before this'],
		...(rewinds?.copies ? [['copy', 'As before, in a copy']] : [])
	]);
	let files = $state('now');
	let busy = $state(false);
	let problem = $state('');

	const MENTION = /((?<=^|\s)@(?:"[^"\n]+"|[^\s"]*[^\s"?!.,;:)]))/;
	const parts = $derived.by(() => {
		const name = command ? text.match(/^\/\S+/)?.[0] : null; // stands out like a mention
		return name ? ['', name, ...text.slice(name.length).split(MENTION)] : text.split(MENTION);
	});
	let editing = $state(false);
	let draft = $state('');
	let field = $state();
	let button = $state();

	function resize() {
		field.style.height = 'auto';
		field.style.height = `${field.scrollHeight}px`;
	}

	async function edit() {
		draft = text;
		files = 'now';
		problem = '';
		editing = true;
		await tick();
		resize();
		field.focus();
		field.setSelectionRange(draft.length, draft.length);
	}

	async function close() {
		editing = false;
		await tick();
		button?.focus();
	}

	async function send() {
		const words = draft.trim();
		if (!words || busy) return;
		busy = true;
		problem = '';
		problem = (await onedit(words, rewinds ? files : 'now')) ?? '';
		busy = false;
		if (!problem) editing = false;
	}

	function onkeydown(event) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			close();
		}
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		if (!hasMouse() && !event.metaKey && !event.ctrlKey) return;
		event.preventDefault();
		send();
	}
</script>

{#if editing && (onedit || busy)}
	<div class="rounded-[16px] bg-bubble px-4 py-3">
		<textarea
			bind:this={field}
			bind:value={draft}
			rows="1"
			aria-label="Edit your message"
			class="block max-h-[40cqh] w-full resize-none bg-transparent outline-none"
			oninput={resize}
			{onkeydown}
		></textarea>
		{#if rewinds}
			<div class="mt-2 flex flex-wrap items-center gap-1.5 text-small" role="radiogroup" aria-label="The project’s files">
				<span class="mr-1 text-soft">Files</span>
				{#each FILES as [id, name] (id)}
					<button type="button" role="radio" aria-checked={files === id} class={['act', files === id ? 'bg-ink text-field' : 'bg-field']} disabled={busy} onclick={() => (files = id)}>{name}</button>
				{/each}
			</div>
			{#if files !== 'now'}<p class="mt-1.5 text-small text-soft">Takes out what this and later replies changed. Your own changes stay.</p>{/if}
		{/if}
		{#if problem}<p class="mt-1.5 text-small text-danger" role="alert">{problem}</p>{/if}
		<div class="mt-2 mb-1 flex flex-wrap items-center justify-end gap-1.5 text-small">
			{#if apart || files === 'copy'}<p class="mr-auto text-soft">Goes on in a new chat</p>{/if}
			<div class="flex gap-1.5">
				<button type="button" class="act" onclick={close}>Cancel</button>
				<button type="button" class="act bg-ink text-field" disabled={!draft.trim() || busy} onclick={send}>{!busy ? 'Send' : files === 'copy' ? 'Copying…' : 'Sending…'}</button>
			</div>
		</div>
	</div>
{:else}
	<div class="said flex items-start gap-2">
		<p data-bubble class={['min-w-0 [overflow-wrap:anywhere] whitespace-pre-wrap', short ? 'short' : 'font-medium']}>{#each parts as part, i (i)}{#if i % 2}<strong class="font-semibold">{part}</strong>{:else}{part}{/if}{/each}</p>
		{#if onedit}
			<button bind:this={button} type="button" class="edit" aria-label="Edit this message" title="Edit" onclick={edit}><Icon name="write" size={15} /></button>
		{/if}
	</div>
{/if}

<style>
	.short {
		font-size: 1.28em;
		font-weight: 600;
		line-height: 1.35;
		letter-spacing: -0.022em;
		text-wrap: pretty;
	}
	.edit {
		position: relative;
		flex: none;
		border-radius: 6px;
		padding: 4px;
		color: var(--color-soft);
		cursor: pointer;
		opacity: 0;
		transition: opacity 120ms;
	}
	.edit::before {
		content: '';
		position: absolute;
		inset: -8px;
	}
	.said:hover .edit,
	.edit:focus-visible {
		opacity: 1;
	}
	.edit:hover {
		color: var(--color-ink);
	}
	.act {
		height: 28px;
		padding: 0 10px;
		border-radius: 14px;
		cursor: pointer;
	}
	.act:disabled {
		cursor: default;
		opacity: 0.4;
	}
	.edit:focus-visible,
	.act:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: 1px;
	}
	@media (pointer: coarse) {
		.edit {
			opacity: 1;
		}
		.act {
			height: 44px;
			padding: 0 16px;
			border-radius: 22px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.edit {
			transition: none;
		}
	}
</style>
