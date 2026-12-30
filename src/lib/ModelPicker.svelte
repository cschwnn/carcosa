<script>
	import { onMount, tick } from 'svelte';
	import Dropdown from './Dropdown.svelte';
	import EffortPanel from './EffortPanel.svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import { usualOf } from './ModelSelect.svelte';
	import ProviderLogo from './ProviderLogo.svelte';
	import { copyText } from './browser.js';
	import { around, arrive, elsewhere, fit, leave, takeOver } from './panel.js';
	import { changes, effortIn } from './settings/abilities.js';
	import { KEYS, read, write } from './settings/browser.js';
	import { selection } from './settings/models.js';
	import { minute } from './clock.svelte.js';
	import { isLow, limitText, startsOver } from './settings/usage.js';
	import './menu.css';

	// Who answers the next message, and how hard it thinks. Each opens as a panel along the
	// message box: the models with a column for each program on this computer, the efforts as a bar.
	// With `fixed` the model only shows, and can't be changed. `within` is the element the panels
	// have to fit in, and `ondone` puts the focus somewhere useful after a pick.
	// `own` is what the open chat goes on with, and `onpick` keeps another pick for that chat only. Without them it's about new chats.
	let { within, ondone, fixed, incognito = false, own = null, onpick = null, source = null, contender = 0, talkers = false } = $props();

	const PICKED = KEYS.models.picked;
	const KNOWN = KEYS.models.known;
	const EFFORTS = { xhigh: 'Extra high' }; // the rest read well as they are
	const TOP = 4; // models in a column, the rest go in the list behind the button by its name
	const COLUMN = 208;
	const WHY = {
		missing: 'Not installed',
		'signed-out': 'Not signed in',
		broken: 'Not responding',
		slow: 'Still starting…',
		silent: 'Not running',
		insecure: 'Needs HTTPS',
		refused: 'Wants another key',
		empty: 'Has no models yet'
	};

	let catalog = $state.raw(null); // { providers }, see server/agents/index.js
	let loading = $state(false);
	let asked = 0;
	let later;
	let limits = $state.raw({}); // program → { name, left, resets } for each limit, see `usage` in server/agents/index.js
	let last = $state.raw(null); // { provider, model, effort, fast }: what new chats start with, once they've chosen
	const picked = $derived(own ?? last);
	let open = $state(''); // the panel that shows: model or effort
	let opened = $state(0); // how often one did, so that each time it's a new one, while the last may still be on its way out
	let up = $state(false);
	let wide = $state(true); // room for columns side by side
	const tight = $derived(wide && columns.length > 2);
	let room = $state(null); // the height to scroll in, if the panel doesn't fit
	let byKeys = $state(false);
	let copied = $state(''); // the program whose command was just copied
	let root = $state();
	let panel = $state();

	// The task pickers share the chat's catalogue and limits, but keep their own selections.
	const active = $derived(programs().filter((program) => program.on && (!contender || talkers || changes(program))));
	const ready = $derived(active.filter(({ models }) => models.length));
	const { provider, model } = $derived(selection(ready, picked, fixed));
	const fitting = (model, effort) => effortIn(model, model.efforts.find(({ id }) => id === effort || effortName(id) === effort)?.id);
	const effort = $derived(model && fitting(model, picked?.effort ?? provider.usual?.effort));
	const efforts = $derived(model?.efforts.map(({ id, about }) => ({ id, about, name: effortName(id) })));
	const fast = $derived(Boolean(model?.fast && picked?.fast));

	const limitsOf = (id, model) => ((source?.usage() ?? limits)[id] ?? []).filter(({ models }) => !models || models.includes(model?.id));
	const tightest = $derived(limitsOf(provider?.id, model).toSorted((a, b) => a.left - b.left)[0]);
	const lowest = $derived(limitsOf(provider?.id, model).filter(isLow).map((limit) => ({ ...limit, by: provider.name })));
	export const low = () => lowest;

	/** Asks what's left of the plan's limits. */
	export async function checkLimits(when = 'look') {
		if (source) return source.checkLimits(when);
		const response = await fetch(`/api/usage?when=${when}`).catch(() => null);
		if (response?.ok) limits = await response.json();
	}

	export const spent = () => (tightest && isSpent(tightest) ? tightest : null);
	const isSpent = ({ left, resets }) => left <= 1 && resets > Date.now();

	export function instead() {
		if (!provider || !changes(provider)) return null;
		const free = (id, one) => !limitsOf(id, one).some(isSpent);
		const others = active.filter((entry) => entry.id !== provider.id && changes(entry) && entry.models.length);
		for (const entry of others) {
			const usual = usualOf(entry);
			const one = entry.models.find(({ id }) => id === usual.model);
			if (free(entry.id, one)) return { name: entry.name, choice: { ...usual, fast: false } };
		}
		const own = spent()?.models && provider.models.find((one) => free(provider.id, one));
		return own ? { name: own.name, choice: { provider: provider.id, model: own.id, effort: own.effort, fast: false } } : null;
	}

	/** How to show a model and an effort that a program reports by id. */
	export const nameOf = (id) => ready.flatMap(({ models }) => models).find((model) => id === model.id || id === model.full)?.name ?? id;
	export const effortName = (id) => EFFORTS[id] ?? id.charAt(0).toUpperCase() + id.slice(1);

	/** What to send along with a message. Empty until the server has said what there is. */
	export const choice = () => (model ? { provider: provider.id, by: provider.name, model: model.id, effort, fast } : {});
	export function programs() {
		return source?.programs() ?? catalog?.providers ?? [];
	}
	export const usage = () => limits;
	export const isLoading = () => loading || Boolean(source?.isLoading()) || active.some(({ state }) => state === 'slow');
	export const current = () => provider;

	// Fast mode costs more, and how much more depends on the model. So another model starts without it.
	function pick(change) {
		if (!model || (fixed && (change.provider || change.model))) return;
		const same = (change.model ?? model.id) === model.id;
		const next = { provider: provider.id, model: model.id, effort, fast: fast && same, ...change };
		if (onpick) return onpick(next);
		last = next;
		write(PICKED, last);
	}

	// The newest of each family goes up front: GPT-6.3-Astra, but not GPT-6.2-Astra.
	// One picked from the rest takes the last place, until something else is picked.
	function sorted(models) {
		const families = new Set();
		const newest = models.filter(({ name }) => {
			const family = name.toLowerCase().replace(/[\d.]+/g, '').replace(/\W+/g, ' ');
			return !families.has(family) && families.add(family);
		});
		const rows = [...new Set([...newest, ...models])].slice(0, TOP);
		if (models.includes(model) && !rows.includes(model)) rows[TOP - 1] = model;
		const rest = models.filter((entry) => !rows.includes(entry));
		return { rows, rest };
	}

	const columns = $derived(active.map((entry) => ({ ...entry, ...sorted(entry.models) })));

	export async function load() {
		if (source) return source.load();
		const mine = ++asked;
		loading = true;
		const response = await fetch('/api/models').catch(() => null);
		const found = response?.ok ? await response.json().catch(() => null) : null;
		if (mine !== asked) return;
		loading = false;
		if (!found) return; // sending a message will say what's wrong
		clearTimeout(later);
		if (found.providers.some(({ state }) => state === 'slow')) later = setTimeout(load, 2000);
		const before = (id) => catalog?.providers.find((entry) => entry.id === id && entry.on && entry.models.length);
		catalog = { ...found, providers: found.providers.map((entry) => (entry.on && entry.state === 'slow' && before(entry.id)) || entry) };
		write(KNOWN, catalog);
	}

	/** Opens a panel: model or effort. */
	export const show = (which) => open !== which && toggle(which);
	/** Whether there's an effort to pick. */
	export const hasEfforts = () => efforts?.length > 1;

	async function toggle(which) {
		if (open === which) return (open = '');
		if (which === 'model') {
			load(); // something may have been installed or signed in since
			checkLimits();
		}
		const space = around(root, within);
		const was = takeOver();
		wide = space.wide && (which === 'effort' || space.width >= COLUMN * Math.min(3, columns.length));
		copied = '';
		room = null;
		open = which;
		opened++;
		await tick();
		({ up, room } = fit(panel.offsetHeight, space, was));
		await tick();
		panel.querySelector(which === 'effort' ? 'input' : '[aria-checked=true]')?.focus();
		arrive({ box: panel, place: which === 'effort' ? 2 : 1, up, align: 'flex-start', shut: () => (open = '') });
	}

	function close() {
		open = '';
		ondone?.();
	}

	// Among the models, up and down stay in a column, left and right change it.
	function onkeydown(event) {
		if (event.defaultPrevented) return; // the list of the rest or the effort bar has used it
		if (event.key === 'Escape' || (event.key === 'Enter' && event.target.type === 'range')) {
			event.preventDefault(); // Enter would send the message
			return close();
		}
		if (open === 'effort') return;
		if (event.key === 'Tab') return (open = '');
		const columns = [...panel.firstElementChild.children].map((column) => [...column.querySelectorAll('.rows button, .others button')].sort((a, b) => Boolean(a.closest('.others')) - Boolean(b.closest('.others')))).filter((column) => column.length);
		const x = Math.max(0, columns.findIndex((column) => column.includes(document.activeElement)));
		const y = columns[x]?.indexOf(document.activeElement);
		const down = up && wide ? -1 : 1; // opening upwards, the first model is at the bottom
		const step = { ArrowUp: [0, -down], ArrowDown: [0, down], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
		if (!step || !columns.length) return;
		event.preventDefault();
		byKeys = true;
		const column = columns.at((x + step[0]) % columns.length);
		column.at(step[0] ? Math.min(y, column.length - 1) : (y + step[1]) % column.length).focus();
	}

	async function copy({ id, command }) {
		if (await copyText(command)) copied = id;
	}

	onMount(() => {
		if (source?.picked) last = source.picked();
		if (source) return;
		const known = read(KNOWN); // last time's list, so the buttons are there at once
		if (known?.providers?.every(({ modes }) => modes)) catalog = known;
		last = read(PICKED);
		load();
		checkLimits('start');
	});
</script>

<svelte:window
	onresize={() => (open = '')}
	onfocus={() => open && load()}
	onpointerdown={(event) => {
		if (elsewhere(event, root)) open = '';
	}}
/>

{#snippet trigger(which, label, text, title, { disabled, icon } = {})}
	<button
		data-panel
		type="button"
		class="pick-word"
		aria-label={contender ? `${label} (model ${contender})` : label}
		{title}
		aria-haspopup={which === 'effort' ? 'dialog' : 'menu'}
		aria-expanded={open === which}
		{disabled}
		onclick={() => toggle(which)}>{text}{#if icon}<Icon name={icon} size={11} />{/if}</button
	>
{/snippet}

{#if active.length}
	<!-- Not positioned, so the panels line up with the message box. -->
	<div bind:this={root} class="contents">
		{@render trigger('model', `Model: ${model?.name ?? 'none'}`, model?.name ?? 'No model', fixed ? 'A private chat keeps its model' : 'Model', { disabled: fixed })}
		{#if efforts?.length}
			at {@render trigger('effort', `Effort: ${effortName(effort)}${fast ? ', fast' : ''}`, effortName(effort).toLowerCase(), 'Effort', { icon: fast && 'bolt' })}
		{/if}

		{#each open && (open === 'effort' ? model : !fixed) ? [{ which: open, key: opened }] : [] as { which, key } (key)}
			<div
				bind:this={panel}
				role={which === 'effort' ? 'dialog' : 'menu'}
				tabindex="-1"
				aria-label={which === 'model' ? 'Model' : 'Effort'}
				class={['pick-menu panel paged', which, up ? 'up' : 'down', wide && 'wide', byKeys && 'keys']}
				style:--columns={Math.min(3, columns.length)}
				style:max-height={room && `${room}px`}
				style:overflow-y={room && 'auto'}
				{onkeydown}
				onfocusout={(event) => {
					if (elsewhere(event, root)) open = '';
				}}
				onpointermove={() => (byKeys = false)}
				out:leave|global
			>
				<div data-rows class="pick-page">
					{#if which === 'effort'}
						<EffortPanel {model} levels={efforts} {effort} {fast} onpick={pick} />
					{:else}
						<Glide />
						{#each columns as { rows, rest, ...entry } (entry.id)}
							<div role="group" aria-label={entry.name} class="column">
								<div class="flex items-center gap-1.5 pl-2 leading-(--button) whitespace-nowrap text-soft">
									<ProviderLogo id={entry.id} />
									<span class={['flex items-baseline gap-1.5', tight ? 'shrink-0' : 'min-w-0']}>
										<span class={['truncate', tight ? 'max-w-[8em] shrink-0' : 'min-w-0']} title={entry.name}>{entry.name}</span>
										{#each limitsOf(entry.id, entry.id === provider?.id ? model : rows[0]) as limit, i (i)}<span class={['shrink-0 text-tiny', isLow(limit) && 'text-danger']} title={startsOver(limit, minute())}>{limitText(limit)}</span>{/each}
									</span>
									{#if incognito && !entry.private}<span class="w-0 flex-1 truncate pr-2 text-right text-tiny">Not in private</span>{:else if rest.length}
										<div class="others ml-auto shrink-0">
											<Dropdown
												label="More {entry.name} models"
												options={rest}
												{within}
												onpick={(id) => {
													pick({ provider: entry.id, model: id });
													close();
												}}
											/>
										</div>
									{/if}
								</div>

								<div class={['rows', rows.length && 'models']}>
									{#each rows as option (option.id)}
										<button
											type="button"
											role="menuitemradio"
											tabindex="-1"
											aria-checked={option === model}
											title={incognito && !entry.private ? `${entry.name} keeps a copy of every chat, so it can’t answer in a private one` : option.about}
											disabled={incognito && !entry.private}
											class={['pick-row', incognito && !entry.private && 'text-soft opacity-60']}
											onclick={() => {
												pick({ provider: entry.id, model: option.id });
												close();
											}}
										>
											<span class="min-w-0 flex-1 truncate">{option.name}</span>
											<span class={option !== model && (wide ? 'invisible' : 'hidden')}><Icon name="check" size={13} /></span>
										</button>
									{:else}
										<p class="px-2 py-1.5 leading-normal">{WHY[entry.state]}</p>
										{#if entry.command}
											<button type="button" tabindex="-1" title={entry.command} class="pick-row text-soft" onclick={() => copy(entry)}>
												{#if copied === entry.id}Copied. Paste it in Terminal{:else}Copy {entry.state === 'missing' ? 'install' : 'sign-in'} command{/if}
											</button>
										{/if}
									{/each}
								</div>
							</div>
						{/each}
					{/if}
				</div>
			</div>
		{/each}
	</div>
{/if}

<style>
	.panel {
		scrollbar-width: none;
	}
	.rows {
		display: flex;
		flex-wrap: wrap;
	}
	.pick-page:has(:global(:popover-open)) .rows {
		pointer-events: none;
	}
	.wide.model > .pick-page {
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(min-content, 1fr));
		gap: 4px;
	}
	.wide .column {
		display: flex;
		flex-direction: column;
	}
	.wide .rows {
		contain: inline-size;
		flex-direction: column;
		flex-wrap: nowrap;
	}
	/* Opening upwards, the best models are at the bottom, next to the pointer. */
	.wide.up .models {
		flex-direction: column-reverse;
		margin-top: auto;
	}
</style>
