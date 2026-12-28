<script>
	import { onMount, tick } from 'svelte';
	import Flower from '#lib/Flower.svelte';
	import Loading from '#lib/Loading.svelte';
	import Icon from '#lib/Icon.svelte';
	import Markdown from '#lib/Markdown.svelte';
	import Notice from '#lib/Notice.svelte';
	import { listen } from '#lib/ask.js';
	import { asJson, hasMouse } from '#lib/browser.js';

	const KEPT = 'carcosa.friend';
	const EVERY = 30_000;
	const OVER = 'This link doesn’t work any more. Ask for a new one.';

	const kept = (() => {
		try {
			return JSON.parse(localStorage.getItem(KEPT)) ?? {};
		} catch {
			return {};
		}
	})();

	let turns = $state(kept.turns ?? []);
	let choice = $state(kept.choice ?? '');
	let programs = $state.raw(null);
	let until = $state(0);
	let folder = $state(null);
	let over = $state(false);
	let lost = $state(false);
	let text = $state('');
	let run = $state('');
	let stopping = null;
	let field = $state();
	let list = $state();

	const keyOf = (provider, model) => JSON.stringify([provider, model]);
	const options = $derived((programs ?? []).flatMap(({ id, models }) => models.map((model) => ({ key: keyOf(id, model.id), name: model.name }))));
	const picked = $derived(options.find(({ key }) => key === choice) ?? options[0]);
	const ready = $derived(Boolean(picked && text.trim() && !run && !over));
	const time = $derived(until && new Intl.DateTimeFormat(undefined, { ...(until - Date.now() > 12 * 3600_000 && { weekday: 'short' }), hour: '2-digit', minute: '2-digit' }).format(until));

	const keep = () => localStorage.setItem(KEPT, JSON.stringify({ turns, choice }));

	async function look() {
		const response = await fetch('/api/friend').catch(() => null);
		if (response?.status === 403) return end();
		lost = !response?.ok;
		if (response?.ok) ({ until, folder, programs } = await response.json());
	}

	function end() {
		over = true;
		stopping?.abort();
	}

	function resize() {
		field.style.height = 'auto';
		field.style.height = `${field.scrollHeight}px`;
	}

	async function down() {
		await tick();
		list?.scrollTo({ top: list.scrollHeight });
	}

	async function send() {
		if (!ready) return;
		const [provider, model] = JSON.parse(picked.key);
		const earlier = turns.filter(({ reply }) => reply).map(({ text, reply }) => ({ text, reply }));
		run = crypto.randomUUID();
		turns.push({ id: run, text: text.trim(), reply: '', steps: [], problem: '' });
		const turn = turns.at(-1);
		text = '';
		await tick();
		resize();
		down();
		stopping = new AbortController();
		try {
			const response = await fetch('/api/friend/chat', { ...asJson('POST', { run, provider, model, text: turn.text, earlier }), signal: stopping.signal });
			if (response.status === 403) end();
			await listen(response, (event) => {
				const near = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
				if (event.type === 'text') turn.reply += event.delta;
				if (event.type === 'stage' && ['tool', 'note'].includes(event.kind)) turn.steps.push(event.text);
				if (event.type === 'error') turn.problem = event.message;
				if (near) down();
			});
		} catch (cause) {
			if (!stopping.signal.aborted) turn.problem = cause.message;
			look();
		}
		run = '';
		keep();
		down();
	}

	function stop() {
		fetch(`/api/friend/chat/${run}`, { method: 'DELETE' }).catch(() => {});
		stopping?.abort();
	}

	function fresh() {
		if (run) stop();
		turns = [];
		keep();
		field.focus();
	}

	function onkeydown(event) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		if (!hasMouse() && !event.metaKey && !event.ctrlKey) return;
		event.preventDefault();
		send();
	}

	onMount(() => {
		look();
		down();
		if (hasMouse()) field.focus();
		const timer = setInterval(look, EVERY);
		return () => clearInterval(timer);
	});

	$effect(() => {
		if (!until || over) return;
		const timer = setTimeout(end, Math.max(0, until - Date.now()));
		return () => clearTimeout(timer);
	});
</script>

<svelte:head><title>carcosa</title></svelte:head>

<div class="flex h-dvh flex-col text-main">
	<header class="flex h-12 flex-none items-center gap-2 px-2">
		<button type="button" class="tool" aria-label="New chat" title="New chat" disabled={!turns.length || over} onclick={fresh}><Icon name="write" size={17} /></button>
		<p class="ml-auto px-2 text-small text-soft">{over ? 'Link ended' : time ? `Works until ${time}` : ''}</p>
	</header>

	<main bind:this={list} class="min-h-0 flex-1 overflow-y-auto px-4">
		<div class="mx-auto flex min-h-full max-w-[640px] flex-col gap-5 pb-6">
			{#each turns as turn (turn.id)}
				<section class="grid gap-3">
					<p class="ml-auto max-w-[90%] rounded-[12px] bg-bubble px-2.5 py-1.5 [overflow-wrap:anywhere] whitespace-pre-wrap">{turn.text}</p>
					{#if turn.steps.length}<ul class="grid gap-0.5 text-small text-soft">{#each turn.steps as step, i (i)}<li class="[overflow-wrap:anywhere]">{step}</li>{/each}</ul>{/if}
					{#if turn.reply}<Markdown text={turn.reply} live={turn.id === run} />{/if}
					{#if turn.id === run && !turn.reply}<div class="size-5 text-bloom" role="status" aria-label="Replying"><Flower pulsing /></div>{/if}
					{#if turn.problem}<Notice failed text={turn.problem} />{/if}
				</section>
			{:else}
				<div class="m-auto grid justify-items-center gap-3 text-center">
					<div class="size-9 text-bloom"><Flower /></div>
					<h1 class="text-[1.25rem]">Ask a model on a friend’s computer</h1>
					<p class="max-w-[40ch] text-small text-soft">{folder ? `It can read and change the files in the folder “${folder}”, and nothing else there.` : 'It only talks. It can’t see files there.'} This chat is kept only in your browser.</p>
				</div>
			{/each}
		</div>
	</main>

	<div class="flex-none px-4 pb-[max(16px,env(safe-area-inset-bottom))]">
		<div class="mx-auto grid max-w-[640px] gap-2">
			{#if over}<Notice text={OVER} />{:else if lost}<Notice text="The computer isn’t answering right now." action={{ name: 'Try again', run: look }} />{/if}
			<form class="box" onsubmit={(event) => (event.preventDefault(), send())}>
				<textarea bind:this={field} bind:value={text} rows="1" maxlength="20000" aria-label="Message" placeholder="Message" disabled={over} oninput={resize} {onkeydown}></textarea>
				<div class="flex items-center gap-2">
					{#if picked}
						<label class="flex min-w-0 flex-1 items-center gap-1 text-small text-soft">
							Ask
							<select class="min-w-0 truncate text-ink" value={picked.key} disabled={over} onchange={(event) => ((choice = event.currentTarget.value), keep())}>
								{#each programs as { id, name, models } (id)}
									<optgroup label={name}>{#each models as model (model.id)}<option value={keyOf(id, model.id)}>{model.name}</option>{/each}</optgroup>
								{/each}
							</select>
						</label>
						{#if folder}<span class="flex min-w-0 items-center gap-1 text-small text-soft"><Icon name="folder" size={14} /><span class="truncate">{folder}</span></span>{/if}
					{:else}
						{#if programs || over || lost}<p class="flex-1 text-small text-soft">{programs ? 'No model is running there right now.' : ''}</p>
						{:else}<Loading what="models" class="flex-1 text-small" />{/if}
					{/if}
					{#if run}
						<button type="button" class="send" aria-label="Stop" title="Stop" onclick={stop}><Icon name="stop" size={14} /></button>
					{:else}
						<button type="submit" class="send" aria-label="Send" title="Send" disabled={!ready}><Icon name="send" size={15} /></button>
					{/if}
				</div>
			</form>
		</div>
	</div>
</div>

<style>
	.box {
		display: grid;
		gap: 6px;
		padding: 10px 8px 8px 12px;
		border-radius: 18px;
		background: var(--color-field);
		box-shadow: 0 0 0 1px var(--color-line);
	}
	textarea {
		max-height: 40dvh;
		resize: none;
		background: none;
		outline: none;
	}
	select {
		min-height: 28px;
		outline-offset: 2px;
		background: none;
		cursor: pointer;
	}
	.tool,
	.send {
		display: grid;
		flex: none;
		place-items: center;
		cursor: pointer;
	}
	.tool {
		width: 36px;
		height: 36px;
		border-radius: 10px;
		color: var(--color-soft);
	}
	.tool:hover:enabled {
		color: var(--color-ink);
	}
	.send {
		width: 30px;
		height: 30px;
		border-radius: 50%;
		background: var(--color-ink);
		color: var(--color-field);
	}
	@media (pointer: coarse) {
		.tool {
			width: 44px;
			height: 44px;
		}
		.send {
			width: 40px;
			height: 40px;
		}
	}
	button:disabled {
		cursor: default;
		opacity: 0.35;
	}
	button:focus-visible,
	select:focus-visible {
		outline: 2px solid var(--color-ink);
	}
</style>
