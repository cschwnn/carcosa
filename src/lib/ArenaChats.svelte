<script>
	import ArenaActions from './ArenaActions.svelte';
	import ArenaChat from './ArenaChat.svelte';
	import Icon from './Icon.svelte';
	import Message from './Message.svelte';
	import ProviderLogo from './ProviderLogo.svelte';
	import { halt } from './ask.js';
	import { reduced } from './browser.js';
	import { arena as arenas, isWorking, saysOf } from './settings/arena.svelte.js';
	import './menu.css';

	// The chats of one arena in columns, in the place of the conversation. The message box below is the chat's own.
	// In a window too narrow for that they're next to each other still, one at a time, with their names on top.
	let { arena, home, onopen, onview } = $props();

	let columns = $state();
	let at = $state(0); // the one that shows where there's only room for one

	const saying = $derived(arenas.saying?.id === arena.id ? [{ id: 'saying', text: arenas.saying.text, going: true }] : []);

	const goTo = (i) => columns.children[i]?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest', inline: 'start' });
</script>

{#snippet dot(entry)}
	{#if isWorking(entry)}<span class={['state', entry.state === 'waiting' ? 'waiting' : 'running']}></span>{/if}
{/snippet}

<div class="names" role="group" aria-label="Versions">
	{#each arena.entries as entry, i (entry.id)}
		<button type="button" class="name" aria-pressed={at === i} title="{entry.name}: {saysOf(arena, entry)}" onclick={() => goTo(i)}>
			<ProviderLogo id={entry.provider} size={13} />
			<span class="min-w-0 truncate">{entry.name}</span>
			{@render dot(entry)}
		</button>
	{/each}
</div>

<div bind:this={columns} class="columns" onscroll={() => (at = Math.round(columns.scrollLeft / columns.clientWidth))}>
	{#each arena.entries as entry, i (entry.id)}
		<section aria-label={entry.name}>
			<div class="top">
				<ProviderLogo id={entry.provider} size={14} />
				<h2 class="min-w-0 truncate font-medium">{entry.name}</h2>
				<span class={['ml-auto shrink-0 text-tiny', ['waiting', 'failed'].includes(entry.state) ? 'text-danger' : 'text-soft']} role="status">{saysOf(arena, entry)}</span>
				{@render dot(entry)}
				{#if entry.run && ['running', 'waiting'].includes(entry.state)}<button type="button" class="act" aria-label="Stop {entry.name}" title="Stop only this one" onclick={() => halt(entry.run)}><Icon name="stop" size={13} /></button>{/if}
			</div>
			{#if entry.chat}<ArenaChat id={entry.chat} run={entry.run} queued={[...(entry.queued ?? []), ...(!arena.kept || arena.kept === entry.id ? saying : [])]} {home} />
			{:else}
				<div class="mx-auto w-full max-w-[640px] flex-1 overflow-y-auto px-4 py-5">
					<Message text={arena.text} />
					<p class={['mt-6', entry.problem ? 'text-danger' : 'text-soft']}>{entry.problem || 'Begins once its copy of the project is there.'}</p>
				</div>
			{/if}
			<div class="bottom"><ArenaActions {arena} {entry} beside mirrored={i > 0 && i === arena.entries.length - 1} {onopen} {onview} /></div>
		</section>
	{/each}
</div>

<style>
	.names {
		display: none;
		height: 48px;
		flex: none;
		align-items: center;
		justify-content: center;
		gap: 2px;
		padding: 0 48px;
	}
	.name {
		position: relative;
		display: flex;
		min-width: 0;
		height: 32px;
		align-items: center;
		gap: 6px;
		padding: 0 10px;
		border-radius: 8px;
		color: var(--color-soft);
		font-size: var(--text-small);
		cursor: pointer;
	}
	.name::before {
		content: '';
		position: absolute;
		inset: -8px 0;
	}
	.name[aria-pressed='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.name:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.columns {
		display: grid;
		min-height: 0;
		flex: 1;
		grid-auto-columns: minmax(360px, 1fr);
		grid-auto-flow: column;
		grid-template-rows: minmax(0, 1fr);
		overflow: auto hidden;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}
	section {
		display: flex;
		min-width: 0;
		flex-direction: column;
	}
	section + section {
		border-left: 1px solid var(--color-line);
	}
	.top {
		display: flex;
		height: 48px;
		flex: none;
		align-items: center;
		gap: 8px;
		padding: 0 16px;
		font-size: var(--text-small);
	}
	section:first-child .top {
		padding-left: 52px; /* clear of the button for a new chat */
	}
	.bottom {
		width: 100%;
		max-width: 640px;
		flex: none;
		margin: 0 auto;
		padding: 4px 16px 0;
		font-size: var(--text-small);
	}
	.bottom:not(:has(button)) {
		display: none;
	}
	.act {
		position: relative;
		display: grid;
		width: 28px;
		height: 28px;
		flex: none;
		place-items: center;
		border-radius: 8px;
		color: var(--color-soft);
		cursor: pointer;
	}
	.act::before {
		content: '';
		position: absolute;
		inset: -8px;
	}
	.act:hover {
		color: var(--color-ink);
	}
	.act:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	@container (width < 760px) {
		.names {
			display: flex;
		}
		.top {
			display: none;
		}
		.columns {
			grid-auto-columns: 100%;
			scroll-snap-type: x mandatory;
		}
		section {
			scroll-snap-align: start;
			scroll-snap-stop: always;
		}
		section + section {
			border-left: 0;
		}
	}
</style>
