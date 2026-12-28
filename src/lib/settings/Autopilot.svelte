<script module>
	import { ahead } from '../ahead.svelte.js';
	import { asJson } from '../browser.js';

	const kept = ahead();

	async function ask(method, body) {
		const response = await fetch('/api/autopilot', method && asJson(method, body)).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
		return said;
	}

	const same = (all) => all;

	export const prepare = () => kept.look(ask);
	export const schedule = (body) => kept.do(same, () => ask('PUT', body));
	export const whenFree = (chat) => schedule({ text: 'Go on where you left off.', when: { kind: 'limit' }, chat });
</script>

<script>
	import { onMount } from 'svelte';
	import Icon from '../Icon.svelte';
	import Loading from '../Loading.svelte';
	import { modeIn } from './abilities.js';
	import { clockOf, dayTime, inWords, taskName, timeLeft } from '../when.js';
	import { minute } from '../clock.svelte.js';
	import { look as lookAround } from '../background.svelte.js';
	import '../menu.css';

	let { programs, onopen, oncompose, timeZone } = $props();

	const EVERY = 3000;
	const SAYS = { running: 'Working on it', waiting: 'Needs your go-ahead', done: 'Done', stopped: 'Stopped', failed: 'Didn’t work', gone: 'Its chat was deleted' };

	const tasks = $derived(kept.now);
	let problem = $state('');
	let busy = $state('');
	const programOf = (id) => programs.find((program) => program.id === id);
	const upper = (words) => words[0].toUpperCase() + words.slice(1);
	const when = (task) => inWords(task.when, { timeZone, by: task.by, other: taskName(tasks.find(({ id }) => id === task.when.task) ?? { text: '' }) });

	async function act(guess, method, body) {
		problem = '';
		try {
			await kept.do(guess, () => ask(method, body));
			lookAround();
		} catch (cause) {
			problem = cause.message;
		}
	}

	const flip = ({ id, on }) => act((all) => all.map((task) => (task.id === id ? { ...task, on: !on } : task)), 'POST', { id, on: !on });
	const remove = ({ id }) => act((all) => all.filter((task) => task.id !== id), 'DELETE', { id });

	async function go({ id }) {
		if (busy) return;
		busy = id;
		await act(same, 'POST', { id });
		busy = '';
	}

	onMount(() => {
		prepare();
		const timer = setInterval(prepare, EVERY);
		return () => clearInterval(timer);
	});
</script>

<div class="flex min-h-0 flex-1 flex-col">
	{#if !tasks}
		<Loading what="prompts" problem={kept.problem} />
	{:else}
		<div class="pick-scroll min-h-0 flex-1 p-1">
			{#if problem}<p class="px-2 py-1 text-danger" role="alert">{problem}</p>{/if}
			<ul class="grid gap-1.5 p-1">
				{#each tasks as task (task.id)}
					{const { last } = $derived(task)}
					<li class={['card', !task.on && 'off']}>
						<div class="flex items-start gap-2">
							<button type="button" class="words min-w-0 flex-1 text-left" title="Change it" onclick={() => oncompose(task)}>{task.text}</button>
							<button type="button" role="switch" aria-checked={task.on} aria-label="On" class="switch" onclick={() => flip(task)}><span class="pick-switch" aria-hidden="true"></span></button>
						</div>
						<p class="mt-0.5 text-tiny text-soft [overflow-wrap:anywhere]">
							{when(task)}{#if task.on && task.next && ['cron', 'daily', 'hours', 'limit'].includes(task.when.kind)}. Next: {dayTime(task.next, timeZone)}{clockOf(timeZone)}{#if task.when.kind === 'limit'}, {timeLeft(task.next, minute())}{/if}{/if}
							· {task.chat ? 'in its chat' : `${task.by}, ${modeIn(programOf(task.provider), task.mode).name.toLowerCase()}`}
						</p>
						<div class="mt-1.5 flex items-center gap-1.5">
							{#if last}
								<span class={['min-w-0 flex-1 truncate text-tiny', ['failed', 'waiting'].includes(last.state) ? 'text-danger' : 'text-soft']} title={last.problem}>{upper(dayTime(last.at, timeZone))}: {last.problem || SAYS[last.state]}</span>
								{#if last.chat}<button type="button" class="pick-choice" onclick={() => onopen(last.chat)}>{last.state === 'waiting' ? 'Answer' : 'Open'}</button>{/if}
							{:else}<span class="min-w-0 flex-1 text-tiny text-soft">Hasn’t run yet</span>{/if}
							<button type="button" class="pick-choice" disabled={!!busy || ['running', 'waiting'].includes(last?.state)} onclick={() => go(task)}>{busy === task.id ? 'Starting…' : 'Run now'}</button>
							<button type="button" class="pick-choice small" aria-label="Remove" title="Remove" onclick={() => remove(task)}><Icon name="close" size={12} /></button>
						</div>
					</li>
				{/each}
			</ul>
		</div>
		<div class="pick-foot"><button type="button" class="pick-row new" onclick={() => oncompose()}>New prompt…</button></div>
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
		display: flex;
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
	.small {
		padding: 0 8px;
	}
	.new {
		width: 100%;
	}
	.new:hover {
		background: var(--color-line);
	}
</style>
