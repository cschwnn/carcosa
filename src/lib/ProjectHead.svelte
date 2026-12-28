<script>
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { edit, projects, remove, settle } from './projects.svelte.js';
	import { NAME } from './settings/limits.js';
	import './menu.css';

	let { project, home, onback, children } = $props();

	let editing = $state(false);
	let sure = $state(false);
	let name = $state('');

	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
	const tried = (work) => work.then(() => true, () => false);

	$effect(() => settle);

	async function begin(words = project.name) {
		[editing, sure, name] = [true, false, words];
		await tick();
		document.getElementById('project-name')?.focus({ preventScroll: true });
	}

	async function save(event) {
		event.preventDefault();
		const words = name.trim();
		if (!words) return;
		editing = false;
		if (!(await tried(edit(project.id, { name: words }))) && !editing) begin(words);
	}

	function onkeydown(event) {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		editing = false;
	}
</script>

<header class="shrink-0 px-2 pt-2 pb-2">
	<div class="flex items-center">
		<button type="button" class="tap" aria-label="All chats" title="All chats" onclick={onback}><span class="block rotate-180"><Icon name="more" size={15} /></span></button>
		<div class="min-w-0 flex-1 px-1">
			<h2 class="truncate font-semibold">{project.name}</h2>
			<p class={['truncate text-tiny', project.gone ? 'text-danger' : 'text-soft']} title={project.folder}>{project.gone ? `${short(project.folder)} isn’t there any more` : short(project.folder)}</p>
		</div>
		<button type="button" class="tap" aria-label="Rename or delete the project" title="Rename or delete" aria-expanded={editing} onclick={() => (editing ? (editing = false) : begin())}><Icon name="write" size={15} /></button>
		{@render children()}
	</div>
	{#if editing}
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<form class="grid gap-1.5 px-1.5 pt-2 text-small" onsubmit={save} {onkeydown}>
			{#if sure}
				<p class="px-1">Delete this project? Its instructions and the copies of its files go. Its chats, folder and memory stay.</p>
				<div class="flex justify-end gap-1.5">
					<button type="button" class="pick-choice" onclick={() => (sure = false)}>Cancel</button>
					<button type="button" class="pick-choice sure" onclick={() => tried(remove(project.id))}>Delete</button>
				</div>
			{:else}
				<input id="project-name" class="pick-field" bind:value={name} maxlength={NAME} aria-label="Name of the project" autocomplete="off" />
				<div class="flex gap-1.5">
					<button type="button" class="pick-choice mr-auto text-danger" onclick={() => (sure = true)}>Delete project</button>
					<button type="button" class="pick-choice" onclick={() => (editing = false)}>Cancel</button>
					<button type="submit" class="pick-choice go" disabled={!name.trim()}>Save</button>
				</div>
			{/if}
		</form>
	{/if}
	{#if projects.failed}<p class="px-2.5 pt-1.5 text-small text-danger" role="alert">{projects.failed}</p>{/if}
</header>

<style>
	.tap {
		display: grid;
		flex: none;
		width: 34px;
		height: 34px;
		place-items: center;
		border-radius: var(--round);
		color: var(--color-soft);
		cursor: pointer;
	}
	.tap:hover,
	.tap[aria-expanded='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.tap:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	@media (pointer: coarse) {
		.tap {
			width: 44px;
			height: 44px;
		}
	}
</style>
