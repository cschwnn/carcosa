<script>
	import { onMount, untrack } from 'svelte';
	import Icon from './Icon.svelte';
	import Permission from './Permission.svelte';
	import { asJson, hasMouse, sends } from './browser.js';
	import { asFiles } from './view.js';
	import './menu.css';

	let { places, place, turn, folder, home, onplace, onsend, ondecide, onclose } = $props();

	const TIME = 9000;
	const SILENT = 7000;

	let address = $state('');
	let problem = $state('');
	let count = $state(0);
	let there = $state(null);
	let quiet = $state(false);
	let choosing = $state(false);
	let chosen = $state.raw(null);
	let words = $state('');
	let busy = $state(false);
	let narrow = $state(false);
	let frame = $state();
	let field = $state();
	let taking;

	const now = $derived(places.find(({ key }) => key === place) ?? places[0]);
	let before = $state();
	$effect.pre(() => {
		turn?.id;
		untrack(() => turn && turn.status !== 'running' && (before = turn.id));
	});
	const live = $derived(turn && (turn.id !== before || turn.status === 'running') ? turn : null);
	const step = $derived(live?.status === 'running' ? (live.writing ? 'Writing the reply' : (live.stages.at(-1)?.text ?? 'Starting')) : '');

	$effect(() => {
		const { port, folder } = now ?? {};
		if (!port) return;
		let gone = false;
		[address, problem, there, chosen, choosing] = ['', '', null, null, false];
		(async () => {
			const response = await fetch('/api/views', asJson('POST', { port, folder })).catch(() => null);
			const said = await response?.json().catch(() => null);
			if (gone) return;
			if (response?.ok) address = said.address;
			else problem = said?.message ?? 'The chat server didn’t answer.';
		})();
		return () => (gone = true);
	});

	$effect(() => {
		quiet = false;
		if (!address || there) return;
		count;
		const timer = setTimeout(() => (quiet = true), SILENT);
		return () => clearTimeout(timer);
	});

	const tell = (what, more) => frame?.contentWindow?.postMessage({ carcosa: what, ...more }, new URL(address).origin);

	function onmessage({ source, origin, data }) {
		if (!frame || source !== frame.contentWindow || origin !== new URL(address).origin || typeof data?.carcosa !== 'string') return;
		if (data.carcosa === 'here') there = { path: String(data.path ?? '').slice(0, 200) };
		if (data.carcosa === 'escape') escape();
		if (data.carcosa === 'taken' && data.id === taking?.id) taking.done(data);
		if (data.carcosa === 'chosen') {
			const { name, text, up, down } = data;
			chosen = name ? { name: String(name).slice(0, 80), text: String(text ?? '').slice(0, 80), up: up === true, down: down === true } : null;
			choosing = false;
			if (chosen) {
				problem = '';
				if (hasMouse()) field.focus({ preventScroll: true });
			}
		}
	}

	function choose() {
		choosing = !choosing;
		chosen = null;
		tell(choosing ? 'choose' : 'stop');
	}

	function escape() {
		if (!choosing && !chosen) return onclose();
		[choosing, chosen] = [false, null];
		tell('stop');
	}

	function reload() {
		[there, chosen, choosing] = [null, null, false];
		count++;
	}

	function describe() {
		const id = crypto.randomUUID();
		return new Promise((done) => {
			taking = { id, done };
			tell('take', { id });
			setTimeout(done, TIME, null);
		});
	}

	async function send() {
		const text = words.trim();
		if (!text || busy) return;
		busy = true;
		problem = '';
		const said = chosen && (await describe());
		busy = false;
		if (chosen && !said?.about) return (problem = 'The page didn’t say what you marked. Load it again and point once more.');
		onsend(text, said ? asFiles(said, now.port) : []);
		[words, chosen] = ['', null];
		tell('stop');
	}

	function onkeydown(event) {
		if (!sends(event)) return;
		event.preventDefault();
		send();
	}

	onMount(() => {
		const back = document.activeElement;
		return () => back?.focus?.({ preventScroll: true });
	});
</script>

<svelte:window
	{onmessage}
	onkeydowncapture={(event) => {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		escape();
	}}
/>

<div role="dialog" aria-label="The page it’s working on" class="viewer">
	<header>
		<button type="button" class="act" aria-label="Back to the chat" title="Back to the chat" onclick={onclose}><Icon name="close" size={14} /></button>
		{#if places.length > 1}
			<div class="places" role="tablist" aria-label="Versions">
				{#each places as { key, name } (key)}
					<button type="button" role="tab" aria-selected={key === now?.key} class="place" onclick={() => onplace(key)}>{name}</button>
				{/each}
			</div>
		{:else}
			<span class="min-w-0 flex-1 truncate text-soft">{now?.name}{there?.path && there.path !== '/' ? ` ${there.path}` : ''}</span>
		{/if}
		<button type="button" class="act wide" aria-label="As on a phone" title="As on a phone" aria-pressed={narrow} onclick={() => (narrow = !narrow)}><Icon name="phone" /></button>
		<button type="button" class="act" aria-label="Load again" title="Load again" onclick={reload}><Icon name="again" /></button>
	</header>

	<div class={['stage', narrow && 'narrow']}>
		{#if address}
			{#key `${address} ${count}`}
				<iframe bind:this={frame} src={address} title={now?.name} sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"></iframe>
			{/key}
		{/if}
		{#if quiet && !problem}
			<div class="note">
				{#if address.startsWith('https:')}
					<p>Nothing has come from this page yet. From outside each address wants its own sign-in, once: <a href={address} target="_blank" rel="noreferrer">open it by itself</a>, then load it again here.</p>
				{:else}<p>Nothing has come from this page yet. It may still be starting.</p>{/if}
				<button type="button" class="pick-choice" onclick={reload}>Load again</button>
			</div>
		{/if}
	</div>

	<footer>
		{#if problem}<p class="px-2 text-danger" role="alert">{problem}</p>{/if}
		{#each live?.asks ?? [] as question (question.id)}
			<div class="ask"><Permission ask={question} by={live.about?.by ?? 'The model'} {folder} {home} onanswer={(yes) => ondecide(live, question, yes)} /></div>
		{/each}
		{#if live && !live.asks?.length}
			<p class={['news', live.error ? 'text-danger' : 'text-soft']} role="status">
				{#if step}<span class="state running"></span><span class="truncate">{step}</span>{:else}<span class="words">{live.error ?? (live.reply.trim() || 'Stopped')}</span>{/if}
			</p>
		{/if}
		<form
			class="field"
			onsubmit={(event) => {
				event.preventDefault();
				send();
			}}
		>
			{#if chosen}
				<div class="flex items-center gap-1 pb-1.5">
					<span class="chosen"><Icon name="aim" size={13} /><span class="truncate">{chosen.name}{chosen.text ? ` “${chosen.text}”` : ''}</span></span>
					<button type="button" class="act small" aria-label="What it’s in" title="What it’s in" disabled={!chosen.up} onclick={() => tell('up')}><span class="block -rotate-90"><Icon name="more" size={12} /></span></button>
					<button type="button" class="act small" aria-label="Back in" title="Back in" disabled={!chosen.down} onclick={() => tell('down')}><span class="block rotate-90"><Icon name="more" size={12} /></span></button>
					<button type="button" class="act small" aria-label="Nothing marked" title="Nothing marked" onclick={escape}><Icon name="close" size={12} /></button>
				</div>
			{/if}
			<div class="flex items-end gap-1">
				<button type="button" class={['act aim', choosing && 'on']} aria-pressed={choosing} aria-label="Point at something" title="Point at something" disabled={!there} onclick={choose}><Icon name="aim" size={17} /></button>
				<textarea bind:this={field} bind:value={words} rows="1" enterkeyhint="send" aria-label="What should change" placeholder={choosing ? 'Now tap what you mean' : chosen ? 'What should change here?' : 'Point at it, or just say it'} {onkeydown}></textarea>
				<button type="submit" class="act round" aria-label="Send" title="Send" disabled={busy || !words.trim()}><Icon name="send" size={15} /></button>
			</div>
		</form>
	</footer>
</div>

<style>
	.viewer {
		position: absolute;
		z-index: 3;
		inset: 0;
		display: flex;
		flex-direction: column;
		background: var(--color-card);
		font-size: var(--text-small);
		line-height: 1.5;
		animation: arrive 180ms ease-out;
	}
	header {
		display: flex;
		flex: none;
		align-items: center;
		gap: 4px;
		padding: 6px 8px;
	}
	.places {
		display: flex;
		min-width: 0;
		flex: 1;
		gap: 4px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.place {
		flex: none;
		height: 28px;
		padding: 0 10px;
		border-radius: 14px;
		color: var(--color-soft);
		white-space: nowrap;
		cursor: pointer;
	}
	.place[aria-selected='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.stage {
		position: relative;
		display: flex;
		min-height: 0;
		flex: 1;
		justify-content: center;
		margin: 0 8px;
		border-radius: 12px;
		box-shadow: 0 0 0 1px var(--color-line);
		overflow: hidden;
	}
	iframe {
		width: 100%;
		height: 100%;
		border: 0;
		background: #fff;
		color-scheme: normal;
	}
	.narrow iframe {
		max-width: 390px;
	}
	.narrow {
		background: var(--color-line);
	}
	.note {
		position: absolute;
		inset: auto 12px 12px;
		display: flex;
		max-width: 420px;
		align-items: center;
		gap: 12px;
		padding: 10px 12px;
		border-radius: 12px;
		margin-inline: auto;
		background: var(--color-field);
		box-shadow:
			0 0 0 1px var(--color-line),
			0 12px 32px rgb(0 0 0 / 0.15);
	}
	.note a {
		text-decoration: underline;
	}
	footer {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		width: 100%;
		max-width: 656px;
		flex: none;
		gap: 6px;
		padding: 8px;
		margin-inline: auto;
	}
	.ask {
		overflow-y: auto;
		max-height: 45dvh;
		padding: 0 1px 1px;
	}
	.news {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 8px;
		padding: 0 8px;
	}
	.words {
		overflow-y: auto;
		max-height: 72px;
		white-space: pre-line;
		overflow-wrap: anywhere;
		scrollbar-width: none;
	}
	.field {
		padding: 6px;
		border-radius: 16px;
		background: var(--color-field);
		box-shadow: 0 0 0 1px var(--color-line);
	}
	textarea {
		min-width: 0;
		max-height: 120px;
		flex: 1;
		padding: 5px 4px;
		background: none;
		field-sizing: content;
		font-size: var(--text-main);
		outline: none;
		resize: none;
	}
	.chosen {
		display: flex;
		min-width: 0;
		height: 26px;
		align-items: center;
		gap: 6px;
		padding: 0 10px 0 7px;
		border-radius: 13px;
		margin-right: auto;
		background: color-mix(in srgb, #e5342b 12%, transparent);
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
		inset: -6px -2px;
	}
	.act:enabled:hover,
	.act[aria-pressed='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.act.aim.on {
		background: var(--color-bloom);
		color: var(--color-field);
	}
	.act.small {
		width: 24px;
		height: 24px;
	}
	.act.round,
	.act.round:enabled:hover {
		border-radius: 50%;
		background: var(--color-ink);
		color: var(--color-field);
	}
	.act:disabled {
		cursor: default;
		opacity: 0.3;
	}
	button:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: 1px;
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	@media (width < 520px) {
		.wide {
			display: none;
		}
	}
	@media (pointer: coarse) {
		footer {
			padding-bottom: max(8px, var(--safe-bottom));
		}
		.act:not(.small) {
			width: 40px;
			height: 40px;
		}
		.act.small {
			width: 34px;
			height: 34px;
		}
		textarea {
			padding-block: 10px;
			font-size: var(--text-main);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.viewer {
			animation: none;
		}
	}
</style>
