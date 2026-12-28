<script module>
	const drafts = new Map(); // comparison → what's typed for it, for when it's opened again
</script>

<script>
	import { onMount, untrack } from 'svelte';
	import ArenaActions from './ArenaActions.svelte';
	import ArenaChat from './ArenaChat.svelte';
	import Icon from './Icon.svelte';
	import Notice from './Notice.svelte';
	import ProviderLogo from './ProviderLogo.svelte';
	import { halt } from './ask.js';
	import { hasMouse, reduced } from './browser.js';
	import { arena as arenas, isWorking, saysOf, say, watch } from './settings/arena.svelte.js';
	import './menu.css';

	// The chats of one comparison side by side, over the open chat, with one message box for all of them.
	// In a window that got too narrow for that they're next to each other still, one at a time.
	let { id, home, onopen, onview, onclose } = $props();

	let words = $state(untrack(() => drafts.get(id) ?? ''));
	let field = $state();
	let columns = $state();

	const arena = $derived(arenas.all?.find((one) => one.id === id));
	const kept = $derived(arena?.entries.find((entry) => entry.id === arena.kept));
	const preparing = $derived(arena?.entries.some(({ state }) => state === 'preparing'));
	const sending = $derived(arenas.busy === `say ${id}`);
	const ready = $derived(Boolean(words.trim()) && !arenas.busy && !preparing);
	const everyone = $derived(arena?.entries.length === 2 ? 'both' : 'all of them');

	$effect(() => {
		if (words.trim()) drafts.set(id, words);
		else drafts.delete(id);
	});
	$effect(() => {
		if (arenas.all && !arena) onclose(); // deleted, here or on another device
	});

	async function send(event) {
		event?.preventDefault();
		if (!ready) return;
		const text = words;
		if ((await say(id, text.trim())) && words === text) words = '';
		field?.focus();
	}

	const goTo = (entry) => columns.querySelector(`[data-entry="${entry}"]`)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest', inline: 'start' });

	function onkeydown(event) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		if (!hasMouse() && !event.metaKey && !event.ctrlKey) return;
		event.preventDefault();
		send();
	}

	onMount(() => {
		field?.focus({ preventScroll: true });
		return watch();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	role="dialog"
	tabindex="-1"
	aria-label="Arena, side by side"
	class="arena"
	onkeydown={(event) => {
		if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
		event.stopPropagation();
		onclose();
	}}
>
	<header>
		<button type="button" class="act" aria-label="Back to the chat" title="Back to the chat" onclick={onclose}><Icon name="close" size={14} /></button>
		<h2 class="min-w-0 flex-1 truncate text-soft" title={arena?.text}>{arena?.text ?? 'Arena'}</h2>
		<!-- Only where one shows at a time. -->
		<div class="names">
			{#each arena?.entries ?? [] as { id, name } (id)}<button type="button" class="pick-choice" onclick={() => goTo(id)}>{name}</button>{/each}
		</div>
	</header>

	<div bind:this={columns} class="columns">
		{#each arena?.entries ?? [] as entry (entry.id)}
			<section data-entry={entry.id} aria-label={entry.name} class={[arena.kept === entry.id && 'own']}>
				<div class="top">
					<ProviderLogo id={entry.provider} size={14} />
					<h3 class="min-w-0 truncate font-medium">{entry.name}</h3>
					<span class={['ml-auto shrink-0 text-tiny', ['waiting', 'failed'].includes(entry.state) ? 'text-danger' : 'text-soft']} role="status">{saysOf(arena, entry)}</span>
					{#if isWorking(entry)}<span class={['state', entry.state === 'waiting' ? 'waiting' : 'running']}></span>{/if}
					{#if entry.run && ['running', 'waiting'].includes(entry.state)}<button type="button" class="act" aria-label="Stop {entry.name}" title="Stop" onclick={() => halt(entry.run)}><Icon name="stop" size={13} /></button>{/if}
				</div>
				{#if entry.chat}<ArenaChat id={entry.chat} run={entry.run} queued={entry.queued} {home} />
				{:else}<p class={['flex-1 px-4 py-5', entry.problem ? 'text-danger' : 'text-soft']}>{entry.problem || 'Its chat begins once the copy of the project is there.'}</p>{/if}
				<div class="bottom"><ArenaActions {arena} {entry} beside {onopen} {onview} /></div>
			</section>
		{/each}
	</div>

	<footer>
		{#if arenas.problem}<div class="mb-2"><Notice text={arenas.problem} onclose={() => (arenas.problem = '')} /></div>{/if}
		{#if kept}
			<p class="py-2 text-center text-small text-balance text-soft">{kept.name}’s version is in the project, not committed yet. Go on in its chat, or undo it to write to {everyone} again.</p>
		{:else}
			<form class="composer" onsubmit={send}>
				<textarea bind:this={field} bind:value={words} rows="2" readonly={sending} aria-label="Message to {everyone}" placeholder="Message {everyone}…" enterkeyhint="enter" {onkeydown}></textarea>
				<button type="submit" class="act round" aria-label="Send to {everyone}" title={preparing ? 'The copies are still being made' : `Send to ${everyone}`} disabled={!ready}><Icon name="send" size={15} /></button>
			</form>
		{/if}
	</footer>
</div>

<style>
	.arena {
		position: absolute;
		z-index: 2;
		inset: 0;
		display: flex;
		flex-direction: column;
		outline: none;
		background: var(--color-card);
		animation: arrive 180ms ease-out;
	}
	header {
		display: flex;
		flex: none;
		align-items: center;
		gap: 6px;
		padding: 6px 8px;
		font-size: var(--text-small);
	}
	.names {
		display: none;
		min-width: 0;
		gap: 4px;
		overflow-x: auto;
		scrollbar-width: none;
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
		border-block: 1px solid var(--color-line);
	}
	section {
		display: flex;
		min-width: 0;
		flex-direction: column;
	}
	section + section {
		border-left: 1px solid var(--color-line);
	}
	.top,
	.bottom {
		flex: none;
		padding: 6px 12px;
		font-size: var(--text-small);
	}
	.top {
		display: flex;
		min-height: 40px;
		align-items: center;
		gap: 8px;
		border-bottom: 1px solid var(--color-line);
	}
	.own .top {
		box-shadow: inset 0 2px var(--color-bloom);
	}
	.bottom:not(:has(button)) {
		display: none;
	}
	footer {
		width: 100%;
		max-width: 668px;
		flex: none;
		margin: 0 auto;
		padding: 10px 14px 14px;
	}
	.composer {
		display: flex;
		align-items: flex-end;
		gap: 4px;
		padding: 8px;
		border-radius: 16px;
		background: var(--color-field);
		box-shadow:
			0 0 0 1px var(--color-line),
			0 2px 8px rgb(0 0 0 / 0.025);
	}
	textarea {
		min-width: 0;
		max-height: 30cqh;
		flex: 1;
		field-sizing: content;
		padding: 2px 6px;
		background: transparent;
		outline: none;
		resize: none;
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
	.act:enabled:hover {
		color: var(--color-ink);
	}
	.act:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	.act.round,
	.act.round:enabled:hover {
		border-radius: 50%;
		background: var(--color-ink);
		color: var(--color-field);
	}
	.act.round:disabled {
		cursor: default;
		opacity: 0.22;
	}
	@container (width < 760px) {
		header h2 {
			display: none;
		}
		.names {
			display: flex;
		}
		.columns {
			grid-auto-columns: 100%;
			scroll-snap-type: x mandatory;
		}
		section {
			scroll-snap-align: start;
		}
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.arena {
			animation: none;
		}
	}
</style>
