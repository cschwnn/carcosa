<script module>
	import { KEYS, read, write } from './settings/browser.js';
	import { usualOf } from './ModelSelect.svelte';
	import { changes } from './settings/abilities.js';

	const LAST = KEYS.chats.opinion;

	function best(programs, { provider, model }) {
		const last = read(LAST);
		if (programs.some(({ id, models }) => id === last?.provider && models.some((one) => one.id === last.model))) return last;
		const other = programs.find((program) => program.id !== provider && changes(program));
		if (other) return usualOf(other);
		const same = programs.find(({ id }) => id === provider) ?? programs[0];
		const another = same.models.find((one) => one.id !== model) ?? same.models[0];
		return { provider: same.id, model: another.id, effort: another.effort };
	}
</script>

<script>
	import { onMount, untrack } from 'svelte';
	import ModelSelect from './ModelSelect.svelte';
	import './menu.css';

	let { programs, author, fixer, words = '', effortName, onask, onclose } = $props();

	let value = $state.raw(untrack(() => best(programs, author)));
	let text = $state(untrack(() => words));
	let fixes = $state(false);
	let form;
	const works = $derived(programs.find(({ id }) => id === value.provider)?.works);

	function ask(event) {
		event.preventDefault();
		write(LAST, value);
		onask({ choice: { ...value, fast: false }, words: text.trim(), fixes: fixes && Boolean(fixer) });
	}

	onMount(() => {
		form.scrollIntoView({ block: 'nearest' });
		form.querySelector('[type=submit]').focus({ preventScroll: true });
	});
</script>

<form
	bind:this={form}
	class="opinion"
	aria-label="Second opinion"
	onsubmit={ask}
	onkeydown={(event) => {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		onclose();
	}}
>
	<p>Who should check this reply? {works ? 'It reads the chat, the changed lines and the files, and changes nothing.' : 'This one only talks: it gets the chat and the changed lines, and can’t open files.'}</p>
	<div class="flex gap-1.5"><ModelSelect {programs} bind:value {effortName} label="Who checks it" /></div>
	<input class="pick-field" type="text" bind:value={text} maxlength="4000" aria-label="What to look at" placeholder="What to look at, if anything in particular" />
	<div class="flex flex-wrap items-center gap-1.5">
		{#if fixer}
			<label class="flex min-w-0 flex-1 basis-[220px] cursor-pointer items-center gap-2 py-1"><input type="checkbox" bind:checked={fixes} />Then {fixer} fixes what’s right in it and runs the tests</label>
		{/if}
		<div class="ml-auto flex gap-1.5">
			<button type="button" class="pick-choice" onclick={onclose}>Cancel</button>
			<button type="submit" class="pick-choice go">Ask</button>
		</div>
	</div>
</form>

<style>
	.opinion {
		display: grid;
		gap: 8px;
		margin-top: 12px;
		padding: 10px 12px 12px;
		border-radius: 12px;
		background: var(--color-field);
		box-shadow: inset 0 0 0 1px var(--color-line);
		font-size: var(--text-small);
		line-height: 1.5;
		scroll-margin: 60px 0 190px;
		animation: arrive 180ms ease-out;
	}
	input[type='checkbox'] {
		flex: none;
		width: 14px;
		height: 14px;
		accent-color: var(--color-ink);
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.opinion {
			animation: none;
		}
	}
</style>
