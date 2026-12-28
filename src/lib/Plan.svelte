<script>
	import { tick } from 'svelte';
	import './menu.css';

	// Below a finished plan: the person lets it begin, or changes the plan first. `text` is the plan as they're changing it,
	// in a field that takes the place of the reply, or null as long as it's the model's own. `onedit` gets the new one.
	let { plan, text = null, onedit, ongo } = $props();

	let root;
	let field = $state();
	let button = $state();
	const editing = $derived(text !== null);
	const changed = $derived(editing && text.trim() !== plan.trim());

	async function edit() {
		onedit(plan.trim());
		await tick();
		field.focus({ preventScroll: true });
		field.setSelectionRange(0, 0);
		root.scrollIntoView({ block: 'nearest' });
	}

	async function close() {
		onedit(null);
		await tick();
		button?.focus({ preventScroll: true });
	}

	function onkeydown(event) {
		if (event.isComposing) return;
		if (event.key === 'Escape') {
			event.stopPropagation();
			if (!changed) close(); // or a whole rewritten plan would be gone by mistake
		}
		if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
		event.preventDefault();
		if (text.trim()) ongo();
	}
</script>

<div bind:this={root} data-reply role="group" aria-label="The plan" class={['plan', editing && 'editing']}>
	{#if editing}
		<!-- What's typed is also in data-text, which makes the field as tall as its text. -->
		<div class="grow" data-text={text}>
			<textarea bind:this={field} bind:value={() => text, onedit} aria-label="Edit the plan" {onkeydown}></textarea>
		</div>
	{/if}
	<div class="foot">
		<div class="words">
			<p class="font-medium">{changed ? 'Go ahead with your version?' : 'Go ahead with this plan?'}</p>
			<p class="text-soft">
				{editing
					? 'It asks before each change. Or write below what else should be different, and it plans again from here.'
					: 'It asks before each change. You can edit the plan first, or write below what should be different.'}
			</p>
		</div>
		<div class="acts">
			{#if editing}
				<button type="button" class="pick-choice" onclick={({ detail }) => detail < 2 && close()}>{changed ? 'Discard changes' : 'Cancel'}</button>
			{:else}
				<button bind:this={button} type="button" class="pick-choice" onclick={edit}>Edit plan</button>
			{/if}
			<button type="button" class="pick-choice go" title={editing ? '⌘ or Ctrl + Enter' : null} disabled={editing && !text.trim()} onclick={ongo}>Go ahead</button>
		</div>
	</div>
</div>

<style>
	.plan {
		margin-top: 12px;
		border-radius: 12px;
		background: var(--color-field);
		box-shadow: inset 0 0 0 1px var(--color-line);
		scroll-margin: 60px 0 190px;
		animation: arrive 200ms ease-out;
	}
	.editing {
		margin-top: 10px;
	}
	.editing:has(textarea:focus-visible) {
		box-shadow: inset 0 0 0 1px var(--color-soft);
	}
	.grow {
		display: grid;
		/* As much as fits between the top and the message box, along with the buttons. */
		max-height: max(140px, 100cqh - 360px);
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--color-line) transparent;
	}
	.grow::after {
		content: attr(data-text) ' ';
		visibility: hidden;
	}
	.grow::after,
	textarea {
		grid-area: 1 / 1;
		min-width: 0;
		padding: 12px;
		line-height: 1.55;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	textarea {
		display: block;
		overflow: hidden;
		resize: none;
		background: transparent;
		outline: none;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 10px 16px;
		padding: 10px 12px;
		font-size: var(--text-small);
		line-height: 1.5;
	}
	.editing .foot {
		margin-inline: 1px;
		border-top: 1px solid var(--color-line);
	}
	.words {
		min-width: 0;
		flex: 1 1 260px;
	}
	.acts {
		display: flex;
		flex: none;
		gap: 6px;
	}
	.acts button {
		border-radius: 22px;
	}
	/* Here the buttons are under the words, and bigger. */
	@media (width < 560px) or (pointer: coarse) {
		.grow {
			max-height: max(140px, 100cqh - 440px);
		}
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.plan {
			animation: none;
		}
	}
</style>
