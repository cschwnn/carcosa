<script module>
	import { asJson, copyText } from '../browser.js';

	let known = null;
	const current = (list) => list?.find(({ entries }) => entries);
	const pathFor = (id) => id ? `?round=${id}` : '';

	async function ask(path = '', method, body) {
		const response = await fetch(`/api/arena${path}`, method && asJson(method, body)).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
		return said;
	}

	export async function prepare() {
		known = (await ask(pathFor(current(known)?.id)).catch(() => null)) ?? known;
	}

	export async function start(body) {
		known = await ask('', 'POST', body);
	}
</script>

<script>
	import { onMount } from 'svelte';
	import Diff from '../Diff.svelte';
	import Icon from '../Icon.svelte';
	import Markdown from '../Markdown.svelte';
	import Permission from '../Permission.svelte';
	import ProviderLogo from '../ProviderLogo.svelte';
	import { allow, halt } from '../ask.js';
	import { look as lookAround } from '../background.svelte.js';
	import { atTime } from '../when.js';
	import '../menu.css';

	let { home, onopen, onview, onnew, onclose } = $props();

	const SAYS = { preparing: 'Starting…', running: 'Working…', waiting: 'Needs approval', stopped: 'Stopped', failed: 'Didn’t finish' };
	const VOTES = { a: 'A is better', b: 'B is better', tie: 'Tie', bad: 'Both bad' };
	const working = ({ state }) => ['preparing', 'running', 'waiting'].includes(state);
	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
	const time = (ms) => ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`;

	let arenas = $state.raw(known);
	let problem = $state('');
	let busy = $state('');
	let sure = $state(false);
	let diffs = $state({});
	let copied = $state('');
	let side = $state(0);
	let request = 0;
	const round = $derived(current(arenas));
	const blind = $derived(round?.blind && !round.vote);
	const active = $derived(round?.entries.some(working));

	function show(list) {
		if (current(list)?.id !== round?.id) {
			sure = false;
			diffs = {};
			side = 0;
		}
		arenas = known = list;
	}

	async function look() {
		if (busy || document.hidden) return;
		const mine = ++request;
		const said = await ask(pathFor(round?.id)).catch(() => null);
		if (mine === request && said) show(said);
	}

	async function act(what, ...args) {
		if (busy) return;
		request++;
		problem = '';
		busy = what;
		try {
			show(await ask(...args));
			lookAround();
		} catch (cause) {
			problem = cause.message;
		} finally {
			busy = '';
		}
	}

	const post = (what, body) => act(what, `/${round.id}`, 'POST', body);

	async function lines(entry) {
		if (diffs[entry.id]) return delete diffs[entry.id];
		problem = '';
		diffs[entry.id] = { text: null };
		const pending = diffs[entry.id];
		const said = await ask(`/${round.id}?entry=${entry.id}`).catch((cause) => void (problem = cause.message));
		if (diffs[entry.id] === pending) diffs[entry.id] = said;
	}

	async function copy(entry) {
		if (!(await copyText(entry.reply))) return;
		copied = entry.id;
		setTimeout(() => (copied = ''), 1500);
	}

	onMount(() => {
		let timer;
		let closed = false;
		async function poll() {
			await look();
			if (!closed) timer = setTimeout(poll, active ? 1000 : 4000);
		}
		poll();
		return () => {
			request++;
			closed = true;
			clearTimeout(timer);
		};
	});
</script>

<div class="arena">
	<header>
		<Icon name="versions" size={18} />
		<h2>{round?.alone ? 'Project copy' : round?.blind ? 'Battle' : 'Side by Side'}</h2>
		{#if arenas?.length > 1}
			<label class="history" title="Previous rounds">
				<Icon name="clock" size={15} />
				<span>Rounds ({arenas.length})</span>
				<Icon name="more" size={11} />
				<select aria-label="Previous rounds" disabled={!!busy} value={round?.id} onchange={(event) => act('switch', pathFor(event.currentTarget.value))}>
					{#each arenas as arena (arena.id)}
						<option value={arena.id}>{atTime(arena.at)} · {arena.text.slice(0, 65)}</option>
					{/each}
				</select>
			</label>
		{/if}
		<button class="new" type="button" disabled={!!busy} onclick={onnew}><Icon name="write" size={15} />New round</button>
		<button class="icon" type="button" aria-label="Close arena" onclick={onclose}><Icon name="close" size={18} /></button>
	</header>

	{#if problem}<p class="text-danger" role="alert">{problem}</p>{/if}
	{#if !round}
		<p class="m-auto text-soft">{arenas ? 'Start a new round to compare two models.' : 'Looking…'}</p>
	{:else}
		<div class="prompt" dir="auto">{round.text}</div>
		{#if round.entries.length > 1}
			<div class="tabs" role="group" aria-label="Show answer">
				{#each round.entries as entry, i (entry.id)}
					<button type="button" aria-pressed={side === i} onclick={() => (side = i)}>
						<span class="truncate">{blind ? entry.name : `${'ABCD'[i]} · ${entry.name}`}</span>
						{#if working(entry)}<span class={['state', entry.state === 'waiting' ? 'waiting' : 'running']}></span>{/if}
					</button>
				{/each}
			</div>
		{/if}
		<div class={['answers', round.alone && 'solo']}>
			{#each round.entries as entry, i (entry.id)}
				{const { changes, state } = $derived(entry)}
				{const own = $derived(round.kept === entry.id)}
				{const won = $derived(round.vote === 'ab'[i])}
				{const diff = $derived(diffs[entry.id])}
				<article class={{ won, away: side !== i }} aria-label={entry.name}>
					<div class="model">
						{#if !round.alone}<span class="letter">{'ABCD'[i]}</span>{/if}
						{#if entry.provider}<ProviderLogo id={entry.provider} size={16} />{/if}
						<h3 class="truncate font-medium" title={entry.name}>{entry.name}</h3>
						{#if won}<span class="text-bloom" aria-label="Your pick"><Icon name="check" size={16} /></span>{/if}
						<span class={['status', (state === 'waiting' || state === 'failed') && 'text-danger']} role="status">
							{#if working(entry)}<span class={['state', state === 'waiting' ? 'waiting' : 'running']}></span>{/if}
							{own ? 'In the project' : (SAYS[state] ?? (entry.ms ? time(entry.ms) : 'Done'))}
						</span>
						{#if entry.reply}
							<button type="button" class="icon" aria-label="Copy answer {'ABCD'[i]}" title="Copy answer" onclick={() => copy(entry)}><Icon name={copied === entry.id ? 'check' : 'copy'} size={15} /></button>
						{/if}
					</div>
					<div class="reply">
						{#if diff}<Diff text={diff.text} cut={diff.cut} />
						{:else if entry.reply}<Markdown text={entry.reply} />{/if}
						{#if entry.problem}<p class="text-danger">{entry.problem}</p>
						{:else if entry.step}<p class="text-soft">{entry.step}</p>
						{:else if !entry.reply && !entry.asks?.length}
							<p class="text-soft">{working(entry) ? 'Waiting for an answer…' : state === 'failed' && blind ? 'Reveal the models to see what happened.' : 'No answer.'}</p>
						{/if}
						{#each entry.asks ?? [] as question (question.id)}
							<Permission ask={question} by={entry.name} folder={round.folder} {home} onanswer={async (yes) => { await allow(entry.run, question.id, yes); await look(); }} />
						{/each}
					</div>
					{#if entry.run || entry.chat || changes}
						<div class="actions">
							{#if entry.run}<button type="button" onclick={() => halt(entry.run)}><Icon name="stop" size={14} />Stop</button>{/if}
							{#if entry.server}<button type="button" onclick={() => onview(round, entry)}><Icon name="window" size={14} />Look at it</button>{/if}
							{#if entry.chat}<button type="button" onclick={() => onopen(entry.chat)}>Chat <Icon name="more" size={11} /></button>{/if}
							{#if changes}
								<button type="button" disabled={!changes.files.length} aria-pressed={!!diff} onclick={() => lines(entry)}>
									{#if diff}Show answer{:else if changes.files.length}{changes.files.length === 1 ? '1 file' : `${changes.files.length} files`} <span class="text-bloom">+{changes.added}</span> <span class="text-danger">−{changes.removed}</span>{:else}No changes{/if}
								</button>
							{/if}
							{#if !blind && !round.kept && changes?.files.length && !working(entry)}
								<button type="button" class="primary ml-auto" disabled={!!busy} onclick={() => post('keep', { keep: entry.id })}>{round.alone ? 'Bring into the project' : 'Keep this one'}</button>
							{:else if own}
								<button type="button" class="ml-auto" disabled={!!busy} onclick={() => post('undo', { undo: true })}>Undo</button>
							{/if}
						</div>
					{/if}
				</article>
			{/each}
		</div>

		{#if round.entries.length === 2}
			{#if round.vote}
				<p class="verdict" role="status">
					{#if round.vote === 'skip'}Models revealed without a vote
					{:else}<Icon name="check" size={15} /> Your vote · {VOTES[round.vote]}{/if}
				</p>
			{:else}
				<div class="votes" role="group" aria-label="Which answer is better?">
					{#each Object.entries(VOTES) as [value, name]}
						<button type="button" disabled={!!busy || active} onclick={() => post('vote', { vote: value })}>
							<Icon name={value === 'bad' ? 'thumb-down' : value === 'tie' ? 'equal' : 'thumb-up'} size={16} />{name}
						</button>
					{/each}
				</div>
			{/if}
		{/if}

		<footer>
			{#if sure}
				<p class="flex-1">{active ? 'Running replies will stop. ' : ''}{round.mode === 'read' ? 'Remove this round? The chats stay.' : 'Delete the copies and their changes? The chats and any changes kept in the project stay.'}</p>
				<button type="button" onclick={() => (sure = false)}>Cancel</button>
				<button type="button" class="danger" disabled={!!busy} onclick={() => act('remove', `/${round.id}`, 'DELETE', {})}>Confirm</button>
			{:else}
				<p class="truncate" title={round.folder}>{round.mode === 'read' ? 'Answers only' : round.kept ? 'Kept in project' : 'Project copies'} · {short(round.folder)}</p>
				{#if blind && !active}<button type="button" disabled={!!busy} onclick={() => post('skip', { vote: 'skip' })}>Reveal without voting</button>{/if}
				<button type="button" disabled={!!busy} onclick={() => (sure = true)}>{round.mode === 'read' ? 'Remove round' : round.alone ? 'Delete the copy' : 'Delete the copies'}</button>
			{/if}
		</footer>
	{/if}
</div>

<style>
	.arena {
		--space: clamp(12px, 2.2vw, 26px);
		display: flex;
		flex-direction: column;
		gap: 16px;
		height: 100%;
		padding: 14px var(--space) 10px;
		font-size: var(--text-main);
	}
	header, footer, button, .history, .model, .status, .votes, .verdict, .actions {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	header { font-weight: 500; }
	header h2 { font-size: 1.2em; letter-spacing: -0.02em; }
	button, .history {
		justify-content: center;
		flex-shrink: 0;
		min-height: 32px;
		padding: 0 11px;
		border-radius: 10px;
		font-size: var(--text-small);
		cursor: pointer;
	}
	button:disabled { cursor: default; opacity: 0.48; }
	button:enabled:hover, .history:hover { background: var(--color-line); color: var(--color-ink); }
	button:focus-visible, .history:focus-within { outline: 2px solid var(--color-bloom); }
	.icon { width: 32px; padding: 0; color: var(--color-soft); }
	.new { margin-left: auto; }
	.history { position: relative; margin-left: 6px; color: var(--color-soft); font-weight: 400; }
	.history :global(svg:last-of-type) { rotate: 90deg; }
	select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
	.prompt {
		align-self: center;
		max-width: min(780px, 94%);
		max-height: 19%;
		overflow-y: auto;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		padding: 10px 18px;
		border-radius: 18px;
		background: var(--color-bubble);
	}
	.answers {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-auto-rows: minmax(0, 1fr);
		min-height: 0;
		flex: 1;
		gap: 14px;
	}
	.answers.solo { grid-template-columns: minmax(0, 1fr); }
	article {
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow: hidden;
		background: var(--color-field);
		border-radius: 16px;
		border: 1px solid var(--color-line);
	}
	.won { border-color: var(--color-bloom); }
	.model { padding: 12px 12px 12px 18px; border-bottom: 1px solid var(--color-line); min-height: 56px; }
	.letter {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		flex: none;
		background: var(--color-line);
		border-radius: 8px;
		font-weight: 600;
		font-size: var(--text-small);
	}
	.won .letter { background: var(--color-bubble); color: var(--color-bloom); }
	.status { margin-left: auto; flex-shrink: 0; font-size: var(--text-tiny); }
	.status:not(.text-danger), footer, .history { color: var(--color-soft); }
	.reply {
		min-height: 0;
		flex: 1;
		overflow: auto;
		padding: 18px;
		line-height: 1.65;
		overflow-wrap: anywhere;
		scrollbar-width: thin;
	}
	.reply p { margin: 4px 0; }
	.reply :global(.diff) { max-height: none; margin-top: 0; }
	.actions { flex-wrap: wrap; padding: 8px 12px; gap: 4px; border-top: 1px solid var(--color-line); }
	.actions button { gap: 5px; }
	.primary, .new { background: var(--color-ink); color: var(--color-field); }
	button.primary:enabled:hover, button.new:enabled:hover { background: var(--color-ink); color: var(--color-field); opacity: .85; }
	.tabs { display: none; }
	.votes, .verdict { justify-content: center; }
	.votes button {
		padding: 0 20px;
		min-height: 42px;
		border: 1px solid var(--color-line);
		background: var(--color-field);
		font-weight: 500;
		transition: background 120ms, border-color 120ms;
	}
	.votes button:enabled:hover { border-color: var(--color-bloom); background: var(--color-bubble); }
	.verdict { min-height: 42px; font-weight: 500; }
	.verdict :global(svg) { color: var(--color-bloom); }
	footer { font-size: var(--text-tiny); gap: 4px; }
	footer p { margin-right: auto; }
	footer button { font-size: inherit; padding: 0 8px; }
	footer button.danger { background: var(--color-danger); color: var(--color-field); }
	@media (width < 700px) {
		.arena { gap: 10px; padding-block: 10px; }
		header { gap: 4px; }
		header h2 { font-size: 1em; }
		.history { margin: 0; padding: 0 8px; gap: 2px; }
		.history span { display: none; }
		.new { padding: 0 9px; gap: 5px; }
		.tabs { display: flex; padding: 3px; border-radius: 12px; background: var(--color-line); }
		.tabs button { flex: 1 1 0; min-width: 0; color: var(--color-soft); }
		.tabs button[aria-pressed='true'] { background: var(--color-field); color: var(--color-ink); box-shadow: 0 1px 3px #0001; }
		.answers { grid-template-columns: minmax(0, 1fr); }
		.away { display: none; }
		.model { padding: 8px 10px; gap: 6px; min-height: 48px; }
		.reply { padding: 14px; }
		.actions { padding: 6px; }
		.votes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
		.votes button { padding: 0 4px; }
	}
	@media (width < 365px) {
		header > :global(svg), .new :global(svg) { display: none; }
	}
	@media (height < 510px) and (width >= 420px) {
		.arena { gap: 6px; padding-block: 5px; }
		.prompt { padding: 4px 12px; max-height: 12%; }
		.model, .actions { padding-block: 1px; min-height: 34px; }
		.votes { display: flex; }
		.votes button { min-height: 32px; padding-inline: 8px; }
		.votes :global(svg) { display: none; }
	}
</style>
