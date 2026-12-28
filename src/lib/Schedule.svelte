<script>
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { around, arrive, elsewhere, fit, leave, takeOver } from './panel.js';
	import { cronRuns, cronTime, DAYS, inWords, isWhen, taskName } from './when.js';
	import { prepare } from './settings/Autopilot.svelte';
	import './menu.css';

	let { when = $bindable(), here = $bindable(), target, id, program, within, ondone, timeZone } = $props();

	const kinds = { daily: 'On set days', hours: 'Every few hours', cron: 'Cron', once: 'Once', after: 'After another prompt', limit: 'When the limit resets' };
	const week = [1, 2, 3, 4, 5, 6, 0];
	let others = $state.raw([]);
	let open = $state(false);
	let up = $state(false);
	let room = $state(null);
	let top = $state(null);
	let root, panel = $state();

	$effect(() => {
		const mine = id;
		prepare().then((tasks) => (others = (tasks ?? []).filter((task) => task.id !== mine)));
	});

	const other = $derived(others.find(({ id }) => id === when.task));
	const available = (kind) => (kind !== 'after' || others.length > 0) && (kind !== 'limit' || program?.limits);
	let now = $state(Date.now());
	$effect(() => {
		if (!open || when.kind !== 'cron') return;
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 10_000);
		return () => clearInterval(timer);
	});
	const upcoming = $derived(when.kind === 'cron' ? cronRuns(when.expression, now, 3, timeZone) : []);
	const valid = $derived(when.kind === 'cron' ? upcoming.length > 0 : isWhen(when) && available(when.kind) && (when.kind !== 'after' || !!other));
	const summary = $derived(valid ? inWords(when, { by: program?.name, other: other && taskName(other) }) : 'Choose a schedule');
	export const ready = () => valid;

	// Keep the values of the other schedules while trying them out.
	const choices = {};
	function change(kind) {
		choices[when.kind] = when;
		const soon = new Date(Date.now() + 3600_000);
		when = choices[kind] ?? {
			daily: { kind, at: '09:00', days: [...week] },
			hours: { kind, every: 3 },
			cron: { kind, expression: '0 9 * * 1-5' },
			once: { kind, at: soon.setMinutes(0, 0, 0) },
			after: { kind, task: others[0]?.id },
			limit: { kind }
		}[kind];
	}

	const local = (ms) => Number.isFinite(ms) ? new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '';

	async function toggle() {
		if (open) return close();
		const space = around(root, within);
		const was = takeOver();
		open = true;
		room = top = null;
		await tick();
		({ up, room } = fit(Math.max(220, panel.offsetHeight), space, was));
		// In a short window the keyboard can leave just a sliver on either side of the prompt.
		if (room !== null && room < 210) {
			const frame = within.getBoundingClientRect();
			const field = root.closest('form').getBoundingClientRect();
			room = frame.height - 24;
			top = frame.top - field.top + Math.max(12, (frame.height - Math.max(220, panel.offsetHeight)) / 2);
		}
		await tick();
		panel.focus({ preventScroll: true });
		arrive({ box: panel, place: 0, up, align: 'center', shut: () => (open = false) });
	}

	function close() {
		open = false;
		ondone();
	}

	function onkeydown(event) {
		if (event.key === 'Escape' || (event.key === 'Enter' && !event.target.matches('button, select'))) {
			event.preventDefault();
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

<div bind:this={root} class="min-w-0">
	<button data-panel type="button" class={['pick-trigger', !valid && 'text-danger']} aria-label="Schedule: {summary}{target ? `, ${here ? target : 'New chat'}` : ''}" aria-haspopup="dialog" aria-expanded={open} title={summary} onclick={toggle}>
		<span class="truncate">{summary}</span>
		{#if target}<span class="hidden shrink-0 @min-[440px]:inline">· {here ? target : 'New chat'}</span>{/if}
		<span class="arrow rotate-90"><Icon name="more" size={11} /></span>
	</button>
	{#if open}
		<div
			bind:this={panel}
			role="dialog"
			tabindex="-1"
			aria-label="Schedule"
			class={['pick-menu panel centered paged schedule', up ? 'up' : 'down']}
			style:max-height={room && `${room}px`}
			style:top={top === null ? null : `${top}px`}
			style:bottom={top === null ? null : 'auto'}
			{onkeydown}
			onfocusout={(event) => {
				if (elsewhere(event, root)) open = false;
			}}
			out:leave|global
		>
			<div class="pick-page grid grid-cols-1 gap-2 p-1">
				<div class="flex flex-wrap gap-1.5">
					<select class="pick-field flex-1 basis-36" value={when.kind} onchange={(event) => change(event.currentTarget.value)} aria-label="When">
						{#each Object.entries(kinds) as [kind, name] (kind)}
							{#if available(kind) || when.kind === kind}<option value={kind} disabled={!available(kind)}>{name}</option>{/if}
						{/each}
					</select>
					{#if when.kind === 'daily'}
						<input class="pick-field flex-1 basis-28" type="time" required bind:value={when.at} aria-label="Time" />
					{:else if when.kind === 'hours'}
						<label class="flex items-center gap-2 pr-2"><input class="pick-field w-20" type="number" min="1" max="168" required bind:value={when.every} aria-label="Hours in between" /> hours</label>
					{:else if when.kind === 'once'}
						<input class="pick-field flex-1 basis-48" type="datetime-local" required value={local(when.at)} oninput={(event) => (when.at = new Date(event.currentTarget.value).getTime())} aria-label="Day and time" />
					{:else if when.kind === 'after'}
						<select class="pick-field" bind:value={when.task} aria-label="After which prompt">
							{#if !other}<option disabled value={when.task}>Choose a prompt</option>{/if}
							{#each others as task (task.id)}<option value={task.id}>{taskName(task)}</option>{/each}
						</select>
					{/if}
				</div>
				{#if when.kind === 'daily'}
					<div class="flex gap-1" role="group" aria-label="Days">
						{#each week as day (day)}
							<button type="button" class="pick-choice day" aria-pressed={when.days.includes(day)} onclick={() => (when.days = when.days.includes(day) ? when.days.filter((other) => other !== day) : [...when.days, day])}>{DAYS[day]}</button>
						{/each}
					</div>
				{:else if when.kind === 'cron'}
					<label class="grid gap-1">
						<span class="px-1 text-tiny text-soft">Minute · Hour · Day of month · Month · Day of week</span>
						<input class="pick-field font-mono" aria-label="Cron expression" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="256" placeholder="0 9 * * 1-5" bind:value={when.expression} aria-invalid={!valid} aria-describedby="cron-next" />
					</label>
					<div id="cron-next" class="px-1 text-tiny text-soft" aria-live="polite">
						{#if valid}
							<p>Next runs · {timeZone}</p>
							<p class="flex flex-wrap justify-between gap-x-1 text-ink">
								{#each upcoming as at}<span>{cronTime(at, timeZone, now)}</span>{/each}
							</p>
						{:else}
							<p class="text-danger">Enter five valid fields with a future run. Try <code>0 9 * * 1-5</code> for weekdays at 09:00.</p>
						{/if}
					</div>
				{/if}
				{#if target}
					<div class="flex gap-1.5" role="group" aria-label="Where">
						<button type="button" class="pick-choice flex-1" aria-pressed={!here} onclick={() => (here = false)}>New chat each time</button>
						<button type="button" class="pick-choice flex-1" aria-pressed={here} onclick={() => (here = true)}>{target}</button>
					</div>
				{/if}
				<div class="flex items-center gap-3 px-1">
					<p class="flex-1 text-tiny text-soft">This computer needs to be awake with Carcosa running.</p>
					<button type="button" class="pick-choice go" disabled={!valid} onclick={close}>Done</button>
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	.schedule {
		width: min(390px, 100%);
		overflow-y: auto;
	}
	.day {
		min-width: 0;
		flex: 1;
		padding: 0;
		font-size: var(--text-tiny);
	}
	.pick-choice[aria-pressed='true'] {
		background: var(--color-ink);
		color: var(--color-field);
	}
</style>
