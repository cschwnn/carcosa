<script>
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { hasMouse } from './browser.js';

	// What the person said. It can be put differently: `onedit` gets the new words, and
	// `apart` says that this makes a new chat, because the old one goes on from here.
	// `command` says that it begins with one.
	let { text, command, apart, onedit } = $props();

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

	function send() {
		const words = draft.trim();
		if (!words) return;
		editing = false;
		onedit(words);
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

{#if editing && onedit}
	<div class="ml-auto w-[90%] rounded-[12px] bg-bubble px-2.5 py-1.5">
		<textarea
			bind:this={field}
			bind:value={draft}
			rows="1"
			aria-label="Edit your message"
			class="block max-h-[40cqh] w-full resize-none bg-transparent outline-none pointer-coarse:text-[16px]"
			oninput={resize}
			{onkeydown}
		></textarea>
		<div class="mt-2 mb-1 flex flex-wrap items-center justify-end gap-1.5 text-[12px]">
			{#if apart}<p class="mr-auto text-soft">Goes on in a new chat</p>{/if}
			<div class="flex gap-1.5">
				<button type="button" class="act" onclick={close}>Cancel</button>
				<button type="button" class="act bg-ink text-field" disabled={!draft.trim()} onclick={send}>Send</button>
			</div>
		</div>
	</div>
{:else}
	<div class="said flex items-center justify-end gap-1.5">
		{#if onedit}
			<button bind:this={button} type="button" class="edit" aria-label="Edit this message" title="Edit" onclick={edit}><Icon name="write" size={15} /></button>
		{/if}
		<p data-bubble class="max-w-[90%] rounded-[12px] bg-bubble px-2.5 py-1.5 [overflow-wrap:anywhere] whitespace-pre-wrap">{#each parts as part, i (i)}{#if i % 2}<strong class="font-semibold">{part}</strong>{:else}{part}{/if}{/each}</p>
	</div>
{/if}

<style>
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
