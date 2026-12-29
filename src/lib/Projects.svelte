<script>
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import Loading from './Loading.svelte';
	import { recentFolders } from './FolderPicker.svelte';
	import { hasMouse } from './browser.js';
	import { create, projectAt, projects, settle } from './projects.svelte.js';
	import { NAME } from './settings/limits.js';
	import './menu.css';

	let { query = '', counts, home, usual, none, workplace, current, onpick } = $props();

	let making = $state(false);
	let name = $state('');
	let folder = $state('');
	let problem = $state('');
	let busy = $state(false);
	let form = $state();

	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
	const shown = $derived((projects.all ?? []).filter((project) => project.name.toLowerCase().includes(query.trim().toLowerCase())).toSorted((a, b) => a.name.localeCompare(b.name)));
	const nearby = $derived([...new Set([workplace, ...recentFolders()])].filter((path) => path !== home && path !== usual && path !== none && !projectAt(path)).slice(0, 3));

	async function begin() {
		settle();
		[making, name, folder, problem] = [true, '', '', ''];
		await tick();
		form.querySelector('input').focus({ preventScroll: true });
		form.scrollIntoView({ block: 'nearest' });
	}

	async function make(event) {
		event.preventDefault();
		if (busy || !name.trim()) return;
		busy = true;
		problem = '';
		try {
			const id = await create(name, folder.trim());
			making = false;
			onpick(id);
		} catch (cause) {
			problem = cause.message;
		} finally {
			busy = false;
		}
	}

	function onkeydown(event) {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		making = false;
	}
</script>

{#if shown.length || !query.trim()}
	<div class="flex items-center justify-between pt-1 pr-1 pb-0.5 pl-2.5">
		<h3 class="text-small font-semibold">Projects</h3>
		<button type="button" class="plus" aria-label="New project" title="New project" aria-expanded={making} onclick={() => (making ? (making = false) : begin())}><Icon name="plus" size={14} /></button>
	</div>
	{#if making}
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<form bind:this={form} class="grid gap-1.5 px-1.5 pb-2" onsubmit={make} {onkeydown}>
			<input class="pick-field" bind:value={name} maxlength={NAME} aria-label="Name of the project" placeholder="Name of the project" autocomplete="off" />
			<input class="pick-field" bind:value={folder} aria-label="Folder of the project" placeholder={hasMouse() ? 'Folder: a new one, or paste a path' : 'Folder: a new one'} spellcheck="false" autocapitalize="off" autocomplete="off" />
			{#if nearby.length}
				<div class="flex flex-wrap gap-1.5">
					{#each nearby as path (path)}
						<button type="button" class="near" title={short(path)} aria-pressed={folder === short(path)} onclick={() => (folder = folder === short(path) ? '' : short(path))}>
							<Icon name="folder" size={13} /><span class="truncate">{path.split('/').pop()}</span>
						</button>
					{/each}
				</div>
			{/if}
			{#if problem}<p class="px-1 text-small text-danger" role="alert">{problem}</p>{/if}
			<div class="flex justify-end gap-1.5 text-small">
				<button type="button" class="pick-choice" onclick={() => (making = false)}>Cancel</button>
				<button type="submit" class="pick-choice go" disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create'}</button>
			</div>
		</form>
	{/if}
	{#if projects.failed && !making}<p class="px-2.5 py-1 text-small text-danger" role="alert">{projects.failed}</p>{/if}
	{#if !projects.all}<Loading what="projects" problem={projects.problem} class="min-h-[34px] px-2.5 text-small" />{/if}
	<ul aria-label="Projects" class="pb-1.5">
		{#each shown as { id, name, gone } (id)}
			<li>
				<button data-open type="button" class="row w-full gap-2.5" onclick={() => onpick(id)}>
					<span class="shrink-0 text-soft"><Icon name="folder" size={15} /></span>
					<span class={['min-w-0 flex-1 truncate', id === current && 'font-semibold']}>{name}</span>
					<span class="shrink-0 text-tiny text-soft">{gone ? 'Folder missing' : counts[id] ? (counts[id] === 1 ? '1 chat' : `${counts[id]} chats`) : ''}</span>
				</button>
			</li>
		{:else}
			{#if projects.all && !making}
				<li><button data-open type="button" class="row w-full text-left text-soft" onclick={begin}>Keep chats, instructions and files together</button></li>
			{/if}
		{/each}
	</ul>
{/if}

<style>
	.row {
		display: flex;
		min-height: 34px;
		align-items: center;
		padding: 5px 10px;
		border-radius: var(--round);
		text-align: left;
		cursor: pointer;
	}
	.row:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	.plus {
		position: relative;
		display: grid;
		width: 28px;
		height: 28px;
		place-items: center;
		border-radius: 8px;
		color: var(--color-soft);
		cursor: pointer;
	}
	.plus::before {
		content: '';
		position: absolute;
		inset: -8px;
	}
	.plus:hover,
	.plus[aria-expanded='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.plus:focus-visible,
	.near:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.near {
		display: flex;
		max-width: 100%;
		height: 26px;
		align-items: center;
		gap: 5px;
		padding: 0 9px;
		border-radius: 13px;
		box-shadow: inset 0 0 0 1px var(--color-line);
		color: var(--color-soft);
		font-size: var(--text-tiny);
		cursor: pointer;
	}
	.near:hover,
	.near[aria-pressed='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	@media (pointer: coarse) {
		.row {
			min-height: 44px;
		}
		.near {
			height: 36px;
			border-radius: 18px;
		}
	}
</style>
