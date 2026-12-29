<script>
	import { untrack } from 'svelte';
	import ModelPicker from './ModelPicker.svelte';
	import { changes, modeIn } from './settings/abilities.js';
	import { opponent } from './settings/models.js';

	let { source, within, ondone, arena, talkers = false, choice = $bindable(), mode = $bindable() } = $props();

	const agents = $derived(source.programs().filter((one) => one.on && one.models.length && (talkers || changes(one))));
	let other = $state(untrack(() => arena && opponent(agents, choice)));
	let first = $state.raw();
	let second = $state.raw();

	export const current = () => (arena && [first, second].map((picker) => picker?.current()).find((one) => one && changes(one))) || first?.current();
	export const ready = () => first?.choice().model && (!arena || second?.choice().model);
	export const low = () => {
		const all = [first, second].flatMap((picker) => picker?.low() ?? []);
		return all.filter((one, i) => i === all.findIndex((other) => ['by', 'name', 'left', 'resets'].every((key) => one[key] === other[key])));
	};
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

<ModelPicker bind:this={first} {source} {within} {ondone} contender={arena ? 1 : 0} {talkers} own={choice} onpick={pick} />
{#if arena}
	against <ModelPicker bind:this={second} {source} {within} {ondone} contender={2} {talkers} own={other} onpick={(next) => (other = next)} />
{/if}
