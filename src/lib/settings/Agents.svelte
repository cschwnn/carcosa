<script>
	import { SvelteMap } from 'svelte/reactivity';
	import Glide from '../Glide.svelte';
	import Icon from '../Icon.svelte';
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
		refused: 'Wants another key',
		empty: 'No models yet',
		unsupported: 'Can’t be used here yet'
	};

	const switched = new SvelteMap();
	let problem = $state('');
	let copied = $state('');
	let adding = $state(false);
	let busy = $state(false);
	let address = $state('');
	let name = $state('');
	let key = $state('');
	let last = Promise.resolve();

	const rows = $derived(programs.map((entry) => ({ ...entry, on: switched.get(entry.id) ?? entry.on, waiting: switched.get(entry.id) === true && !entry.on })));
	const here = $derived(rows.filter(({ on, category, state }) => on || category === 'added' || state !== 'missing'));
	const groups = $derived(CATEGORIES.map((group) => ({ ...group, rows: here.filter(({ category }) => category === group.id) })).filter(({ rows }) => rows.length));
	const missing = $derived(rows.filter((entry) => !here.includes(entry)));

	const says = ({ state, on, waiting, models, talks }) => {
		if (waiting) return 'Starting…';
		if (state === 'ready' && on) return `${models.length} ${models.length === 1 ? 'model' : 'models'}`;
		if (state === 'missing') return talks ? 'Not running' : 'Not installed';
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
		const response = await request('DELETE', { id });
		if (response?.ok) await reload();
		else problem = await reason(response);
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
		<p class={['px-2 pt-1 pb-1 text-[11px] leading-4', problem ? 'text-danger' : 'text-soft']} role={problem ? 'alert' : null}>
			{problem || 'Switch on what you want to use here.'}
		</p>
		{#each groups as group (group.id)}
			<section aria-label={group.name}>
				<h2 class="px-2 pt-2 pb-1 text-[11px] leading-4 text-soft">{group.name}</h2>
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
							<span class={['shrink-0 text-[11px]', entry.on && !entry.waiting && entry.state !== 'ready' ? 'text-danger' : 'text-soft']}>{says(entry)}</span>
							{#if entry.state !== 'unsupported'}<span class="pick-switch" aria-hidden="true"></span>{/if}
						</button>
						{#if entry.category === 'added'}
							<button type="button" class="pick-row text-soft" aria-label="Remove {entry.name}" title="Remove" onclick={() => remove(entry)}><Icon name="close" size={12} /></button>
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
			<p class="px-2 py-1.5">{loading ? 'Looking for what you have…' : 'Nothing found on this computer yet.'}</p>
		{/each}

		{#if missing.length}
			<h2 class="px-2 pt-2.5 pb-1 text-[11px] leading-4 text-soft">Not found</h2>
			{#each missing as entry (entry.id)}
				<div class="flex min-h-[26px] items-center gap-2 pl-2 text-soft">
					<ProviderLogo id={entry.id} />
					<span class="min-w-0 flex-1 truncate">{entry.name}</span>
					{#if entry.command}
						<button type="button" class="pick-row" title={entry.command} onclick={() => copy(entry)}>{copied === entry.id ? 'Copied' : 'Copy install command'}</button>
					{:else}
						<span class="px-2">{entry.talks ? 'Not running' : 'Not installed'}</span>
					{/if}
				</div>
			{/each}
		{/if}
	</div>

	<div class="foot">
		{#if adding}
			<form class="grid gap-1.5 p-1" onsubmit={add}>
				<!-- svelte-ignore a11y_autofocus -->
				<input bind:value={address} autofocus required aria-label="Address" placeholder="Address, like localhost:8000" autocomplete="off" autocapitalize="off" spellcheck="false" />
				<div class="grid grid-cols-2 gap-1.5">
					<input bind:value={name} aria-label="Name" placeholder="Name (optional)" maxlength="40" autocomplete="off" />
					<input bind:value={key} type="password" aria-label="Key" placeholder="Key (if it needs one)" autocomplete="off" />
				</div>
				<div class="flex justify-end gap-1.5">
					<button type="button" class="choice" onclick={() => ((adding = false), (problem = ''))}>Cancel</button>
					<button type="submit" class="choice sure" disabled={busy || !address.trim()}>{busy ? 'Checking…' : 'Add'}</button>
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
	.foot {
		flex: none;
		padding: 4px;
		border-top: 1px solid var(--color-line);
	}
	.add:hover {
		background: var(--color-line);
	}
	.pick-row:focus-visible,
	.choice:focus-visible,
	input:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	input {
		min-width: 0;
		height: 30px;
		padding: 0 8px;
		border-radius: 8px;
		background: var(--color-line);
		outline: none;
	}
	.choice {
		height: 28px;
		padding: 0 12px;
		border-radius: 14px;
		background: var(--color-line);
		cursor: pointer;
	}
	.choice.sure {
		background: var(--color-ink);
		color: var(--color-field);
	}
	.choice:disabled {
		cursor: default;
		opacity: 0.4;
	}
	@media (pointer: coarse) {
		input,
		.choice {
			height: 44px;
			font-size: 16px;
		}
	}
</style>
