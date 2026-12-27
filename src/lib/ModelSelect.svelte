<script module>
	export function usualOf({ id, models, usual }) {
		const model = models.find((one) => one.id === usual?.model) ?? models[0];
		return { provider: id, model: model.id, effort: model.effort };
	}
</script>

<script>
	import { effortIn } from './settings/abilities.js';
	import './menu.css';

	let { programs, value = $bindable(), effortName, label = 'Model' } = $props();

	const keyOf = ({ provider, model }) => JSON.stringify([provider, model]);
	const model = $derived(programs.find(({ id }) => id === value.provider)?.models.find(({ id }) => id === value.model));

	function pick(key) {
		const [provider, id] = JSON.parse(key);
		const { effort } = programs.find((program) => program.id === provider).models.find((model) => model.id === id);
		value = { provider, model: id, effort };
	}
</script>

<select class="pick-field select flex-[3]" aria-label={label} value={keyOf(value)} onchange={(event) => pick(event.currentTarget.value)}>
	{#if !model}<option value={keyOf(value)}>{value.model}</option>{/if}
	{#each programs as { id, name, models } (id)}
		<optgroup label={name}>
			{#each models as option (option.id)}<option value={keyOf({ provider: id, model: option.id })}>{option.name}</option>{/each}
		</optgroup>
	{/each}
</select>
{#if model?.efforts.length > 1}
	<select class="pick-field select flex-[2]" aria-label="Effort" value={effortIn(model, value.effort)} onchange={(event) => (value = { ...value, effort: event.currentTarget.value })}>
		{#each model.efforts as { id } (id)}<option value={id}>{effortName(id)}</option>{/each}
	</select>
{/if}
