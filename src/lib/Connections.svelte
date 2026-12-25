<script module>
	const known = {}; // folder → program → what it last said, to have something to show at once
</script>

<script>
	import { onMount, tick, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import Glide from './Glide.svelte';
	import ProviderLogo from './ProviderLogo.svelte';
	import './menu.css';

	// The MCP servers and plugins that Codex and Claude have on this computer, in the chat's folder, each with
	// a switch. A server is switched for the chats here, which use it unless they're read only. Chats have no use
	// for plugins, so those are switched in the program itself. It scrolls inside the menu around it.
	let { folder } = $props();

	const PROGRAMS = [
		{ id: 'codex', name: 'Codex' },
		{ id: 'claude', name: 'Claude' }
	];
	const KINDS = [
		{ id: 'servers', name: 'MCP servers', note: 'Set for chats here only. “Read only” ones use none.' },
		{ id: 'plugins', name: 'Plugins', note: 'Set in Codex and Claude themselves. Chats here use none.' }
	];
	// What's worth saying about one that's on. A state that isn't here is in the program's own words.
	const STATES = { on: {}, connected: {}, 'sign-in': { says: 'Needs sign-in' }, approval: { says: 'Needs approval' }, failed: { says: 'Not answering', bad: true } };
	const TIMING = { duration: 220, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' };

	let found = $state.raw(untrack(() => known[folder]) ?? {}); // program → { servers, plugins }, { state: 'missing' } or { problem }
	let kind = $state(KINDS[0].id);
	let problem = $state('');
	let byKeys = $state(false);
	let list = $state();
	const switched = new SvelteMap(); // what they've switched since it opened: key → on
	let last = Promise.resolve(); // the last switch, so that they arrive in order

	const keyOf = (...parts) => parts.join('\n');
	const programs = $derived(
		PROGRAMS.map((program) => {
			const { state, problem, [kind]: all = [] } = found[program.id] ?? {};
			const rows = all.map((entry) => {
				const key = keyOf(program.id, kind, entry.id);
				const on = switched.get(key) ?? entry.on;
				const fixed = entry.state === 'off'; // it's off somewhere this chat has no say
				const { says = '', bad = false } = fixed ? { says: kind === 'plugins' ? 'Off in your account' : `Off in ${program.name}` } : on ? (STATES[entry.state] ?? { says: entry.state }) : {};
				return { ...entry, about: entry.about === entry.name ? '' : entry.about, key, on, fixed, says, bad };
			});
			return { ...program, asked: program.id in found, missing: state === 'missing', problem, rows: rows.sort((a, b) => a.name.localeCompare(b.name)) };
		})
	);

	// The menu grows and shrinks with what's in it.
	let growing;
	async function change(what) {
		const before = list?.offsetHeight;
		what();
		await tick();
		growing?.cancel(); // from where it had got to
		const after = list?.offsetHeight;
		if (!before || !after || before === after || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const at = (height) => ({ height: `${height}px`, overflow: 'hidden' });
		growing = list.animate([at(before), at(after)], TIMING);
	}

	async function ask(provider) {
		const response = await request('POST', { provider, folder });
		const said = await response?.json().catch(() => null);
		change(() => (found = { ...found, [provider]: response?.ok ? said : { problem: said?.message ?? 'The chat server didn’t answer.' } }));
		if (response?.ok) known[folder] = { ...known[folder], [provider]: said };
	}

	const request = (method, body) =>
		fetch('/api/connections', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);

	function flip(program, { key, id, name, on: was }) {
		const on = !was;
		const which = kind;
		problem = '';
		switched.set(key, on);
		last = last.then(async () => {
			const response = await request('PUT', { provider: program.id, folder, kind: which, id, on });
			if (response?.ok) {
				// It's the same in every folder, but only this one is asked again.
				for (const at of Object.keys(known)) if (at !== String(folder)) delete known[at];
				const now = known[folder]?.[program.id];
				if (now) known[folder][program.id] = { ...now, [which]: now[which].map((entry) => (entry.id === id ? { ...entry, on } : entry)) };
				return;
			}
			if (switched.get(key) === on) switched.set(key, was);
			problem = `Couldn’t switch ${name} ${on ? 'on' : 'off'}. The server’s terminal has the details.`;
		});
	}

	// Up and down go along the switches, left and right between the two lists.
	function onkeydown(event) {
		byKeys = true;
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		const side = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (!step && !side) return;
		event.preventDefault();
		if (side) {
			const next = KINDS[KINDS.findIndex(({ id }) => id === kind) + side];
			return next && show(next.id, true);
		}
		const rows = [...list.querySelectorAll('.pick-row:enabled')];
		const at = rows.indexOf(document.activeElement);
		rows.at(at < 0 ? (step > 0 ? 0 : -1) : (at + step) % rows.length)?.focus();
	}

	let tabs = $state();
	async function show(id, focus) {
		if (id !== kind) {
			await change(() => (kind = id));
			list.scrollTop = 0;
		}
		if (focus) tabs.querySelector('[aria-selected=true]').focus();
	}

	onMount(() => PROGRAMS.forEach(({ id }) => ask(id)));
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['@container flex max-h-[inherit] flex-col', byKeys && 'keys']} {onkeydown} onpointermove={() => (byKeys = false)}>
	<div bind:this={list} data-rows id="connections" role="tabpanel" aria-label={KINDS.find(({ id }) => id === kind).name} class="pick-scroll relative isolate min-h-0 p-1">
		<Glide rests={[':focus-visible']} />
		<p class={['px-2 pt-1 text-[11px] leading-4', problem ? 'text-danger' : 'text-soft']} role={problem ? 'alert' : null}>
			{problem || KINDS.find(({ id }) => id === kind).note}
		</p>
		{#each programs as program (program.id)}
			<section aria-label={program.name} aria-busy={!program.asked}>
				<h2 class="flex h-[26px] items-center gap-2 px-2 pt-1 text-soft"><ProviderLogo id={program.id} size={13} />{program.name}</h2>
				{#each program.rows as row (row.key)}
					<button
						type="button"
						role="switch"
						aria-checked={row.on}
						aria-label={row.says ? `${row.name}. ${row.says}` : row.name}
						title={row.about || null}
						disabled={row.fixed}
						class="pick-row row"
						onclick={() => flip(program, row)}
					>
						<span class={['name truncate', !row.on && 'text-soft']}>{row.name}</span>
						<span class="about min-w-0 flex-1 truncate text-soft">{row.about}</span>
						{#if row.says}<span class={['shrink-0 text-[11px]', row.bad ? 'text-danger' : 'text-soft']}>{row.says}</span>{/if}
						{#if !row.fixed}<span class="switch" aria-hidden="true"></span>{/if}
					</button>
				{:else}
					<p class={['flex min-h-[26px] items-center px-2', program.problem ? 'text-danger' : 'text-soft']}>
						{program.problem ?? (!program.asked ? `Asking ${program.name}…` : program.missing ? 'Not installed' : 'None')}
					</p>
				{/each}
			</section>
		{/each}
	</div>
	<div bind:this={tabs} role="tablist" aria-label="What to show" class="foot">
		<Glide rows="button" />
		{#each KINDS as { id, name } (id)}
			<button type="button" role="tab" aria-selected={id === kind} aria-controls="connections" tabindex={id === kind ? 0 : -1} class={['tab', id !== kind && 'text-soft']} onclick={() => show(id)}>{name}</button>
		{/each}
	</div>
</div>

<style>
	.row {
		width: 100%;
		gap: 12px;
	}
	.row:disabled {
		cursor: default;
	}
	.name {
		flex: none;
		width: 150px;
	}
	/* No room for two columns. */
	@container (max-width: 399px) {
		.name {
			width: auto;
			min-width: 0;
			flex: 1;
		}
		.about {
			display: none;
		}
	}
	.switch {
		position: relative;
		flex: none;
		width: 22px;
		height: 13px;
		border-radius: 7px;
		background: color-mix(in srgb, var(--color-soft) 38%, transparent);
		transition: background-color 180ms;
	}
	.switch::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 2px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--color-field);
		transition: translate 180ms cubic-bezier(0.2, 0.7, 0.3, 1);
	}
	[aria-checked='true'] > .switch {
		background: var(--color-bloom);
	}
	[aria-checked='true'] > .switch::after {
		translate: 9px;
	}
	.foot {
		position: relative;
		isolation: isolate;
		display: flex;
		flex: none;
		padding: 4px;
		border-top: 1px solid var(--color-line);
	}
	.tab {
		flex: 1;
		height: 28px;
		border-radius: 8px;
		transition: color 180ms;
		cursor: pointer;
	}
	.tab:focus {
		outline: none;
	}
	@media (pointer: coarse) {
		.tab {
			height: 44px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.switch,
		.switch::after,
		.tab {
			transition: none;
		}
	}
</style>
