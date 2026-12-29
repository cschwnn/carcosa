<script>
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import Glide from '../Glide.svelte';
	import Icon from '../Icon.svelte';
	import Loading from '../Loading.svelte';
	import ProviderLogo from '../ProviderLogo.svelte';
	import { asJson, copyText } from '../browser.js';
	import '../menu.css';

	let { programs, loading, reload } = $props();

	const CATEGORIES = [
		{ id: 'agents', name: 'Agents' },
		{ id: 'local', name: 'Local models' },
		{ id: 'added', name: 'Added by you' }
	];
	const SAYS = {
		'signed-out': 'Not signed in',
		broken: 'Not responding',
		silent: 'Not running',
		insecure: 'Needs HTTPS',
		refused: 'Wants another key',
		empty: 'No models yet',
		unsupported: 'Can’t be used here yet'
	};

	const switched = new SvelteMap();
	const leaving = new SvelteSet();
	let problem = $state('');
	let copied = $state('');
	let adding = $state(false);
	let busy = $state(false);
	let address = $state('');
	let name = $state('');
	let key = $state('');
	let last = Promise.resolve();

	const rows = $derived(programs.filter(({ id }) => !leaving.has(id)).map((entry) => ({ ...entry, on: switched.get(entry.id) ?? entry.on, waiting: switched.get(entry.id) === true && !entry.on })));
	const here = $derived(rows.filter(({ on, category, state }) => on || category === 'added' || state !== 'missing'));
	const groups = $derived(CATEGORIES.map((group) => ({ ...group, rows: here.filter(({ category }) => category === group.id) })).filter(({ rows }) => rows.length));
	const missing = $derived(rows.filter((entry) => !here.includes(entry)));

	const says = ({ state, on, waiting, models, works }) => {
		if (waiting || state === 'slow') return 'Starting…';
		if (state === 'ready' && on) return `${models.length} ${models.length === 1 ? 'model' : 'models'}`;
		if (state === 'missing') return works ? 'Not installed' : 'Not running';
		return SAYS[state] ?? '';
	};

	const request = (method, body) => fetch('/api/agents', asJson(method, body)).catch(() => null);
	const reason = async (response) => (await response?.json().catch(() => null))?.message ?? 'The chat server didn’t answer.';

	function flip({ id, on }) {
		problem = '';
		switched.set(id, !on);
		last = last.then(async () => {
			const response = await request('PUT', { id, on: !on });
			if (response?.ok) await reload();
			else problem = await reason(response);
			if (switched.get(id) === !on) switched.delete(id);
		});
	}

	async function add(event) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		problem = '';
		const response = await request('POST', { address, name, key });
		if (response?.ok) {
			await reload();
			address = name = key = '';
			adding = false;
		} else problem = await reason(response);
		busy = false;
	}

	async function remove({ id }) {
		problem = '';
		leaving.add(id);
		const response = await request('DELETE', { id });
		if (response?.ok) await reload();
		else problem = await reason(response);
		leaving.delete(id);
	}

	async function copy({ id, command }) {
		if (await copyText(command)) copied = id;
	}

	$effect(() => {
		reload();
	});
</script>

<div class="@container flex min-h-0 flex-1 flex-col">
	<div class="pick-scroll relative isolate min-h-0 flex-1 p-1">
		<Glide rests={[':focus-visible']} />
		<p class={['px-2 pt-1 pb-1 text-tiny', problem ? 'text-danger' : 'text-soft']} role={problem ? 'alert' : null}>
			{problem || 'Switch on what you want to use here.'}
		</p>
		{#each groups as group (group.id)}
			<section aria-label={group.name}>
				<h2 class="px-2 pt-2 pb-1 text-tiny text-soft">{group.name}</h2>
				{#each group.rows as entry (entry.id)}
					<div class="flex items-center">
						<button
							type="button"
							role="switch"
							aria-checked={entry.on}
							aria-label={[entry.name, says(entry)].filter(Boolean).join('. ')}
							disabled={entry.state === 'unsupported'}
							class="pick-row row"
							onclick={() => flip(entry)}
						>
							<ProviderLogo id={entry.id} />
							<span class={['shrink-0', !entry.on && 'text-soft']}>{entry.name}</span>
							<span class="min-w-0 flex-1 truncate text-soft">{entry.where === entry.name ? '' : entry.where}</span>
							<span class={['shrink-0 text-tiny', entry.on && !entry.waiting && !['ready', 'slow'].includes(entry.state) ? 'text-danger' : 'text-soft']}>{says(entry)}</span>
							{#if entry.state !== 'unsupported'}<span class="pick-switch" aria-hidden="true"></span>{/if}
						</button>
						{#if entry.category === 'added'}
							<button type="button" class="pick-row square text-soft" aria-label="Remove {entry.name}" title="Remove" onclick={() => remove(entry)}><Icon name="close" size={14} /></button>
						{/if}
					</div>
					{#if entry.on && entry.command}
						<button type="button" class="pick-row row text-soft" title={entry.command} onclick={() => copy(entry)}>
							{copied === entry.id ? 'Copied. Paste it in Terminal' : `Copy ${entry.state === 'missing' ? 'install' : 'sign-in'} command`}
						</button>
					{/if}
				{/each}
			</section>
		{:else}
			{#if loading}<Loading what="agents and models" class="px-2 py-1.5" />{:else}<p class="px-2 py-1.5">Nothing found on this computer yet.</p>{/if}
		{/each}

		{#if missing.length}
			<h2 class="px-2 pt-2.5 pb-1 text-tiny text-soft">Not found</h2>
			{#each missing as entry (entry.id)}
				<div class="flex min-h-(--button) items-center gap-2 pl-2 text-soft">
					<ProviderLogo id={entry.id} />
					<span class="min-w-0 flex-1 truncate">{entry.name}</span>
					{#if entry.command}
						<button type="button" class="pick-row" title={entry.command} onclick={() => copy(entry)}>{copied === entry.id ? 'Copied' : 'Copy install command'}</button>
					{:else}
						<span class="px-2">{entry.works ? 'Not installed' : 'Not running'}</span>
					{/if}
				</div>
			{/each}
		{/if}
	</div>

	<div class="pick-foot">
		{#if adding}
			<form class="grid gap-1.5 p-1" onsubmit={add}>
				<!-- svelte-ignore a11y_autofocus -->
				<input class="pick-field" bind:value={address} autofocus required aria-label="Address" placeholder="Address, like localhost:8000" autocomplete="off" autocapitalize="off" spellcheck="false" />
				<div class="grid grid-cols-2 gap-1.5">
					<input class="pick-field" bind:value={name} aria-label="Name" placeholder="Name (optional)" maxlength="40" autocomplete="off" />
					<input class="pick-field" bind:value={key} type="password" aria-label="Key" placeholder="Key (if it needs one)" autocomplete="off" />
				</div>
				<div class="flex justify-end gap-1.5">
					<button type="button" class="pick-choice" onclick={() => ((adding = false), (problem = ''))}>Cancel</button>
					<button type="submit" class="pick-choice go" disabled={busy || !address.trim()}>{busy ? 'Checking…' : 'Add'}</button>
				</div>
			</form>
		{:else}
			<button type="button" class="pick-row row add" title="Any server with an OpenAI-compatible API" onclick={() => (adding = true)}>Add a model server…</button>
		{/if}
	</div>
</div>

<style>
	.row {
		flex: 1;
		min-width: 0;
		width: 100%;
		gap: 9px;
	}
	.row:disabled {
		cursor: default;
	}
	.add:hover {
		background: var(--color-line);
	}
	.pick-row:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
</style>
