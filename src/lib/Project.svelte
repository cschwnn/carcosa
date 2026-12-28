<script>
	import { tick, untrack } from 'svelte';
	import Icon from './Icon.svelte';
	import Loading from './Loading.svelte';
	import { notesIn, watchNotes } from './memory.svelte.js';
	import { addFiles, edit, removeFile } from './projects.svelte.js';
	import { INSTRUCTIONS } from './settings/limits.js';
	import './menu.css';

	let { project, onmemory } = $props();

	let editing = $state(false);
	let text = $state('');
	let busy = $state(false);
	const kept = untrack(() => notesIn(project.folder));
	const notes = $derived(kept.now);
	let picker;

	const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
	const tried = (work) => work.then(() => true, () => false);

	$effect(() => {
		if (!project.gone) return watchNotes(project.folder);
	});

	async function write(words = project.instructions) {
		[editing, text] = [true, words];
		await tick();
		document.getElementById('project-instructions')?.focus({ preventScroll: true });
	}

	async function save(event) {
		event.preventDefault();
		const words = text;
		editing = false;
		if (!(await tried(edit(project.id, { instructions: words }))) && !editing) write(words);
	}

	function onkeydown(event) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			editing = false;
		}
		if (event.key === 'Enter' && !event.isComposing && (event.metaKey || event.ctrlKey)) save(event);
	}

	async function pick() {
		const files = [...picker.files];
		picker.value = '';
		if (!files.length) return;
		busy = true;
		await tried(addFiles(project.id, files));
		busy = false;
	}
</script>

<section class="card" aria-label="For every chat in this project">
	<p class="px-2.5 pt-2 pb-1 text-tiny text-soft">Every chat in this project knows</p>
	{#if editing}
		<form class="grid gap-1.5 px-1.5 pb-1.5 text-small" onsubmit={save}>
			<textarea id="project-instructions" class="pick-field text" bind:value={text} rows="7" maxlength={INSTRUCTIONS} aria-label="Instructions" placeholder="How to reply in this project, what it’s about, what to look out for" {onkeydown}></textarea>
			<div class="flex justify-end gap-1.5">
				<button type="button" class="pick-choice" onclick={() => (editing = false)}>Cancel</button>
				<button type="submit" class="pick-choice go">Save</button>
			</div>
		</form>
	{:else}
		<button type="button" class="line" onclick={() => write()}>
			<span class="mark"><Icon name="plan" size={14} /></span>
			<span class="min-w-0 flex-1">
				<span class="block">Instructions</span>
				{#if project.instructions}<span class="clamp text-tiny text-soft">{project.instructions}</span>{/if}
			</span>
			<span class="end">{#if project.instructions}<Icon name="write" size={14} />{:else}Write{/if}</span>
		</button>
	{/if}

	<input bind:this={picker} type="file" multiple hidden onchange={pick} />
	<button type="button" class="line" disabled={busy} onclick={() => picker.click()}>
		<span class="mark"><Icon name="file" size={14} /></span>
		<span class="min-w-0 flex-1">Files</span>
		<span class="end">{busy ? 'Adding…' : 'Add'}</span>
	</button>
	{#if project.files.length}
		<ul aria-label="Files" class="pb-1">
			{#each project.files as file (file.id)}
				<li class="file">
					<span class="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
					<span class="shrink-0">{size(file.size)}</span>
					<button type="button" class="small" aria-label="Remove {file.name}" title="Remove" onclick={() => tried(removeFile(project.id, file.id))}><Icon name="close" size={11} /></button>
				</li>
			{/each}
		</ul>
	{/if}

	{#if !project.gone}
		<button type="button" class="line" onclick={onmemory}>
			<span class="mark"><Icon name="bookmark" size={14} /></span>
			<span class="min-w-0 flex-1">Memory</span>
			<span class="end">{#if !notes}<Loading what="notes" problem={kept.problem} class="" />{:else}{!notes.on ? 'Switched off' : notes.notes.length === 1 ? '1 note' : notes.notes.length ? `${notes.notes.length} notes` : 'No notes yet'}{/if}<Icon name="more" size={13} /></span>
		</button>
	{/if}
</section>

<style>
	.card {
		margin: 0 4px;
		padding-bottom: 4px;
		border-radius: 14px;
		background: var(--color-card);
		box-shadow: inset 0 0 0 1px var(--color-line);
	}
	.line {
		display: flex;
		width: calc(100% - 8px);
		min-height: 34px;
		align-items: center;
		gap: 8px;
		margin: 0 4px;
		padding: 5px 8px;
		border-radius: 10px;
		font-size: var(--text-small);
		text-align: left;
		cursor: pointer;
	}
	.line:enabled:hover {
		background: var(--color-line);
	}
	.line:focus-visible,
	.small:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
	.mark,
	.end {
		flex: none;
		color: var(--color-soft);
	}
	.end {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: var(--text-tiny);
	}
	.file {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 6px;
		padding: 0 6px 0 34px;
		color: var(--color-soft);
		font-size: var(--text-tiny);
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
		width: 26px;
		height: 26px;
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
