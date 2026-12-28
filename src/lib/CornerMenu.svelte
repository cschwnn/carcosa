<script>
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import './menu.css';

	let { entries, onpick } = $props();

	let list;
	let byKeys = $state(false);

	function onkeydown(event) {
		const rows = [...list.querySelectorAll('button')];
		const at = rows.indexOf(document.activeElement);
		const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
		if (next === undefined) return;
		event.preventDefault();
		byKeys = true;
		rows.at(next % rows.length).focus();
	}
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div bind:this={list} role="menu" aria-label="Menu" class={['relative isolate p-1', byKeys && 'keys']} {onkeydown} onpointermove={() => (byKeys = false)}>
	<Glide rests={[':focus']} />
	{#each entries as { id, name, icon, badge, news, active, popup } (id)}
		<button
			type="button"
			role="menuitem"
			data-entry={id}
			class="pick-row entry"
			aria-haspopup={popup ? 'dialog' : undefined}
			aria-label={news ? `${name}. ${news}` : name}
			title={news}
			onclick={() => onpick(id)}
		>
			<span class="text-soft"><Icon name={icon} size={16} /></span>
			<span class="min-w-0 flex-1 truncate">{name}</span>
			{#if badge}<span class={['state', badge]}></span>{:else if active}<Icon name="check" size={13} />{/if}
		</button>
	{/each}
</div>

<style>
	.entry {
		width: 100%;
		gap: 10px;
	}
</style>
