<script module>
	import { notesOf } from '../memory.js';

	let known = null;

	export async function prepare(folder) {
		const said = await notesOf(folder).catch(() => null);
		if (said) known = { folder, said };
	}
</script>

<script>
	import { onMount, tick, untrack } from 'svelte';
	import Icon from '../Icon.svelte';
	import { changeNotes } from '../memory.js';
	import { hasMouse } from '../browser.js';
	import '../menu.css';

	let { folder, home, onopen } = $props();

	const LONGEST = 600;

	let memory = $state.raw(untrack(() => (known?.folder === folder ? known.said : null)));
	let editing = $state('');
	let text = $state('');
	let problem = $state('');
	let busy = $state(false);
	let forgotten = $state.raw([]);

	const short = (path) => (`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
	const when = (at) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	const rows = $derived.by(() => {
		const all = memory?.notes.map((note) => ({ note })) ?? [];
		for (const { note, at } of forgotten) if (!all.some((row) => row.note.id === note.id)) all.splice(at, 0, { note, gone: true });
		return all;
	});

	async function act(does, more) {
		if (busy) return;
		busy = true;
		problem = '';
		try {
			memory = await changeNotes(folder, does, more);
			known = { folder, said: memory };
			return true;
		} catch (cause) {
			problem = cause.message;
		} finally {
			busy = false;
		}
	}

	async function write(id, words) {
		editing = id;
		text = words;
		await tick();
		const field = document.getElementById('note');
		field?.focus({ preventScroll: true });
		field?.scrollIntoView({ block: 'nearest' });
	}

	async function save(event) {
		event?.preventDefault();
		const words = text.trim();
		if (words && (await act(editing === 'new' ? 'add' : 'edit', { id: editing, text: words }))) editing = '';
	}

	async function forget(note) {
		const at = rows.findIndex((row) => row.note.id === note.id);
		if (await act('remove', { id: note.id })) forgotten = [...forgotten, { note, at }];
	}

	async function undo(note) {
		if (await act('add', { text: note.text })) forgotten = forgotten.filter((one) => one.note.id !== note.id);
	}

	function onkeydown(event) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			editing = '';
		}
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && (hasMouse() || event.metaKey || event.ctrlKey)) save(event);
	}

	onMount(() => notesOf(folder).then((said) => (memory = said), (cause) => (problem = cause.message)));
</script>

{#snippet form(label)}
	<form class="grid gap-1.5 p-1" onsubmit={save}>
		<textarea id="note" class="pick-field text" bind:value={text} rows="3" maxlength={LONGEST} aria-label={label} placeholder="Something that’s good to know in the next chat" {onkeydown}></textarea>
		<div class="flex justify-end gap-1.5">
			<button type="button" class="pick-choice" onclick={() => (editing = '')}>Cancel</button>
			<button type="submit" class="pick-choice go" disabled={busy || !text.trim()}>Save</button>
		</div>
	</form>
{/snippet}

<div class="flex min-h-0 flex-1 flex-col">
	{#if !memory}
		<p class={['px-3 py-2', problem ? 'text-danger' : 'text-soft']} role={problem ? 'alert' : null}>{problem || 'Looking…'}</p>
	{:else}
		<div class="pick-scroll min-h-0 flex-1 p-1">
			<button type="button" role="switch" aria-checked={memory.on} class="pick-row w-full" disabled={busy} onclick={() => act('switch', { on: !memory.on })}>
				<span class="min-w-0 flex-1 truncate font-medium">Memory of {short(memory.root)}</span>
				<span class="pick-switch"></span>
			</button>
			<p class="px-2 pb-2 text-[11px] leading-4 text-soft">
				{memory.on ? 'Every agent reads these notes when a chat begins here, and adds what the next one should know.' : 'Switched off: agents don’t get these notes, and add none.'}
			</p>
			{#if problem}<p class="px-2 pb-2 text-danger" role="alert">{problem}</p>{/if}
			<ul class={['grid gap-0.5', !memory.on && 'opacity-60']} aria-label="Notes">
				{#each rows as { note, gone } (note.id)}
					<li class="note">
						{#if gone}
							<div class="flex items-center gap-2 px-2 py-1 text-soft"><span class="min-w-0 flex-1 truncate line-through">{note.text}</span><button type="button" class="pick-choice" disabled={busy} onclick={() => undo(note)}>Undo</button></div>
						{:else if editing === note.id}
							{@render form('Edit the note')}
						{:else}
							<div class="flex items-start gap-1 py-1 pr-1 pl-2">
								<div class="min-w-0 flex-1">
									<p class="[overflow-wrap:anywhere]">{note.text}</p>
									<p class="text-[11px] leading-4 text-soft">
										{note.by ?? 'You'}, {when(note.at)}{#if note.chat}, <button type="button" class="link" onclick={() => onopen(note.chat)}>in a chat</button>{/if}
									</p>
								</div>
								<button type="button" class="small" aria-label="Edit" title="Edit" disabled={busy} onclick={() => write(note.id, note.text)}><Icon name="write" size={14} /></button>
								<button type="button" class="small" aria-label="Forget" title="Forget" disabled={busy} onclick={() => forget(note)}><Icon name="close" size={13} /></button>
							</div>
						{/if}
					</li>
				{:else}
					<li class="px-2 py-1 text-soft">Nothing yet. Agents add what they learn, such as a decision and its reason, and so can you.</li>
				{/each}
			</ul>
		</div>
		<div class="pick-foot">
			{#if editing === 'new'}{@render form('New note')}{:else}<button type="button" class="pick-row new" disabled={memory.full} onclick={() => write('new', '')}>{memory.full ? 'It’s full. Forget something first' : 'Add a note…'}</button>{/if}
		</div>
	{/if}
</div>

<style>
	.text {
		height: auto;
		padding-block: 6px;
		resize: none;
	}
	.note {
		border-radius: 8px;
	}
	.note:hover {
		background: color-mix(in oklab, var(--color-line) 50%, transparent);
	}
	.link {
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
	}
	.link:hover {
		color: var(--color-ink);
	}
	.small {
		position: relative;
		display: grid;
		flex: none;
		width: 24px;
		height: 24px;
		border-radius: 6px;
		place-items: center;
		color: var(--color-soft);
		cursor: pointer;
	}
	.small:enabled:hover {
		color: var(--color-ink);
	}
	.small:focus-visible,
	.link:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.new {
		width: 100%;
	}
	.new:enabled:hover {
		background: var(--color-line);
	}
	.new:disabled {
		cursor: default;
		opacity: 0.5;
	}
	@media (pointer: coarse) {
		.small {
			width: 40px;
			height: 40px;
		}
	}
</style>
