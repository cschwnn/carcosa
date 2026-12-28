<script module>
	import { asJson } from '../browser.js';

	let known = null;

	async function ask(method, body) {
		const response = await fetch('/api/autopilot', method && asJson(method, body)).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
		return said;
	}

	export async function prepare() {
		known = (await ask().catch(() => null)) ?? known;
	}

	export const whenFree = (chat) => ask('PUT', { text: 'Go on where you left off.', when: { kind: 'limit' }, chat });
</script>

<script>
	import { onMount, untrack } from 'svelte';
	import Icon from '../Icon.svelte';
	import ModelSelect, { usualOf } from '../ModelSelect.svelte';
	import { effortIn, modeIn, modesOf } from './abilities.js';
	import { atTime, DAYS, inWords } from '../when.js';
	import { look as lookAround } from '../background.svelte.js';
	import '../menu.css';

	let { programs, choice, folder, home, chat, words = '', effortName, onopen } = $props();

	const EVERY = 3000;
	const KINDS = { daily: 'On set days', hours: 'Every few hours', once: 'Once', after: 'After another one', limit: 'When its limit starts over' };
	const WEEK = [1, 2, 3, 4, 5, 6, 0];
	const SAYS = { running: 'Working on it', waiting: 'Needs your go-ahead', done: 'Done', stopped: 'Stopped', failed: 'Didn’t work', gone: 'Its chat was deleted' };

	const able = $derived(programs.filter(({ on, models }) => on && models.length));
	let tasks = $state.raw(known);
	let problem = $state('');
	let busy = $state('');
	let form = $state(untrack(() => (words ? blank() : null)));
	const others = $derived((tasks ?? []).filter(({ id }) => id !== form?.id));
	const programOf = (id) => programs.find((program) => program.id === id);
	const place = $derived(form && (form.here ? programOf(form.chat ? form.provider : choice.provider) : programOf(pickedIn(form)?.provider)));
	const modes = $derived(modesOf(place));
	const mode = $derived(form && modeIn(place, form.mode));
	const kinds = $derived(Object.entries(KINDS).filter(([kind]) => (kind !== 'after' || others.length) && (kind !== 'limit' || place?.limits)));

	const pickedIn = ({ choice }) => choice ?? (able.length ? usualOf(able[0]) : null);

	function settle(change) {
		const next = { ...form, ...change };
		const program = programOf(next.here ? (next.chat ? next.provider : choice.provider) : pickedIn(next)?.provider);
		Object.assign(form, change, { mode: modeIn(program, next.mode).id, kind: next.kind === 'limit' && !program?.limits ? 'daily' : next.kind });
	}

	$effect(() => {
		if (tasks && !tasks.length && !form) form = blank();
	});

	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
	const named = ({ text }) => (text.length > 40 ? `${text.slice(0, 40).trim()}…` : text);
	const when = (task) => inWords(task.when, { by: task.by, other: named(tasks.find(({ id }) => id === task.when.task) ?? { text: '' }) });

	function local(ms) {
		return new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
	}

	function blank() {
		const soon = new Date(Date.now() + 3600_000);
		soon.setMinutes(0, 0, 0);
		return { id: null, text: words, kind: 'daily', at: '09:00', days: [...WEEK], every: 3, once: local(soon.getTime()), task: '', here: false, folder, mode: 'read', choice: choice.model ? { provider: choice.provider, model: choice.model, effort: choice.effort } : null };
	}

	const edit = (task) =>
		(form = {
			...blank(),
			...task,
			kind: task.when.kind,
			...(task.when.kind === 'daily' && { at: task.when.at, days: [...task.when.days] }),
			...(task.when.kind === 'hours' && { every: task.when.every }),
			...(task.when.kind === 'once' && { once: local(task.when.at) }),
			...(task.when.kind === 'after' && { task: task.when.task }),
			here: Boolean(task.chat),
			folder: task.folder ?? folder,
			mode: task.mode ?? 'read',
			choice: task.choice ? { ...task.choice, effort: effortIn(programOf(task.choice.provider)?.models.find(({ id }) => id === task.choice.model), task.choice.effort) ?? task.choice.effort } : blank().choice
		});

	const whenOf = ({ kind, at, days, every, once, task }) =>
		({ daily: { kind, at, days: [...days] }, hours: { kind, every }, once: { kind, at: new Date(once).getTime() }, after: { kind, task: task || others[0]?.id }, limit: { kind } })[kind];

	async function act(what, method, body) {
		if (busy) return;
		problem = '';
		busy = what;
		try {
			tasks = known = await ask(method, body);
			lookAround();
			return true;
		} catch (cause) {
			problem = cause.message;
		} finally {
			busy = '';
		}
	}

	async function save(event) {
		event.preventDefault();
		const { id, text, here, chat: before, folder } = form;
		const goes = here ? { chat: before ?? chat.id } : { folder, mode: mode.id, choice: pickedIn(form) };
		if (await act('save', 'PUT', { id, text, when: whenOf(form), ...goes })) form = null;
	}

	async function look() {
		const said = await ask().catch(() => null);
		if (said && !busy) tasks = known = said;
	}

	onMount(() => {
		look();
		const timer = setInterval(look, EVERY);
		return () => clearInterval(timer);
	});
</script>

<div class="flex min-h-0 flex-1 flex-col">
	{#if !tasks && !form}
		<p class="px-3 py-2 text-soft">Looking…</p>
	{:else if form}
		<form class="flex min-h-0 flex-1 flex-col" onsubmit={save}>
			<div class="pick-scroll min-h-0 flex-1 p-1">
				<p class="px-2 pt-1 pb-2 text-tiny text-soft">This goes out by itself, also when no page is open. This computer has to be on and awake, with carcosa running.</p>
				<div class="grid gap-2 px-2 pb-1">
					<!-- svelte-ignore a11y_autofocus -->
					<textarea class="pick-field text" bind:value={form.text} autofocus rows="3" required aria-label="Message" placeholder="Run the tests and tell me what broke"></textarea>
					<div class="flex gap-1.5">
						<select class="pick-field flex-1" bind:value={form.kind} aria-label="When">
							{#each kinds as [kind, name] (kind)}<option value={kind}>{name}</option>{/each}
						</select>
						{#if form.kind === 'daily'}<input class="pick-field flex-1" type="time" required bind:value={form.at} aria-label="Time" />
						{:else if form.kind === 'hours'}<input class="pick-field flex-1" type="number" min="1" max="168" required bind:value={form.every} aria-label="Hours in between" />
						{:else if form.kind === 'once'}<input class="pick-field flex-1" type="datetime-local" required bind:value={form.once} aria-label="Day and time" />
						{:else if form.kind === 'after'}
							<select class="pick-field flex-1" value={form.task || others[0]?.id} onchange={(event) => (form.task = event.currentTarget.value)} aria-label="After which one">
								{#each others as task (task.id)}<option value={task.id}>{named(task)}</option>{/each}
							</select>
						{/if}
					</div>
					{#if form.kind === 'daily'}
						<div class="flex gap-1" role="group" aria-label="Days">
							{#each WEEK as day (day)}
								<button type="button" class={['pick-choice day', form.days.includes(day) && 'on']} aria-pressed={form.days.includes(day)} onclick={() => (form.days = form.days.includes(day) ? form.days.filter((other) => other !== day) : [...form.days, day])}>{DAYS[day]}</button>
							{/each}
						</div>
					{/if}
					{#if chat || form.chat}
						<div class="flex gap-1.5" role="radiogroup" aria-label="Where">
							<button type="button" role="radio" aria-checked={!form.here} class={['pick-choice flex-1', !form.here && 'on']} onclick={() => settle({ here: false })}>New chat each time</button>
							<button type="button" role="radio" aria-checked={form.here} class={['pick-choice flex-1', form.here && 'on']} onclick={() => settle({ here: true })}>{form.chat ? 'In its chat' : 'In this chat'}</button>
						</div>
					{/if}
					{#if form.here}
						<p class="text-tiny text-soft">With this chat’s model and folder. {place?.works ? 'It may do what the chat allows.' : modes[0].alone}</p>
					{:else}
						{#if able.length}
							<div class="flex gap-1.5"><ModelSelect programs={able} bind:value={() => pickedIn(form), (next) => settle({ choice: next })} {effortName} /></div>
						{:else}<p class="text-soft">Switch on an agent or a model first, under Agents and models.</p>{/if}
						{#if modes.length > 1}
							<div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="What it may do">
								{#each modes as { id, name } (id)}
									<button type="button" role="radio" aria-checked={mode.id === id} class={['pick-choice mode', mode.id === id && (id === 'full' ? 'full' : 'on')]} onclick={() => (form.mode = id)}>{name}</button>
								{/each}
							</div>
						{:else}
							<p class="flex items-center gap-1.5 px-1 pt-1"><Icon name={mode.icon} size={14} />{mode.name}</p>
						{/if}
						<p class={['text-tiny', mode.id === 'full' ? 'text-danger' : 'text-soft']}>
							{mode.alone}
						</p>
						<p class="truncate text-tiny text-soft" title={form.folder}>In {short(form.folder)}</p>
					{/if}
				</div>
			</div>
			<div class="pick-foot">
				<div class="flex items-center gap-1.5 p-1">
					<p class="min-w-0 flex-1 px-1 text-danger" role={problem ? 'alert' : null}>{problem}</p>
					{#if tasks?.length}<button type="button" class="pick-choice" onclick={() => ([form, problem] = [null, ''])}>Cancel</button>{/if}
					<button type="submit" class="pick-choice go" disabled={!!busy || !form.text.trim() || (form.kind === 'daily' && !form.days.length) || (!form.here && !able.length)}>{busy ? 'Saving…' : 'Save'}</button>
				</div>
			</div>
		</form>
	{:else}
		<div class="pick-scroll min-h-0 flex-1 p-1">
			{#if problem}<p class="px-2 py-1 text-danger" role="alert">{problem}</p>{/if}
			<ul class="grid gap-1.5 p-1">
				{#each tasks as task (task.id)}
					{const { last } = $derived(task)}
					<li class={['card', !task.on && 'off']}>
						<div class="flex items-start gap-2">
							<button type="button" class="words min-w-0 flex-1 text-left" title="Change it" onclick={() => edit(task)}>{task.text}</button>
							<button type="button" role="switch" aria-checked={task.on} aria-label="On" class="switch" onclick={() => act(`flip ${task.id}`, 'POST', { id: task.id, on: !task.on })}><span class="pick-switch" aria-hidden="true"></span></button>
						</div>
						<p class="mt-0.5 text-tiny text-soft">
							{when(task)}{#if task.on && task.next && ['hours', 'limit'].includes(task.when.kind)}. Next: {atTime(task.next)}{/if}
							· {task.chat ? 'in its chat' : `${task.by}, ${modeIn(programOf(task.provider), task.mode).name.toLowerCase()}`}
						</p>
						<div class="mt-1.5 flex items-center gap-1.5">
							{#if last}
								<span class={['min-w-0 flex-1 truncate text-tiny', ['failed', 'waiting'].includes(last.state) ? 'text-danger' : 'text-soft']} title={last.problem}>{atTime(last.at)}: {last.problem || SAYS[last.state]}</span>
								{#if last.chat}<button type="button" class="pick-choice" onclick={() => onopen(last.chat)}>{last.state === 'waiting' ? 'Answer' : 'Open'}</button>{/if}
							{:else}<span class="min-w-0 flex-1 text-tiny text-soft">Hasn’t run yet</span>{/if}
							<button type="button" class="pick-choice" disabled={!!busy || ['running', 'waiting'].includes(last?.state)} onclick={() => act(`go ${task.id}`, 'POST', { id: task.id })}>Run now</button>
							<button type="button" class="pick-choice small" aria-label="Remove" title="Remove" disabled={!!busy} onclick={() => act(`remove ${task.id}`, 'DELETE', { id: task.id })}><Icon name="close" size={12} /></button>
						</div>
					</li>
				{/each}
			</ul>
		</div>
		<div class="pick-foot"><button type="button" class="pick-row new" onclick={() => ([form, problem] = [blank(), ''])}>Add another…</button></div>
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
	.card.off .words {
		color: var(--color-soft);
	}
	.words {
		display: -webkit-box;
		overflow: hidden;
		overflow-wrap: anywhere;
		cursor: pointer;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}
	.switch {
		position: relative;
		padding: 3px 0;
		border-radius: 8px;
		cursor: pointer;
	}
	.switch::before {
		content: '';
		position: absolute;
		inset: -10px;
	}
	.words:focus-visible,
	.switch:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.text {
		height: auto;
		padding-block: 6px;
		resize: none;
	}
	.small {
		padding: 0 8px;
	}
	.day {
		min-width: 0;
		flex: 1;
		padding: 0;
		font-size: var(--text-tiny);
	}
	.mode {
		flex: 1 1 auto;
		padding: 0 8px;
		white-space: nowrap;
		font-size: var(--text-small);
	}
	@media (width <= 640px) {
		.mode {
			flex-basis: 40%;
		}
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
