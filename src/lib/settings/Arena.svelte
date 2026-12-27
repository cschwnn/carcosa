<script module>
	import { asJson } from '../browser.js';

	let known = null;

	async function ask(path = '', method, body) {
		const response = await fetch(`/api/arena${path}`, method && asJson(method, body)).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
		return said;
	}

	export async function prepare() {
		known = (await ask().catch(() => null)) ?? known;
	}
</script>

<script>
	import { onMount, untrack } from 'svelte';
	import Diff from '../Diff.svelte';
	import Icon from '../Icon.svelte';
	import ModelSelect, { usualOf } from '../ModelSelect.svelte';
	import ProviderLogo from '../ProviderLogo.svelte';
	import { changes, changing, modesOf } from './abilities.js';
	import { look as lookAround } from '../background.svelte.js';
	import '../menu.css';

	let { programs, folder, home, words = '', nameOf, effortName, onopen, onview, onstart } = $props();

	const EVERY = 2000;
	const MOST = 4;
	const SAYS = { preparing: 'Making a copy of the project', waiting: 'Needs your go-ahead', stopped: 'Stopped', failed: 'Didn’t finish' };

	const able = $derived(programs.filter((program) => program.on && changes(program) && program.models.length));
	let arenas = $state.raw(known);
	let making = $state(untrack(() => Boolean(words)));
	let text = $state(untrack(() => words));
	const modes = $derived(modesOf(programs.find(changes)).filter(changing));
	let mode = $state('ask');
	let picked = $state([]);
	let problem = $state('');
	let busy = $state('');
	let sure = $state('');
	let shown = $state.raw(null);

	const form = $derived(making || (arenas && !arenas.length));
	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
	const time = (ms) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);
	const working = ({ state }) => ['preparing', 'running', 'waiting'].includes(state);

	$effect(() => {
		if (picked.length || !able.length) return;
		const first = able.slice(0, MOST).map(usualOf);
		const [{ id, models }] = able;
		const other = models.find((model) => model.id !== first[0].model) ?? models[0];
		picked = first.length > 1 ? first : [first[0], { provider: id, model: other.id, effort: other.effort }];
	});

	async function look() {
		const said = await ask().catch(() => null);
		if (said && !busy) arenas = known = said;
	}

	async function act(what, ...request) {
		if (busy) return;
		problem = '';
		busy = what;
		try {
			arenas = known = await ask(...request);
			lookAround();
			return true;
		} catch (cause) {
			problem = cause.message;
		} finally {
			busy = '';
		}
	}

	async function start(event) {
		event.preventDefault();
		const names = picked.map(({ model, effort }) => ({ model: nameOf(model), effort: effort && effortName(effort) }));
		const contenders = picked.map((one, i) => ({ ...one, name: names[i].effort && names.some((other, n) => n !== i && other.model === names[i].model) ? `${names[i].model}, ${names[i].effort}` : names[i].model }));
		if (!(await act('start', '', 'POST', { text, folder, mode, contenders }))) return;
		onstart(text);
		[making, text] = [false, ''];
	}

	async function lines({ id }, entry) {
		if (shown?.entry === entry.id) return (shown = null);
		problem = '';
		shown = { entry: entry.id, text: null };
		const said = await ask(`/${id}?entry=${entry.id}`).catch((cause) => void (problem = cause.message));
		if (shown?.entry === entry.id) shown = said ? { entry: entry.id, ...said } : null;
	}

	async function remove(arena) {
		if (sure !== arena.id) return (sure = arena.id);
		sure = '';
		await act(`remove ${arena.id}`, `/${arena.id}`, 'DELETE', {});
	}

	onMount(() => {
		look();
		const timer = setInterval(look, EVERY);
		return () => clearInterval(timer);
	});
</script>

{#snippet card(arena, entry)}
	{const { changes, state } = $derived(entry)}
	{const own = $derived(arena.kept === entry.id)}
	<li class={['card', own && 'own']}>
		<div class="flex items-center gap-2">
			<ProviderLogo id={entry.provider} size={13} />
			<span class="min-w-0 truncate font-medium">{entry.name}</span>
			<span class={['ml-auto shrink-0 text-[11px]', state === 'waiting' || state === 'failed' ? 'text-danger' : 'text-soft']} role="status">
				{own ? 'In the project' : (SAYS[state] ?? (state === 'running' ? 'Working' : entry.ms ? `Done in ${time(entry.ms)}` : 'Done'))}
			</span>
			{#if working(entry)}<span class={['state', state === 'waiting' ? 'waiting' : 'running']}></span>{/if}
		</div>
		{#if entry.problem}<p class="mt-1 text-danger">{entry.problem}</p>
		{:else if entry.step}<p class="mt-1 truncate text-soft">{entry.step}</p>
		{:else if entry.reply}<p class="words mt-1 text-soft">{entry.reply}</p>{/if}
		<div class="mt-2 flex flex-wrap items-center gap-1.5">
			{#if entry.server}<button type="button" class="pick-choice go" onclick={() => onview(arena, entry)}>Look at it</button>{/if}
			{#if entry.chat}<button type="button" class="pick-choice" onclick={() => onopen(entry.chat)}>{state === 'waiting' ? 'Answer' : 'Chat'}</button>{/if}
			{#if changes}
				<button type="button" class="pick-choice" disabled={!changes.files.length} aria-expanded={shown?.entry === entry.id} onclick={() => lines(arena, entry)}>
					{#if changes.files.length}{changes.files.length === 1 ? '1 file' : `${changes.files.length} files`} <span class="text-bloom">+{changes.added}</span> <span class="text-danger">−{changes.removed}</span>{:else}No changes{/if}
				</button>
			{/if}
			{#if !arena.kept && changes?.files.length && !working(entry)}
				<button type="button" class="pick-choice ml-auto" disabled={!!busy} onclick={() => act(`keep ${entry.id}`, `/${arena.id}`, 'POST', { keep: entry.id })}>{busy === `keep ${entry.id}` ? 'Keeping…' : arena.alone ? 'Bring into the project' : 'Keep this one'}</button>
			{:else if own}
				<button type="button" class="pick-choice ml-auto" disabled={!!busy} onclick={() => act(`undo ${arena.id}`, `/${arena.id}`, 'POST', { undo: true })}>Undo</button>
			{/if}
		</div>
		{#if shown?.entry === entry.id}
			<Diff text={shown.text} cut={shown.cut} />
		{/if}
	</li>
{/snippet}

<div class="flex min-h-0 flex-1 flex-col">
	{#if !arenas && !form}
		<p class="px-3 py-2 text-soft">Looking…</p>
	{:else if form}
		<form class="flex min-h-0 flex-1 flex-col" onsubmit={start}>
			<div class="pick-scroll min-h-0 flex-1 p-1">
				<p class="px-2 pt-1 pb-2 text-[11px] leading-4 text-soft">Every one works on the same task, in a copy of {short(folder)} of its own. You look at the results and keep the best.</p>
				<div class="grid gap-1.5 px-1 pb-1">
					<!-- svelte-ignore a11y_autofocus -->
					<textarea class="pick-field text" bind:value={text} autofocus rows="3" required aria-label="Task" placeholder="What should they do?"></textarea>
					{#if able.length}
						{#each picked as _, i (i)}
							<div class="flex items-center gap-1.5">
								<ModelSelect programs={able} bind:value={picked[i]} {effortName} label="Agent {i + 1}" />
								<button type="button" class="pick-choice small" aria-label="Leave out agent {i + 1}" title="Leave out" disabled={picked.length < 3} onclick={() => picked.splice(i, 1)}><Icon name="close" size={12} /></button>
							</div>
						{/each}
						{#if picked.length < MOST}<button type="button" class="pick-row text-soft" onclick={() => picked.push(usualOf(able[picked.length % able.length]))}>Add another…</button>{/if}
					{:else}
						<p class="px-1 text-soft">Switch on {programs.filter(changes).map(({ name }) => name).join(' or ')} first, under Agents and models.</p>
					{/if}
					<div class="flex gap-1.5" role="radiogroup" aria-label="What they may do">
						{#each modes as { id, name } (id)}
							<button type="button" role="radio" aria-checked={mode === id} class={['pick-choice flex-1', mode === id && (id === 'full' ? 'full' : 'on')]} onclick={() => (mode = id)}>{name}</button>
						{/each}
					</div>
					<p class={['px-1 text-[11px] leading-4', mode === 'full' ? 'text-danger' : 'text-soft']}>
						{mode === 'full'
							? 'They’ll change and run anything on this computer without asking, not only in their copies. Something they read could talk them into harm.'
							: 'They ask you before each change and command, every one in its own chat. That can be a lot of questions.'}
					</p>
				</div>
			</div>
			<div class="pick-foot">
				<div class="flex items-center gap-3 p-1">
					<p class={['min-w-0 flex-1 px-1', problem ? 'text-danger' : 'text-soft']} role={problem ? 'alert' : null}>{problem}</p>
					{#if arenas?.length}<button type="button" class="pick-choice" onclick={() => ([making, problem] = [false, ''])}>Cancel</button>{/if}
					<button type="submit" class="pick-choice go" disabled={!!busy || !text.trim() || picked.length < 2}>{busy ? 'Starting…' : 'Start'}</button>
				</div>
			</div>
		</form>
	{:else}
		<div class="pick-scroll min-h-0 flex-1 p-1">
			{#if problem}<p class="px-2 pt-1 text-danger" role="alert">{problem}</p>{/if}
			{#each arenas as arena (arena.id)}
				<section aria-label={arena.text} class="px-1 pb-2">
					<h2 class="words px-1 pt-1.5 font-medium">{arena.text}</h2>
					<p class="px-1 pb-1.5 text-[11px] leading-4 text-soft">{arena.alone ? 'In a copy of' : 'In'} {short(arena.folder)}</p>
					<ul class="grid gap-1.5">{#each arena.entries as entry (entry.id)}{@render card(arena, entry)}{/each}</ul>
					<div class="mt-1.5 flex items-center gap-2 px-1">
						<p class="min-w-0 flex-1 text-[11px] leading-4 text-soft" role="status">
							{#if sure === arena.id}{arena.entries.some(working) ? 'What’s still working stops.' : ''} {arena.alone ? 'The copy' : arena.kept ? 'The other versions' : 'All versions'} will be gone for good.
							{:else if arena.kept}The changes are in the project, not committed yet.{/if}
						</p>
						{#if sure === arena.id}<button type="button" class="pick-choice" onclick={() => (sure = '')}>Cancel</button>{/if}
						<button type="button" class={['pick-choice', sure === arena.id && 'sure']} disabled={!!busy} onclick={() => remove(arena)}>{busy === `remove ${arena.id}` ? 'Deleting…' : arena.alone ? 'Delete the copy' : 'Delete the copies'}</button>
					</div>
				</section>
			{/each}
		</div>
		<div class="pick-foot"><button type="button" class="pick-row new" onclick={() => ([making, problem] = [true, ''])}>New task…</button></div>
	{/if}
</div>

<style>
	.card {
		min-width: 0;
		padding: 8px;
		border-radius: 10px;
		background: var(--color-card);
		box-shadow: inset 0 0 0 1px var(--color-line);
	}
	.card.own {
		box-shadow: inset 0 0 0 1.5px var(--color-bloom);
	}
	.words {
		display: -webkit-box;
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}
	.text {
		height: auto;
		padding-block: 6px;
		resize: none;
	}
	.small {
		padding: 0 8px;
	}
	.new {
		width: 100%;
	}
	.new:hover {
		background: var(--color-line);
	}
	.pick-choice.on {
		background: var(--color-ink);
		color: var(--color-field);
	}
	.pick-choice.full {
		background: var(--color-danger);
		color: var(--color-field);
	}
</style>
