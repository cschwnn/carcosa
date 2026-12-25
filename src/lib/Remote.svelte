<script module>
	let known = null; // what the server last said, to have something to show at once
</script>

<script>
	import { onMount } from 'svelte';
	import Glide from './Glide.svelte';
	import Icon from './Icon.svelte';

	// Remote access: the chat, and the web servers its agents have started, at addresses of their own that only one
	// person can open. Two switches, one for now and one for the next logins. Before that it has to be set up, once.

	const EVERY = 2000; // ms between looks while it's open
	let state = $state.raw(known);
	let problem = $state('');
	let busy = $state(''); // the switch that's on its way: on or login
	let stopping = $state(''); // the server that's being stopped, as `port folder`
	let leaving = $state(false); // asks before they cut off the connection they're using
	let setting = $state(false); // the setup is on its way
	let rekeying = $state(false); // they want another key
	let replaced = $state(false);
	let token = $state('');
	let email = $state('');
	let copied = $state(false);
	const working = $derived(setting || Boolean(state?.doing));

	const says = $derived(
		!state?.on ? 'Off. Nobody can reach this computer through it.' : state.connected ? `On via ${state.transport === 'websocket' ? 'WebSocket' : 'cloudflared'}. Only ${state.email} can sign in.${state.awake ? ' Keeps this computer awake.' : ''}` : state.problem || 'Connecting…'
	);
	// Opens Cloudflare's form with these filled in. What it doesn't know it leaves out, so the list stays next to it.
	const form = $derived(
		`https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=${encodeURIComponent(JSON.stringify((state?.permissions ?? []).map(({ key, type }) => ({ key, type: type === 'Admin' ? 'edit' : type.toLowerCase() }))))}&name=${encodeURIComponent('Local chat setup')}`
	);

	async function ask(method, body) {
		const response = await fetch('/api/remote', { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
		return said;
	}

	async function look() {
		const said = await ask('GET').catch(() => null);
		if (said && !busy && !stopping) state = known = said;
	}

	async function flip(which) {
		if (busy) return;
		if (which === 'on' && state.on && state.outside && !leaving) return (leaving = true);
		leaving = false;
		problem = '';
		busy = which;
		const before = state;
		state = { ...state, [which]: !state[which], ...(which === 'on' && { connected: false, problem: '', servers: [] }) };
		try {
			state = known = await ask('PUT', { [which]: !before[which] });
		} catch (cause) {
			state = before;
			problem = cause.message;
		}
		busy = '';
	}

	async function stop(port, folder) {
		if (stopping) return;
		problem = '';
		stopping = `${port} ${folder}`;
		try {
			state = known = await ask('DELETE', { port, folder });
		} catch (cause) {
			problem = cause.message;
		}
		stopping = '';
	}

	async function connect(event) {
		event.preventDefault();
		problem = '';
		setting = true;
		try {
			state = known = await ask('POST', state?.upgrade ? { token, upgrade: true } : { token, email });
			token = '';
		} catch (cause) {
			problem = cause.message;
			await look(); // it isn't being set up any more
		}
		setting = false;
	}

	async function replace(event) {
		event.preventDefault();
		problem = '';
		setting = true;
		try {
			state = known = await ask('POST', { token, rekey: true });
			token = '';
			rekeying = false;
			replaced = true;
		} catch (cause) {
			problem = cause.message;
			await look();
		}
		setting = false;
	}

	async function copy() {
		copied = await navigator.clipboard.writeText(state.url).then(() => true, () => false);
		setTimeout(() => (copied = false), 1500);
	}

	onMount(() => {
		look();
		const timer = setInterval(look, EVERY);
		return () => clearInterval(timer);
	});
</script>

{#snippet toggle(which, name, about, bad)}
	<button type="button" role="switch" disabled={working} aria-checked={state[which]} aria-busy={busy === which} class="line switchable" onclick={() => flip(which)}>
		<span class="min-w-0 flex-1">
			<span class="block">{name}</span>
			<span class={['block text-[11px] leading-4', bad ? 'text-danger' : 'text-soft']}>{about}</span>
		</span>
		<span class="switch" aria-hidden="true"></span>
	</button>
{/snippet}

<div class="pick-scroll remote relative isolate max-h-[inherit] p-1" aria-busy={!state}>
	<Glide rows=".switchable" rests={[':focus-visible']} />
	{#if problem}<p class="px-2.5 py-1.5 text-danger" role="alert">{problem}</p>{/if}
	{#if !state}
		<p class="px-2.5 py-1.5 text-soft">Looking…</p>
	{:else if state.ready}
		{@render toggle('on', 'Remote access', says, state.on && !state.connected && state.problem)}
		{#if leaving}
			<div class="grid gap-2 px-2.5 pt-1 pb-2" role="alertdialog" aria-label="Switch off remote access?">
				<p>You’re using it right now. This page will stop working, and you can only switch it on again at the computer.</p>
				<div class="flex justify-end gap-1.5">
					<button type="button" class="choice" onclick={() => (leaving = false)}>Cancel</button>
					<button type="button" class="choice sure" onclick={() => flip('on')}>Switch off</button>
				</div>
			</div>
		{/if}
		{@render toggle('login', 'Start at login', state.login ? 'Starts by itself when you log in to macOS, along with the chat.' : 'Stays off after a restart until you switch it on.')}

		{#if state.upgrade}
			<form class="grid min-w-0 gap-2 px-2.5 py-2" onsubmit={connect}>
				<p class="font-medium">Switch to WebSocket</p>
				<p class="text-soft">Use port 443 through your usual connection. Keep the same addresses, email and sign-in.</p>
				<p><a href={form} target="_blank" rel="noreferrer">Make a token</a> for this account with <strong>Workers Scripts · Edit</strong>. It’s used once to update the Workers and isn’t saved.</p>
				<input bind:value={token} type="password" required aria-label="Cloudflare token" placeholder="Cloudflare API token" autocomplete="off" spellcheck="false" disabled={working} />
				<div class="flex items-center justify-end gap-3">
					{#if working}<p class="min-w-0 flex-1 text-soft" role="status">{state.doing || 'Starting'}…</p>{/if}
					<button type="submit" class="choice go" disabled={working || !!busy || !token.trim()}>Switch to WebSocket</button>
				</div>
			</form>
		{/if}

		{#if state.on}
			<h2 class="head">Chat</h2>
			<div class="line">
				<a href={state.url} target="_blank" rel="noreferrer" class="min-w-0 flex-1 truncate">{state.url.slice(8)}</a>
				<button type="button" class="small" aria-label="Copy the address" title="Copy the address" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={14} /></button>
			</div>
			<h2 class="head">Servers of agents</h2>
			{#each state.servers as { port, name, folder, url } (`${port} ${folder}`)}
				<div class="line" title={folder}>
					<span class="min-w-0 flex-1">
						<span class="block truncate">{name} <span class="text-soft">:{port}</span></span>
						{#if url}
							<a href={url} target="_blank" rel="noreferrer" class="block truncate text-[11px] leading-4 text-soft">{url.slice(8)}</a>
						{:else}
							<span class="block text-[11px] leading-4 text-soft">All addresses are taken. Stop another server first.</span>
						{/if}
					</span>
					<button type="button" class="small" aria-label="Stop {name} on port {port}" title="Stop this server" aria-busy={stopping === `${port} ${folder}`} disabled={!!stopping} onclick={() => stop(port, folder)}><Icon name="stop" size={14} /></button>
				</div>
			{:else}
				<p class="px-2.5 pb-1.5 text-soft">None right now. One that an agent starts shows up here by itself.</p>
			{/each}
		{/if}

		{#if state.transport === 'websocket' && !state.outside}
			<h2 class="head">Connection key</h2>
			{#if rekeying}
				<form class="grid min-w-0 gap-2 px-2.5 pt-1 pb-2" onsubmit={replace}>
					<p class="text-soft">This computer proves who it is to Cloudflare with a key. If someone else may have seen it, replace it: the old one stops working. The connection drops for a moment.</p>
					<p><a href={form} target="_blank" rel="noreferrer">Make a token</a> for this account with <strong>Workers Scripts · Edit</strong>. It’s used once and isn’t saved.</p>
					<input bind:value={token} type="password" required aria-label="Cloudflare token" placeholder="Cloudflare API token" autocomplete="off" spellcheck="false" disabled={working} />
					<div class="flex items-center justify-end gap-1.5">
						{#if working}<p class="min-w-0 flex-1 text-soft" role="status">{state.doing || 'Starting'}…</p>{/if}
						<button type="button" class="choice" disabled={working} onclick={() => ([rekeying, token, problem] = [false, '', ''])}>Cancel</button>
						<button type="submit" class="choice go" disabled={working || !!busy || !token.trim()}>Replace key</button>
					</div>
				</form>
			{:else}
				<div class="line">
					<span class="min-w-0 flex-1 text-soft" role="status">{replaced ? 'Replaced. The old key doesn’t work any more.' : 'Replace it if someone may have seen it.'}</span>
					<button type="button" class="choice" disabled={working} onclick={() => ([rekeying, replaced] = [true, false])}>Replace key</button>
				</div>
			{/if}
		{/if}
	{:else if state.outside}
		<p class="px-2.5 py-1.5 text-soft">This can only be set up on the computer itself.</p>
	{:else}
		<form class="grid grid-cols-[minmax(0,1fr)] gap-2 px-2.5 py-1.5" onsubmit={connect}>
			<p class="font-medium">Reach this chat from anywhere</p>
			<p class="text-soft">Through your own Cloudflare account, at an address only you can open. The free plan is enough, and you don’t need a domain.</p>
			<ol class="grid list-decimal grid-cols-[minmax(0,1fr)] gap-1.5 pl-6">
				<li>In Cloudflare, switch on <a href="https://one.dash.cloudflare.com/" target="_blank" rel="noreferrer">Zero Trust</a> if you haven’t yet.</li>
				<li>
					<a href={form} target="_blank" rel="noreferrer">Make a token</a> for your account. Check that it has all of these, and let it expire tomorrow:
					<ul class="mt-1 text-[11px] leading-4 text-soft">
						{#each state.permissions as { name, type } (name)}<li>{name}: {type}</li>{/each}
					</ul>
				</li>
				<li>Paste it here, with the one email address that may sign in. The token is used once and not kept.</li>
			</ol>
			<input bind:value={token} type="password" required aria-label="Cloudflare token" placeholder="Token" autocomplete="off" spellcheck="false" disabled={working} />
			<input bind:value={email} type="email" required aria-label="Your email" placeholder="Your email" autocomplete="email" disabled={working} />
			<p class="text-soft">Whoever can sign in there can use this computer as you. Protect your Cloudflare and email accounts with a second factor.</p>
			<div class="flex items-center justify-end gap-3">
				{#if working}<p class="min-w-0 flex-1 text-soft" role="status">{state.doing || 'Starting'}…</p>{/if}
				<button type="submit" class="choice go" disabled={working || !token.trim() || !email.trim()}>Set up</button>
			</div>
		</form>
	{/if}
</div>

<style>
	/* Safari takes more room for the bar than it leaves in the layout, and the fields would be cut off. */
	.remote {
		padding-right: 4px;
		scrollbar-gutter: auto;
	}
	.line {
		display: flex;
		width: 100%;
		min-height: 34px;
		align-items: center;
		gap: 12px;
		padding: 5px 10px;
		border-radius: 10px;
		text-align: left;
	}
	.switchable {
		cursor: pointer;
	}
	.remote > :global(.pick-glide) {
		border-radius: 10px;
	}
	.head {
		padding: 8px 10px 2px;
		color: var(--color-soft);
		font-size: 11px;
	}
	a {
		text-decoration: underline;
		text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
		text-underline-offset: 3px;
	}
	a:hover {
		text-decoration-color: currentColor;
	}
	.small {
		display: grid;
		flex: none;
		width: 24px;
		height: 24px;
		place-items: center;
		border-radius: 7px;
		color: var(--color-soft);
		cursor: pointer;
	}
	.small:hover:enabled {
		color: var(--color-ink);
	}
	.small:disabled {
		cursor: default;
		opacity: 0.35;
	}
	.switch {
		position: relative;
		flex: none;
		width: 22px;
		height: 13px;
		border-radius: 7px;
		background: color-mix(in srgb, var(--color-soft) 38%, transparent);
		transition: background-color 180ms;
	}
	.switch::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 2px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--color-field);
		transition: translate 180ms cubic-bezier(0.2, 0.7, 0.3, 1);
	}
	[aria-checked='true'] > .switch {
		background: var(--color-bloom);
	}
	[aria-checked='true'] > .switch::after {
		translate: 9px;
	}
	input {
		width: 100%;
		min-width: 0;
		height: 32px;
		padding: 0 10px;
		border-radius: 10px;
		background: var(--color-line);
		outline: none;
	}
	.choice {
		height: 28px;
		flex: none;
		padding: 0 12px;
		border-radius: 14px;
		background: var(--color-line);
		cursor: pointer;
	}
	.choice.go {
		background: var(--color-ink);
		color: var(--color-field);
	}
	.choice.sure {
		background: var(--color-danger);
		color: var(--color-field);
	}
	.choice:disabled {
		cursor: default;
		opacity: 0.35;
	}
	button:focus-visible,
	input:focus-visible,
	a:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	@media (pointer: coarse) {
		.line,
		.choice,
		input {
			min-height: 44px;
		}
		input {
			font-size: 16px;
		}
		.small {
			width: 44px;
			height: 44px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.switch,
		.switch::after {
			transition: none;
		}
	}
</style>
