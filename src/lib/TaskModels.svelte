<script>
	import { untrack } from 'svelte';
	import ModelPicker from './ModelPicker.svelte';
	import { changes, modeIn } from './settings/abilities.js';
	import { battlePool, opponent } from './settings/models.js';

	let { source, within, ondone, arena, blind, choice = $bindable(), mode = $bindable() } = $props();

	const writes = $derived(arena && mode !== 'read');
	const agents = $derived(source.programs().filter((one) => one.on && one.models.length && (!writes || changes(one))));
	const pool = $derived(blind ? battlePool(agents, mode) : []);
	let other = $state(untrack(() => arena && opponent(agents, choice)));
	let first = $state.raw();
	let second = $state.raw();

	export const current = () => arena ? agents.find(changes) ?? agents[0] : first?.current();
	export const ready = () => blind ? pool.length >= 2 : first?.choice().model && (!arena || second?.choice().model);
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

{#if blind}
	<p class="self-center px-1.5 text-small text-soft" title={agents.map(({ name }) => name).join(', ')}>
		{#if pool.length >= 2}
			{#if writes}Two random models work in separate Git copies.
			{:else}Two models drawn from {agents.map(({ name }) => name).join(', ')}.{/if}
			Vote to reveal them.
		{:else}
			Battle needs two models. Try Side by Side or switch on another model.
		{/if}
	</p>
{:else}
	<div class={['task-models', arena && 'pair']}>
		<div class="side">
			{#if arena}<span>A</span>{/if}
			<ModelPicker bind:this={first} {source} {within} {ondone} {writes} contender={arena ? 1 : 0} own={choice} onpick={pick} />
		</div>
		{#if arena}
			<div class="side">
				<span>B</span>
				<ModelPicker bind:this={second} {source} {within} {ondone} {writes} contender={2} own={other} onpick={(next) => (other = next)} />
			</div>
		{/if}
	</div>
{/if}

<style>
	.task-models {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 6px;
	}
	.side {
		display: flex;
		align-items: center;
		min-width: 0;
		max-width: 100%;
	}
	.side > span {
		flex-shrink: 0;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		font-size: var(--text-tiny);
		font-weight: 500;
		border-radius: 7px;
		background: var(--color-line);
	}
	@container (width < 560px) {
		.pair {
			flex-direction: column;
			align-items: flex-start;
			gap: 6px;
		}
	}
</style>
