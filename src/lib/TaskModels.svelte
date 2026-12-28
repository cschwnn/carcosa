<script>
	import { untrack } from 'svelte';
	import ModelPicker from './ModelPicker.svelte';
	import { changes, modeIn } from './settings/abilities.js';
	import { opponent } from './settings/models.js';

	let { source, within, ondone, arena, choice = $bindable(), mode = $bindable() } = $props();

	const agents = $derived(source.programs().filter((one) => one.on && one.models.length && changes(one)));
	let other = $state(untrack(() => arena && opponent(agents, choice)));
	let first = $state.raw();
	let second = $state.raw();

	export const current = () => first?.current();
	export const ready = () => first?.choice().model && (!arena || second?.choice().model);
	export const picked = () => first.choice();

	export function contenders() {
		const choices = [first.choice(), second.choice()];
		return choices.map((one, i) => {
			const name = source.nameOf(one.model);
			const same = choices[1 - i].model === one.model;
			return { ...one, name: same && one.effort ? `${name}, ${source.effortName(one.effort)}` : name };
		});
	}

	function pick(next) {
		choice = next;
		if (!arena) mode = modeIn(source.programs().find(({ id }) => id === next.provider), mode).id;
	}
</script>

<div class={['task-models', arena && 'pair']}>
	<ModelPicker bind:this={first} {source} {within} {ondone} contender={arena ? 1 : 0} own={choice} onpick={pick} />
	{#if arena}
		<span aria-hidden="true" class="divide"></span>
		<ModelPicker bind:this={second} {source} {within} {ondone} contender={2} own={other} onpick={(next) => (other = next)} />
	{/if}
</div>

<style>
	.task-models {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 6px;
	}
	.divide {
		width: 1px;
		height: 16px;
		flex: none;
		background: var(--color-line);
	}
	@container (width < 560px) {
		.pair {
			flex-direction: column;
			align-items: flex-start;
			gap: 6px;
		}
		.pair > :global(div) {
			max-width: 100%;
		}
		.divide {
			display: none;
		}
	}
</style>
