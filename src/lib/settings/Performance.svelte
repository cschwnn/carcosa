<script module>
	import { ahead } from '../ahead.svelte.js';

	const performance = ahead();
</script>

<script>
	import { onMount } from 'svelte';
	import Glide from '../Glide.svelte';
	import Loading from '../Loading.svelte';
	import ProviderLogo from '../ProviderLogo.svelte';
	import { asJson } from '../browser.js';
	import { minute } from '../clock.svelte.js';
	import { dayTime, timeLeft } from '../when.js';
	import { modeName } from './modes.js';
	import { MINUTES, memoryText, minutesText } from './performance.js';
	import '../menu.css';

	let { programs, reload } = $props();

	const EVERY = 3000;
	let doing = $state('');
	let problem = $state('');

	const now = $derived(performance.now);
	const agents = $derived(now?.agents ?? []);
	const idle = $derived(agents.filter(({ state }) => state === 'idle'));
	const total = $derived(agents.reduce((sum, { memory }) => sum + memory, 0));
	const nameOf = (id) => programs.find((program) => program.id === id)?.name ?? id;
	const modeOf = (id) => modeName(id) ?? (id === 'friend' ? 'For a friend' : '');
	const says = ({ state, until }) => (state === 'working' ? 'Working' : state === 'background' ? 'Runs something' : until ? `Idle, ends ${timeLeft(until, minute())}` : 'Idle');

	async function ask(method, body) {
		const response = await fetch('/api/performance', method && asJson(method, body)).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
		return said;
	}
	const look = () => document.hidden || performance.look(ask);

	async function set(change) {
		problem = '';
		const next = { unload: now.unload, minutes: now.minutes, ...change };
		await performance.do((all) => ({ ...all, ...next }), () => ask('PUT', next)).catch((cause) => (problem = cause.message));
	}

	async function act(does) {
		if (doing) return;
		problem = '';
		doing = does;
		try {
			await performance.do((all) => all, () => ask('POST', { does }));
			if (does === 'ask') {
				await reload();
				await performance.look(ask);
			}
		} catch (cause) {
			problem = cause.message;
		}
		doing = '';
	}

	onMount(() => {
		look();
		const timer = setInterval(look, EVERY);
		return () => clearInterval(timer);
	});
</script>

<div class="flex min-h-0 flex-1 flex-col">
	{#if !now}
		<Loading what="performance" problem={performance.problem} />
	{:else}
		<div class="pick-scroll relative isolate min-h-0 flex-1 p-1">
			<Glide rests={[':focus-visible']} />
			{#if problem}<p class="px-2 pt-1 pb-1 text-tiny text-danger" role="alert">{problem}</p>{/if}
			<button type="button" role="switch" aria-checked={now.unload} class="pick-row row" onclick={() => set({ unload: !now.unload })}>
				<span class="min-w-0 flex-1 truncate">End idle agents</span>
				<span class="pick-switch" aria-hidden="true"></span>
			</button>
			<p class="px-2 pb-1 text-tiny text-soft">They start again with your next message, and chats go on where they were.</p>
			{#if now.unload}
				<div class="px-2 pt-1 pb-2">
					<p id="after" class="pb-1.5">After</p>
					<div class="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="after">
						{#each MINUTES as minutes (minutes)}
							<button type="button" role="radio" aria-checked={now.minutes === minutes} class={['pick-choice', now.minutes === minutes && 'go']} onclick={() => set({ minutes })}>{minutesText(minutes)}</button>
						{/each}
					</div>
				</div>
			{/if}

			<section aria-label="Running">
				<h2 class="flex px-2 pt-2 pb-1 text-tiny text-soft"><span class="flex-1">Running</span><span>{memoryText(now.own + total)}</span></h2>
				<div class="line"><span class="min-w-0 flex-1 truncate">carcosa</span><span class="text-tiny text-soft">{memoryText(now.own)}</span></div>
				{#each agents as agent (agent.id)}
					<div class="line">
						<ProviderLogo id={agent.agent} />
						<span class="shrink-0">{nameOf(agent.agent)}</span>
						<span class="min-w-0 flex-1 truncate text-soft">{modeOf(agent.mode)}</span>
						<span class="shrink-0 text-tiny text-soft">{says(agent)}</span>
						<span class="size text-tiny text-soft">{memoryText(agent.memory)}</span>
					</div>
				{:else}
					<p class="px-2 py-1.5 text-soft">No agents are running.</p>
				{/each}
			</section>

			<section aria-label="What agents said">
				<h2 class="px-2 pt-2 pb-1 text-tiny text-soft">Sign-in, models, tools and limits</h2>
				<div class="line">
					<span class="min-w-0 flex-1 truncate text-soft">{now.asked ? `Kept from ${dayTime(now.asked, undefined, minute())}` : 'Nothing kept yet'}</span>
					<button type="button" class="pick-choice" disabled={Boolean(doing)} onclick={() => act('ask')}>{doing === 'ask' ? 'Checking…' : 'Check again'}</button>
				</div>
			</section>
		</div>
		<div class="pick-foot">
			<button type="button" class="pick-row row free" disabled={Boolean(doing) || !idle.length} onclick={() => act('free')}>{doing === 'free' ? 'Freeing memory…' : 'Free memory from idle agents'}</button>
		</div>
	{/if}
</div>

<style>
	.row {
		width: 100%;
	}
	.free:enabled:hover {
		background: var(--color-line);
	}
	.free:disabled {
		cursor: default;
		opacity: 0.4;
	}
	.line {
		display: flex;
		min-width: 0;
		min-height: var(--button);
		align-items: center;
		gap: 9px;
		padding: 0 8px;
	}
	.size {
		flex: none;
		min-width: 52px;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.pick-row:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
</style>
