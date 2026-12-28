<script>
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { hasMouse } from './browser.js';
	import { notesOf } from './memory.js';
	import { addFiles, edit, remove, removeFile } from './projects.svelte.js';
	import { INSTRUCTIONS, NAME } from './settings/limits.js';
	import './menu.css';

	let { project, home, moves, onback, onmove, onmemory } = $props();

	let editing = $state('');
	let text = $state('');
	let problem = $state('');
	let busy = $state('');
	let notes = $state.raw(null);
	let picker;

	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
	const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

	$effect(() => {
		if (!project.gone) notesOf(project.folder).then((said) => (notes = said), () => {});
	});

	async function act(what, work) {
		if (busy) return;
		busy = what;
		problem = '';
		try {
			await work();
			return true;
		} catch (cause) {
			problem = cause.message;
		} finally {
			busy = '';
		}
	}

	async function write(what) {
		editing = what;
		text = project[what];
		await tick();
		document.getElementById(`project-${what}`)?.focus({ preventScroll: true });
	}

	async function save(event) {
		event?.preventDefault();
		if (editing === 'name' && !text.trim()) return;
		if (await act('save', () => edit(project.id, { [editing]: text }))) editing = '';
	}

	function onkeydown(event) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			editing = '';
		}
		if (event.key === 'Enter' && !event.isComposing && (editing === 'name' || event.metaKey || event.ctrlKey)) save(event);
	}

	async function end() {
		if (await act('remove', () => remove(project.id))) onback();
	}

	function pick() {
		const files = [...picker.files];
		picker.value = '';
		if (files.length) act('files', () => addFiles(project.id, files));
	}
</script>

{#snippet choices()}
	<div class="flex justify-end gap-1.5">
		<button type="button" class="pick-choice" onclick={() => (editing = '')}>Cancel</button>
		<button type="submit" class="pick-choice go" disabled={Boolean(busy) || (editing === 'name' && !text.trim())}>Save</button>
	</div>
{/snippet}

<div class="grid gap-3 px-1 pb-3">
	<div>
		<div class="flex items-center gap-1">
			<button type="button" class="small" aria-label="All chats" title="All chats" onclick={onback}><span class="block rotate-180"><Icon name="more" size={14} /></span></button>
			{#if editing === 'name'}
				<form class="flex min-w-0 flex-1 gap-1.5 text-small" onsubmit={save}>
					<input id="project-name" class="pick-field" bind:value={text} maxlength={NAME} aria-label="Name of the project" autocomplete="off" {onkeydown} />
					<button type="submit" class="pick-choice go" disabled={Boolean(busy) || !text.trim()}>Save</button>
				</form>
			{:else}
				<h2 class="min-w-0 flex-1 truncate font-semibold">{project.name}</h2>
				<button type="button" class="small" aria-label="Rename" title="Rename" onclick={() => write('name')}><Icon name="write" size={14} /></button>
			{/if}
		</div>
		<p class={['truncate pl-8 text-tiny', project.gone ? 'text-danger' : 'text-soft']} title={project.folder}>{project.gone ? `${short(project.folder)} isn’t there any more` : short(project.folder)}</p>
	</div>

	{#if problem}<p class="px-2 text-small text-danger" role="alert">{problem}</p>{/if}

	{#if moves}
		<button type="button" class="pick-choice justify-self-start ml-1 text-small" title={moves.about} disabled={moves.off} onclick={onmove}>{moves.name}</button>
	{/if}

	<section class="part">
		<h3>Instructions</h3>
		{#if editing === 'instructions'}
			<form class="grid gap-1.5 text-small" onsubmit={save}>
				<textarea id="project-instructions" class="pick-field text" bind:value={text} rows="7" maxlength={INSTRUCTIONS} aria-label="Instructions" placeholder="How to reply in this project, what it’s about, what to look out for" {onkeydown}></textarea>
				{@render choices()}
			</form>
		{:else}
			<button type="button" class="line" onclick={() => write('instructions')}>
				<span class={['min-w-0 flex-1', project.instructions ? 'clamp' : 'text-soft']}>{project.instructions || 'Tell every agent and model what to go by here'}</span>
				<span class="shrink-0 text-soft"><Icon name="write" size={14} /></span>
			</button>
		{/if}
	</section>

	<section class="part">
		<h3>Files</h3>
		{#each project.files as file (file.id)}
			<div class="line still">
				<span class="shrink-0 text-soft"><Icon name="file" size={14} /></span>
				<span class="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
				<span class="shrink-0 text-tiny text-soft">{size(file.size)}</span>
				<button type="button" class="small" aria-label="Remove {file.name}" title="Remove" disabled={Boolean(busy)} onclick={() => act('files', () => removeFile(project.id, file.id))}><Icon name="close" size={12} /></button>
			</div>
		{/each}
		<input bind:this={picker} type="file" multiple hidden onchange={pick} />
		<button type="button" class="line text-soft" disabled={Boolean(busy)} onclick={() => picker.click()}>
			<span class="shrink-0"><Icon name="clip" size={14} /></span>
			<span class="min-w-0 flex-1">{busy === 'files' ? 'One moment…' : project.files.length ? 'Add more' : 'Add files every chat here can use'}</span>
		</button>
	</section>

	{#if !project.gone}
		<section class="part">
			<h3>Memory</h3>
			<button type="button" class="line" onclick={onmemory}>
				<span class="min-w-0 flex-1 text-soft">{!notes ? '…' : !notes.on ? 'Switched off' : notes.notes.length ? (notes.notes.length === 1 ? '1 note from chats here' : `${notes.notes.length} notes from chats here`) : 'What agents learn in chats here'}</span>
				<span class="shrink-0 text-soft"><Icon name="more" size={13} /></span>
			</button>
		</section>
	{/if}

	{#if editing === 'remove'}
		<div class="grid gap-1.5 px-2 text-small" role="group" aria-label="Delete the project">
			<p>Delete this project? Its instructions and the copies of its files go. Its chats, folder and memory stay.</p>
			<div class="flex justify-end gap-1.5">
				<button type="button" class="pick-choice" onclick={() => (editing = '')}>Cancel</button>
				<button type="button" class="pick-choice sure" disabled={Boolean(busy)} onclick={end}>Delete</button>
			</div>
		</div>
	{:else}
		<button type="button" class="justify-self-start px-2 text-small text-soft hover:text-ink cursor-pointer" onclick={() => (editing = 'remove')}>Delete project</button>
	{/if}
</div>

<style>
	h3 {
		padding: 0 8px 2px;
		color: var(--color-soft);
		font-size: var(--text-tiny);
	}
	.line {
		display: flex;
		width: 100%;
		min-height: 34px;
		align-items: center;
		gap: 8px;
		padding: 5px 8px;
		border-radius: var(--round);
		font-size: var(--text-small);
		text-align: left;
		cursor: pointer;
	}
	.line.still {
		padding-block: 2px;
		cursor: default;
	}
	.line:enabled:hover {
		background: var(--color-line);
	}
	.line:focus-visible,
	.small:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	.clamp {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}
	.text {
		height: auto;
		padding-block: 6px;
		resize: none;
	}
	.small {
		display: grid;
		flex: none;
		width: 28px;
		height: 28px;
		place-items: center;
		border-radius: 8px;
		color: var(--color-soft);
		cursor: pointer;
	}
	.small:enabled:hover {
		background: var(--color-line);
		color: var(--color-ink);
	}
	@media (pointer: coarse) {
		.line {
			min-height: 44px;
		}
		.small {
			width: 40px;
			height: 40px;
		}
	}
</style>
