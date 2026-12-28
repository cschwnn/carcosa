<script>
	import { untrack } from 'svelte';
	import Loading from './Loading.svelte';
	import Markdown from './Markdown.svelte';
	import Message from './Message.svelte';
	import Notice from './Notice.svelte';
	import Permission from './Permission.svelte';
	import Status from './Status.svelte';
	import { allow, rejoin } from './ask.js';
	import { get } from './history.js';
	import { finish, fresh, hear } from './turn.js';

	// The saved chat of one version in the arena, as it goes on. `run` is its latest reply, and `queued` what waits until that's done.
	let { id, run, queued = [], home } = $props();

	let chat = $state(null);
	let gone = $state(false);
	let scroller = $state();
	let content = $state();
	let pinned = true; // following the bottom of the conversation

	const wait = (ms) => new Promise((done) => setTimeout(done, ms));

	// Loads it again for every new reply, and follows that one from its beginning until it's done.
	$effect(() => {
		run;
		if (!id) return;
		const leaves = new AbortController();
		untrack(() => follow(id, leaves.signal));
		return () => leaves.abort();
	});

	async function follow(id, signal) {
		let lost = 0; // how often the server didn't know a reply that's still in progress, going by the saved chat
		for (let tries = 0; !signal.aborted; tries++) {
			const saved = await get(id);
			if (signal.aborted) return;
			gone = !saved && !chat;
			if (saved) {
				chat = saved;
				const turn = chat.turns.at(-1);
				if (turn?.status !== 'running') return;
				if (lost > 1) return finish(turn, 'stopped'); // the server ended in the middle of it
				const problem = await listen(turn, signal);
				if (!problem || signal.aborted) return;
				if (problem.gone) lost++;
			}
			await wait(Math.min(500 * (tries + 1), 5000));
		}
	}

	function listen(turn, signal) {
		const { text, files, command, mode, began, by, about } = turn;
		let begun = false;
		const on = (event) => {
			if (signal.aborted) return;
			if (!begun) Object.assign(turn, fresh(text, files), { run: turn.run, command, mode, began, by, about: { by: about?.by } }); // it's told from the beginning
			begun = true;
			hear(chat, turn, event, { provider: by, by: about?.by });
		};
		return rejoin(turn.run, on, signal).then(
			() => null,
			(problem) => problem
		);
	}

	$effect(() => {
		if (!content) return;
		const growth = new ResizeObserver(() => {
			if (pinned) scroller.scrollTop = scroller.scrollHeight;
		});
		growth.observe(content);
		return () => growth.disconnect();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div bind:this={scroller} role="log" tabindex="0" aria-label="Conversation" aria-busy={chat?.turns.at(-1)?.status === 'running'} class="thread" onscroll={() => (pinned = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40)}>
	<div bind:this={content} class="mx-auto max-w-[640px] px-4 py-5">
		{#if gone}<p class="text-soft">This chat was deleted.</p>
		{:else if !chat}<Loading what="the chat" class="" />{/if}
		{#each chat?.turns ?? [] as turn, i (turn.id)}
			{const latest = $derived(i === chat.turns.length - 1)}
			<div class="mt-7 first:mt-0">
				{#if turn.text}<Message text={turn.text} command={turn.command} />{/if}
				{#each turn.added ?? [] as { id, text } (id)}{#if text}<div class="mt-1.5"><Message {text} /></div>{/if}{/each}
				<div class="mt-6"><Status {turn} pulsing={latest && turn.status === 'running'} /></div>
				{#if turn.reply}<div class="mt-2.5 leading-[1.55]"><Markdown text={turn.reply} live={turn.status === 'running'} /></div>{/if}
				{#each turn.asks ?? [] as question (question.id)}
					<Permission ask={question} by={turn.about?.by ?? 'The model'} folder={chat.folder} {home} onanswer={(yes) => allow(turn.run, question.id, yes)} />
				{/each}
				{#if turn.error}<div class="mt-2.5"><Notice text={turn.error} failed /></div>{/if}
			</div>
		{/each}
		{#each queued as message (message.id)}
			<div class="mt-7 opacity-60"><Message text={message.text} /><p class="mt-1 text-right text-tiny text-soft">{message.going ? 'Sending…' : 'Goes out after this reply'}</p></div>
		{/each}
	</div>
</div>

<style>
	.thread {
		min-height: 0;
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--color-line) transparent;
		mask: linear-gradient(transparent, #000 14px calc(100% - 14px), transparent);
	}
	.thread:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
</style>
