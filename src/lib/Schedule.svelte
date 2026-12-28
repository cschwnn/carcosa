<script>
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { around, arrive, elsewhere, fit, leave, takeOver } from './panel.js';
	import { clockOf, cronRuns, dayTime, fieldWords, inWords, isWhen, taskName } from './when.js';
	import { prepare } from './settings/Autopilot.svelte';
	import './menu.css';

	// When a prompt goes out, as a cron expression, next to the model and the effort. `when` is as in when.js. One from before there
	// was only cron stays as it is until an expression is written over it. `here` says whether it goes to the chat called `target`.
	let { when: given = $bindable(), here: goes = $bindable(), target, program, within, badge, news, tasks = 0, onlist, onstart, onnow, ondone, timeZone } = $props();

	const FIELDS = ['minute', 'hour', 'day', 'month', 'weekday'];
	const SIGNS = [['*', 'every'], ['*/15', 'every 15th'], ['1-5', 'from 1 to 5'], ['1,15', '1 and 15']];
	const PLACE = 5; // in the sentence, after the mode

	let open = $state(false);
	let up = $state(false);
	let room = $state(null);
	let top = $state(null);
	let now = $state(Date.now());
	let other = $state.raw(null); // the prompt that this one follows, in an old schedule
	let root = $state();
	let panel = $state();

	let typed = $state.raw(null);
	let there = $state(true);

	const when = $derived(given ?? typed);
	const here = $derived(given ? goes : there);
	const cron = $derived(when?.kind === 'cron');
	const runs = $derived(cron ? cronRuns(when.expression, now, when.once ? 1 : 3, timeZone) : []);
	const valid = $derived(!when || (cron ? runs.length > 0 : isWhen(when) && (when.kind !== 'limit' || Boolean(program?.limits)))); // not every program has limits
	const summary = $derived(!when ? 'Now' : valid ? inWords(when, { timeZone, by: program?.name, other: other && taskName(other) }) : 'No schedule yet');
	const word = $derived(given ? summary[0].toLowerCase() + summary.slice(1) : 'now');
	const written = $derived(cron ? fieldWords(when.expression) : []);
	export const ready = () => valid;

	$effect(() => {
		const { kind, task } = when ?? {};
		if (kind === 'after') prepare().then((tasks) => (other = tasks?.find(({ id }) => id === task) ?? null));
	});
	$effect(() => {
		if (!open) return;
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 10_000);
		return () => clearInterval(timer);
	});

	$effect(() => {
		if (!open) return;
		const sizes = new ResizeObserver(() => requestAnimationFrame(refit));
		sizes.observe(root.closest('form'));
		return () => sizes.disconnect();
	});

	function refit() {
		if (!open || !panel || top !== null) return;
		const { above, below } = around(root, within);
		const most = up ? above : below;
		room = panel.scrollHeight > most ? most : null;
	}

	function set(next) {
		if (given) return (given = next);
		typed = next.expression.trim() ? next : null;
		if (typed && isWhen(typed)) onstart({ when: typed, here: Boolean(target) && there });
	}
	const write = (expression) => set({ kind: 'cron', expression, ...(when?.once && { once: true }) });
	const place = (to) => (given ? (goes = to) : (there = to));

	function rightAway() {
		typed = null;
		open = false;
		if (given) onnow();
		else ondone();
	}

	async function toggle() {
		if (open) return close();
		await show();
	}

	export async function show() {
		const space = around(root, within);
		const was = takeOver();
		typed = null;
		open = true;
		room = top = null;
		await tick();
		({ up, room } = fit(panel.offsetHeight, space, was));
		// In a short window the keyboard can leave just a sliver on either side of the prompt.
		if (room !== null && room < 210) {
			const frame = within.getBoundingClientRect();
			const field = root.closest('form').getBoundingClientRect();
			room = frame.height - 24;
			top = frame.top - field.top + Math.max(12, (frame.height - panel.offsetHeight) / 2);
		}
		await tick();
		panel.querySelector('input').focus({ preventScroll: true });
		arrive({ box: panel, place: PLACE, up, align: 'flex-start', shut: () => (open = false) });
	}

	function close() {
		open = false;
		ondone();
	}

	function onkeydown(event) {
		if (event.key === 'Escape' || (event.key === 'Enter' && !event.target.matches('button'))) {
			event.preventDefault(); // Enter would save the prompt
			event.stopPropagation();
			if (event.key === 'Escape' || valid) close();
		}
	}
</script>

<svelte:window
	onresize={() => (open = false)}
	onpointerdown={(event) => {
		if (elsewhere(event, root)) open = false;
	}}
/>

<!-- Not positioned, so the panel lines up with the message box. -->
<div bind:this={root} class="contents">
	<button data-panel type="button" class={['pick-word', given && !valid && 'invalid']} aria-label="When it goes out: {word}{news ? `. Autopilot: ${news}` : ''}" aria-haspopup="dialog" aria-expanded={open} title={news ? `Autopilot: ${news}` : 'When it goes out'} onclick={toggle}>{word}</button>{#if badge}<span class={['state mark', badge]}></span>{/if}
	{#if open}
		<div
			bind:this={panel}
			role="dialog"
			tabindex="-1"
			aria-label="Schedule"
			class={['pick-menu panel paged schedule', up ? 'up' : 'down']}
			style:max-height={room && `${room}px`}
			style:top={top === null ? null : `${top}px`}
			style:bottom={top === null ? null : 'auto'}
			{onkeydown}
			onfocusout={(event) => {
				if (elsewhere(event, root)) open = false;
			}}
			out:leave|global
		>
			<div class="pick-page">
				<div class="grid grid-cols-1 gap-2 p-1">
					<div class="flex items-start gap-2">
						<div class="min-w-0 flex-1 px-1" aria-live="polite" id="cron-means">
							<p class={['font-medium', !valid && 'text-danger']}>{valid ? summary : 'This isn’t a schedule yet'}</p>
							<p class="text-tiny text-soft">
								{#if !when}It goes out as soon as you send it. For later, write a schedule: <code>0 9 * * 1-5</code> is every weekday at 9:00.
								{:else if !valid}It takes five fields, and a date that comes. <code>0 9 * * 1-5</code> is every weekday at 9:00.
								{:else if !cron}Set up before there was only cron. It stays that way until you write an expression.
								{:else}Next: {runs.map((at) => dayTime(at, timeZone, now)).join(', then ')}{clockOf(timeZone)}.{/if}
							</p>
						</div>
						{#if when && onnow}<button type="button" class="pick-choice" onclick={rightAway}>Now</button>{/if}
					</div>
	
					<input
						class="pick-field expression"
						aria-label="Cron expression: minute, hour, day of the month, month, day of the week"
						aria-describedby="cron-means"
						aria-invalid={!valid}
						autocomplete="off"
						autocapitalize="off"
						spellcheck="false"
						maxlength="256"
						placeholder="0 9 * * 1-5"
						value={cron ? when.expression : ''}
						oninput={(event) => write(event.currentTarget.value)}
					/>
					<dl class="fields" aria-hidden="true">
						{#each FIELDS as name, i (name)}
							<div><dd class={['field', !written[i] && 'text-soft']}>{written[i] || '–'}</dd><dt class="text-tiny text-soft">{name}</dt></div>
						{/each}
					</dl>
					<p class="flex flex-wrap gap-x-3 px-1 text-tiny text-soft">
						{#each SIGNS as [sign, means] (sign)}<span class="whitespace-nowrap"><code class="text-ink">{sign}</code> {means}</span>{/each}
						<span class="whitespace-nowrap">Sunday is <code class="text-ink">0</code></span>
					</p>
	
					<div class="flex flex-wrap items-center gap-1.5">
						{#if target}
							<div class="flex gap-1.5" role="group" aria-label="Where">
								<button type="button" class="pick-choice" aria-pressed={!here} onclick={() => place(false)}>New chat each time</button>
								<button type="button" class="pick-choice" aria-pressed={here} onclick={() => place(true)}>{target}</button>
							</div>
						{/if}
						<button type="button" role="switch" aria-checked={cron && when.once === true} disabled={!cron} class="once" onclick={() => set({ kind: 'cron', expression: when.expression, ...(!when.once && { once: true }) })}>
							Only once <span class="pick-switch" aria-hidden="true"></span>
						</button>
						<button type="button" class="pick-choice go ml-auto" disabled={!valid} onclick={close}>Done</button>
					</div>
					{#if when}<p class="px-1 text-tiny text-soft">This computer has to be awake then, with Carcosa running.</p>{/if}
				</div>
				{#if tasks}
					<div class="sticky -bottom-1 -mx-1 -mb-1 border-t border-line bg-field p-1">
						<button type="button" class="pick-row scheduled" onclick={onlist}>
							<span class="text-soft"><Icon name="calendar" size={15} /></span>
							<span class="flex-1">Autopilot</span>
							{#if badge}<span class={['state', badge]} title={news}></span>{/if}
							<span class="text-soft">{tasks}</span>
							<span class="text-soft"><Icon name="more" size={13} /></span>
						</button>
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.mark {
		display: inline-block;
		margin-left: 4px;
		vertical-align: 7px;
	}
	.scheduled {
		width: 100%;
		gap: 10px;
	}
	.scheduled:hover,
	.scheduled:focus-visible {
		background: var(--color-line);
	}
	.invalid {
		color: var(--color-danger);
	}
	.schedule {
		overflow-y: auto;
		scrollbar-width: none;
	}
	.expression {
		height: 36px;
		font-family: var(--font-mono);
		font-variant-ligatures: none;
		font-size: var(--text-main);
	}
	.fields {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 4px;
		text-align: center;
	}
	.fields > div {
		display: flex;
		min-width: 0;
		flex-direction: column;
		justify-content: flex-end;
	}
	.field {
		overflow-wrap: anywhere;
		line-height: 1.35;
	}
	.once {
		display: flex;
		height: 28px;
		align-items: center;
		gap: 8px;
		padding: 0 8px;
		border-radius: 8px;
		cursor: pointer;
	}
	.once:disabled {
		cursor: default;
		opacity: 0.4;
	}
	.once:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.pick-choice[aria-pressed='true'] {
		background: var(--color-ink);
		color: var(--color-field);
	}
	@media (pointer: coarse) {
		.expression,
		.once {
			height: 44px;
		}
	}
</style>
