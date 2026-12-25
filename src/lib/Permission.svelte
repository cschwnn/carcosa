<script module>
	// Letters that don't show, or that turn the text around them, could make something look harmless. So they're spelled out.
	const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu;
	const plain = (text) => String(text ?? '').replace(HIDDEN, (letter) => `\\u{${letter.codePointAt(0).toString(16)}}`);
	const DOES = { add: 'create', delete: 'delete', update: 'change', replace: 'replace' };
	const NOTE = { add: ', a new file', delete: ', deleted', replace: ', replacing all that’s in it' };
</script>

<script>
	// Something the model wants to do, and waits for the person to allow. `ask` is as in server/agents/codex.js.
	// Files are named from `folder`, the chat's own, so one that's elsewhere stands out by its whole path.
	let { ask, by, folder, home, onanswer } = $props();

	const EARLY = 400; // ms in which a click was meant for whatever was here before
	const shown = Date.now();
	let answered = $state(false);

	const base = (path) => path.split('/').filter(Boolean).pop();
	const within = (path) => (path.startsWith(`${folder}/`) ? plain(path.slice(folder.length + 1)) : short(path));
	const short = (path) => plain(`${path}/`.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);

	const title = $derived.by(() => {
		if (ask.kind === 'command') return 'run a command';
		if (ask.kind === 'tool') return ask.server ? `use ${plain(ask.tool)} from ${plain(ask.server)}` : `use ${plain(ask.tool)}`;
		const [first, ...more] = ask.files;
		return more.length ? `change ${more.length + 1} files` : `${DOES[first.what] ?? 'change'} ${plain(base(first.path))}`;
	});
	const input = $derived(ask.kind === 'tool' && Object.keys(ask.input ?? {}).length ? JSON.stringify(ask.input, null, 2) : '');

	function answer(yes) {
		if (answered || Date.now() - shown < EARLY) return;
		answered = true;
		onanswer(yes);
	}
</script>

<div data-reply role="group" aria-label="{by} wants to {title}" class="ask mt-2.5 rounded-[12px] bg-field p-3">
	<p class="font-medium [overflow-wrap:anywhere]">{by} wants to {title}</p>

	{#if ask.kind === 'command'}
		<pre class="box">{plain(ask.command)}</pre>
		<p class="small">In {short(ask.cwd)}, with everything your account can do.</p>
	{:else if ask.kind === 'change'}
		{#each ask.files as { path, what, diff, everywhere }, i (i)}
			<p class="small">{within(path)}{NOTE[what]}{everywhere ? ', everywhere it occurs' : ''}</p>
			{#if diff}
				<pre class="box">{#each diff.trimEnd().split('\n') as line, n (n)}<span class={{ plus: line[0] === '+', minus: line[0] === '-', at: line.startsWith('@@') }}>{plain(line) || ' '}</span>{/each}</pre>
			{/if}
		{/each}
	{:else if input}
		<pre class="box">{plain(input)}</pre>
	{/if}
	{#if ask.reason}<p class="small">It says: “{plain(ask.reason)}”</p>{/if}

	<div class="mt-3 flex justify-end gap-2">
		<button type="button" class="bg-line" disabled={answered} onclick={() => answer(false)}>Don’t allow</button>
		<button type="button" class="bg-ink text-field" disabled={answered} onclick={() => answer(true)}>Allow</button>
	</div>
</div>

<style>
	.ask {
		box-shadow: 0 0 0 1px var(--color-line);
		animation: arrive 200ms ease-out;
	}
	.box {
		overflow: auto;
		max-height: 260px;
		margin-top: 8px;
		padding: 8px 10px;
		border-radius: 8px;
		background: var(--color-card);
		font-family: inherit;
		font-size: 12px;
		line-height: 18px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		scrollbar-width: thin;
		scrollbar-color: var(--color-line) transparent;
	}
	.box span {
		display: block;
	}
	.plus {
		background: color-mix(in oklab, var(--color-bloom) 16%, transparent);
	}
	.minus {
		background: color-mix(in oklab, var(--color-danger) 14%, transparent);
	}
	.at {
		color: var(--color-soft);
	}
	.small {
		margin-top: 6px;
		color: var(--color-soft);
		font-size: 12px;
		line-height: 18px;
		overflow-wrap: anywhere;
	}
	button {
		height: 32px;
		padding: 0 12px;
		border-radius: 16px;
		cursor: pointer;
	}
	button:disabled {
		cursor: default;
		opacity: 0.5;
	}
	button:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: 2px;
	}
	@media (pointer: coarse) {
		button {
			height: 44px;
			padding: 0 16px;
			border-radius: 22px;
		}
	}
	@keyframes arrive {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ask {
			animation: none;
		}
	}
</style>
