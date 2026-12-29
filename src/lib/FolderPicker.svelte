<script module>
	import { KEYS, read, write } from './settings/browser.js';

	const RECENT = KEYS.chats.folders; // paths, the last one picked first
	const recent = () => read(RECENT) ?? [];
	export const recentFolders = recent;

	/** The folder a new chat starts in, if they've ever picked one. */
	export const lastFolder = () => recent()[0] ?? null;

	export const startIn = (path) => write(RECENT, [path, ...recent().filter((other) => other !== path)].slice(0, KEEP));

	const KEEP = 7; // recent ones
</script>

<script>
	import { tick } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';
	import Loading from './Loading.svelte';
	import { asJson, hasMouse, reduced } from './browser.js';
	import { around, arrive, elsewhere, fit, leave, takeOver } from './panel.js';
	import { projectAt } from './projects.svelte.js';
	import './menu.css';

	// The folder a chat works in. It's a word in the sentence below the message, and opens as a panel: the ones picked lately,
	// and next to them all the folders on this computer, one level at a time.
	// `path` is the one it's in, `usual` the one before any was picked. With `fixed` it can't be changed.
	// `within` and `ondone` are as in ModelPicker.
	let { path, usual, none, home, within, fixed, onpick, ondone } = $props();

	const HEIGHT = 260;

	let open = $state(false);
	let opened = $state(0); // as in ModelPicker
	let up = $state(false);
	let wide = $state(true);
	let room = $state(null);
	let byKeys = $state(false);
	let lately = $state.raw([]);
	let here = $state.raw(null); // { path, folders }: the folder they're looking in
	let find = $state('');
	let problem = $state('');
	let refused = $state('');
	let naming = $state(false);
	let name = $state('');
	let making = $state(false);
	let looking = $state(false);
	let before = null;
	let stay = $state(null);
	let asked = 0; // bumped by every look, so a slow one can't replace a later one
	let root = $state();
	let panel = $state();
	let field = $state();
	let list = $state();
	let title = $state();

	const nameOf = (path) => (path === none ? 'no folder' : path === home ? 'Home' : path.split('/').pop() || '/');
	const calls = (path) => projectAt(path)?.name ?? nameOf(path);
	const parentOf = (path) => path.slice(0, path.lastIndexOf('/')) || '/';
	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
	const inside = (name) => `${here.path === '/' ? '' : here.path}/${name}`;
	const isPath = (text) => /^\s*['"]?[~/]/.test(text);

	const target = $derived(stay ?? here?.path);
	const shown = $derived(
		here?.folders && !isPath(find) ? here.folders.filter((name) => name.toLowerCase().includes(find.trim().toLowerCase())) : (here?.folders ?? [])
	);
	// Two folders of the same name are told apart by what they're in.
	const labels = $derived(
		lately.map((path) => {
			const name = calls(path);
			return lately.filter((other) => calls(other) === name).length > 1 ? `${nameOf(parentOf(path))}/${name}` : name;
		})
	);
	const crumbs = $derived.by(() => {
		const all = [];
		if (!here) return all;
		for (let at = here.path; ; at = parentOf(at)) {
			all.unshift({ path: at, name: at === home ? '~' : nameOf(at) });
			if (at === home || at === '/') return all.length > 3 ? [{ ...all.at(-3), name: '…' }, ...all.slice(-2)] : all;
		}
	});

	const look = (to) => ask(`/api/folders?path=${encodeURIComponent(to)}`);

	async function ask(...what) {
		const mine = ++asked;
		const response = await fetch(...what).catch(() => null);
		const found = await response?.json().catch(() => null);
		if (mine !== asked) return null;
		problem = response?.ok ? '' : (found?.message ?? 'The chat server didn’t answer.');
		return response?.ok ? found : null;
	}

	async function go(to, typed = false) {
		refused = '';
		if (here?.folders) before = here;
		stay = null;
		if (typed) looking = true;
		else enter({ path: to, folders: null });
		const mine = asked + 1;
		const found = await look(to);
		if (mine !== asked || !open) return;
		looking = false;
		if (found) return typed ? enter(found) : fill(found);
		const why = problem;
		if (!typed && before) await enter(before);
		problem = why;
	}

	async function fill(found) {
		here = found;
		await tick();
		showPicked();
	}

	async function enter(found) {
		const from = here?.path;
		const under = (path, top) => path !== top && path.startsWith(top === '/' ? top : `${top}/`);
		const side = !from ? 0 : under(found.path, from) ? 1 : under(from, found.path) ? -1 : 0;
		here = found;
		[find, naming] = ['', false];
		await tick();
		if (from !== found.path && !reduced())
			list.animate({ opacity: [0, 1], transform: [`translateX(${side * 24}px)`, 'none'] }, { duration: 220, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
		showPicked();
		focusField();
	}

	function showPicked() {
		const picked = list.querySelector('[aria-current=true]');
		list.scrollTop = picked ? picked.offsetTop - list.clientHeight / 2 : 0;
	}

	// On touch screens this would pop the keyboard up.
	const focusField = () => (hasMouse() ? field : panel)?.focus({ preventScroll: true });

	async function startNaming() {
		[naming, name, problem] = [true, '', ''];
		await tick();
		title.querySelector('input').focus({ preventScroll: true });
	}

	function stopNaming() {
		[naming, problem] = [false, ''];
		focusField();
	}

	async function make() {
		if (making || !name.trim()) return;
		making = true;
		const made = await ask('/api/folders', asJson('POST', { path: here.path, name }));
		making = false;
		if (!made || !open || !naming) return;
		stay = null;
		await enter(made);
	}

	async function beside() {
		const found = await look(here.path);
		if (found || !problem) return found;
		stay = null;
		return look(home);
	}

	export const show = (why) => open || toggle(why);

	async function toggle(why = '') {
		if (open) return (open = false);
		problem = '';
		refused = why;
		stay = path;
		before = null;
		const space = around(root, within);
		wide = space.wide;
		({ up, room } = fit(HEIGHT, space, takeOver()));
		lately = [none, ...new Set([...recent(), path, usual].filter((entry) => entry !== none))].slice(0, KEEP);
		[find, naming, looking] = ['', false, false];
		here = { path: path === home || path === none ? home : parentOf(path), folders: null }; // next to the others, so a neighbour is one click away
		open = true;
		const mine = ++opened;
		await tick();
		focusField();
		arrive({ box: panel, place: 3, up, align: 'flex-start', shut: () => (open = false) });
		const found = await beside();
		if (found && open && mine === opened) fill(found);
	}

	function use(to) {
		startIn(to);
		onpick(to);
		close();
	}

	async function useAgain(to) {
		const was = path;
		use(to);
		if (to === none) return;
		const response = await fetch(`/api/folders?path=${encodeURIComponent(to)}`).catch(() => null);
		if (!response || response.ok || response.status >= 500) return;
		const said = await response.json().catch(() => null);
		write(RECENT, recent().filter((other) => other !== to)); // it's gone
		if (fixed || path !== to || to === was) return;
		onpick(was);
		if (!open) toggle(said?.message ?? 'That folder isn’t there any more.');
	}

	function close() {
		open = false;
		ondone?.();
	}

	// Up and down move along a list, right goes into a folder and left out of it.
	// In the field, Enter goes to what they typed, and then takes that folder.
	function onkeydown(event) {
		if (naming && title.contains(event.target)) {
			if (event.key === 'Escape') stopNaming();
			else if (event.key === 'Enter' && !event.isComposing && event.target.matches('input')) make();
			else return;
			return event.preventDefault();
		}
		const typing = event.target === field;
		const rows = [...((typing ? list : event.target.closest('[data-rows]'))?.querySelectorAll('button') ?? [])];
		const at = rows.indexOf(event.target);
		const move = (step) => {
			byKeys = true;
			if (rows.length) rows[(at + step + rows.length) % rows.length].focus();
		};
		const moves = {
			Escape: close,
			ArrowDown: () => move(1),
			ArrowUp: () => (typing ? rows.at(-1)?.focus() : move(-1)),
			ArrowRight: !typing && list.contains(event.target) && (() => event.target.click()),
			ArrowLeft: !typing && list.contains(event.target) && here && (() => go(parentOf(here.path))),
			Enter: typing && (() => (isPath(find) ? go(find, true) : !find.trim() ? here && use(target) : shown.length && go(inside(shown[0]))))
		};
		const act = moves[event.key];
		if (act) {
			event.preventDefault(); // Enter would send the message
			act();
		} else if (!typing && event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey) field.focus();
	}
</script>

<svelte:window
	onresize={() => (open = false)}
	onpointerdown={(event) => {
		if (elsewhere(event, root)) open = false;
	}}
/>

<!-- Not positioned, so the panel is as wide as the message box. -->
<div bind:this={root} class="contents">
	<button
		data-panel
		type="button"
		class="pick-word"
		aria-label="{projectAt(path) ? 'Project' : 'Folder'}: {calls(path)}"
		title={fixed ? path === none ? 'This chat has no folder' : `This chat works in ${short(path)}` : path === none ? 'Pick a folder to work in' : `${projectAt(path) ? `Project “${calls(path)}”, in` : 'Folder:'} ${short(path)}`}
		aria-haspopup="dialog"
		aria-expanded={open}
		disabled={fixed}
		onclick={() => toggle()}>{calls(path)}</button
	>{#each open ? [opened] : [] as key (key)}
		<div
			bind:this={panel}
			role="dialog"
			tabindex="-1"
			aria-label="Folder"
			class={['pick-menu panel paged', up ? 'up' : 'down', wide && 'wide', byKeys && 'keys']}
			style:height="{room ?? HEIGHT}px"
			{onkeydown}
			onfocusout={(event) => {
				if (elsewhere(event, root)) open = false;
			}}
			onpointermove={() => (byKeys = false)}
			out:leave|global
		>
			<div class="pick-page">
				<div class="recent">
					{#if wide}<p class="title px-2 text-soft">Recent</p>{/if}
					<div data-rows role="group" aria-label="Recent" class="places">
						<Glide />
						{#each lately as entry, i (entry)}
							<button type="button" aria-current={entry === path} title={entry === none ? 'Just talk, outside of any project' : short(entry)} class="pick-row" onclick={() => useAgain(entry)}>
								<span class="min-w-0 flex-1 truncate">{entry === none ? 'No folder' : labels[i]}</span>
								{#if entry === path}<Icon name="check" size={13} />{/if}
							</button>
						{/each}
					</div>
				</div>

				<div class="browse">
					<div bind:this={title} class="title text-soft">
						{#if naming}
							<input
								bind:value={name}
								aria-label="Name of the new folder"
								placeholder="New folder in {nameOf(here.path)}"
								maxlength="255"
								spellcheck="false"
								autocomplete="off"
								class="h-7 min-w-0 flex-1 bg-transparent px-2 text-ink outline-none placeholder:text-soft pointer-coarse:text-main"
							/>
							<button type="button" class="step" onclick={stopNaming}>Cancel</button>
							<button type="button" class="step text-ink" disabled={making || !name.trim()} onclick={make}>{making ? 'Creating…' : 'Create'}</button>
						{:else}
							<button type="button" class="step" aria-label="Up one folder" title="Up one folder" disabled={!here || here.path === '/'} onclick={() => go(parentOf(here.path))}>
								<span class="block -rotate-90"><Icon name="more" size={13} /></span>
							</button>
							{#each crumbs as crumb, i (crumb.path)}
								{#if i && crumbs[i - 1].name !== '/'}<span aria-hidden="true">/</span>{/if}
								<button type="button" class="step min-w-0 shrink" title={short(crumb.path)} onclick={() => go(crumb.path)}><span class="truncate">{crumb.name}</span></button>
							{/each}
							<button type="button" class="step ml-auto" aria-label="New folder" title="New folder" disabled={!here} onclick={startNaming}><Icon name="new-folder" size={14} /></button>
						{/if}
					</div>

					<div bind:this={list} data-rows class="folders pick-scroll">
						<Glide />
						{#if problem || refused}<p role="alert" class="px-2 py-1.5 leading-normal text-danger">{problem || refused}</p>
						{:else if looking || (here && !here.folders)}<Loading what="folders" class="px-2 py-1.5" />{/if}
						{#each shown as name (name)}
							<button type="button" tabindex="-1" aria-current={inside(name) === path} class="pick-row w-full" onclick={() => go(inside(name))}>
								<span class="min-w-0 flex-1 truncate">{name}</span>
								{#if inside(name) === path}<Icon name="check" size={13} />{/if}
								<span class="text-soft"><Icon name="more" size={13} /></span>
							</button>
						{:else}
							{#if here?.folders && !problem && !looking}<p class="px-2 py-1.5 leading-normal text-soft">{find ? 'Nothing by that name' : 'No folders in here'}</p>{/if}
						{/each}
					</div>

					<div class="flex items-center gap-2 pt-1 pl-2">
						<input
							bind:this={field}
							bind:value={find}
							aria-label="Find a folder, or paste a path"
							placeholder="Find, or paste a path"
							spellcheck="false"
							autocomplete="off"
							class="h-7 min-w-0 flex-1 bg-transparent outline-none placeholder:text-soft pointer-coarse:text-main"
						/>
						<button type="button" class="use" disabled={!here} title={here && (target === none ? 'No folder' : short(target))} onclick={() => use(target)}>
							<span class="truncate">Use {here ? nameOf(target) : '…'}</span>
						</button>
					</div>
				</div>
			</div>
		</div>
	{/each}
</div>

<style>
	.pick-page {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		gap: 4px;
	}
	.wide > .pick-page {
		flex-direction: row;
	}
	.title {
		display: flex;
		flex: none;
		height: 30px;
		align-items: center;
		white-space: nowrap;
	}
	.recent {
		flex: none;
	}
	/* Side by side in a narrow window. */
	.places {
		position: relative;
		isolation: isolate;
		display: flex;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.wide .recent {
		width: 32%;
	}
	.wide .places {
		flex-direction: column;
	}
	.browse {
		display: flex;
		min-width: 0;
		min-height: 0;
		flex: 1;
		flex-direction: column;
	}
	.folders {
		position: relative;
		isolation: isolate;
		min-height: 0;
		flex: 1;
		margin-right: -4px; /* the bar goes into the panel's padding */
	}
	.step {
		display: flex;
		height: 26px;
		align-items: center;
		padding: 0 5px;
		border-radius: 6px;
		cursor: pointer;
	}
	.step:enabled:hover {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.step:disabled {
		cursor: default;
		opacity: 0.4;
	}
	.step:focus-visible,
	.use:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	.use {
		display: flex;
		height: 28px;
		max-width: 60%;
		align-items: center;
		padding: 0 12px;
		border-radius: 14px;
		background: var(--color-ink);
		color: var(--color-field);
		cursor: pointer;
	}
	.use:hover {
		opacity: 0.85;
	}
	.use:focus-visible {
		outline-offset: 2px;
	}
	@media (pointer: coarse) {
		.use {
			height: 40px;
			border-radius: 20px;
		}
	}
</style>
