<script module>
	import { api, asJson, copyText } from '../browser.js';

	let known = null; // what the server last said, to have something to show at once

	async function ask(method, body) {
		const response = await api('/api/remote', body && asJson(method, body)).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
		return said;
	}

	export async function prepare() {
		known ??= await ask().catch(() => null);
	}
</script>

<script>
	import { onMount } from 'svelte';
	import Glide from '../Glide.svelte';
	import Icon from '../Icon.svelte';
	import '../menu.css';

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

	const failed = $derived(Boolean(state?.on && !state.connected && state.problem));
	const status = $derived(!state?.on ? 'Off' : state.connected ? 'Connected' : failed ? 'Not connected' : 'Connecting…');
	const note = $derived(
		working
			? `${state?.doing || 'Starting'}…`
			: failed
				? state.problem
				: state?.on
					? `Only ${state.email} can sign in.${state.awake ? ' This computer stays awake.' : ''}`
					: 'Nobody can reach this computer from outside.'
	);
	// Opens Cloudflare's form with these filled in. What it doesn't know it leaves out, so the list stays next to it.
	const form = $derived(
		`https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=${encodeURIComponent(JSON.stringify((state?.permissions ?? []).map(({ key, type }) => ({ key, type: type.toLowerCase() }))))}&name=${encodeURIComponent('Local chat setup')}`
	);

	async function look() {
		const said = await ask().catch(() => null);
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

	async function submit(event, body, done) {
		event.preventDefault();
		problem = '';
		setting = true;
		try {
			state = known = await ask('POST', { token, ...body });
			token = '';
			done?.();
		} catch (cause) {
			problem = cause.message;
			await look(); // it isn't being set up any more
		}
		setting = false;
	}

	const connect = (event) => submit(event, { email });
	const replace = (event) => submit(event, { rekey: true }, () => ([rekeying, replaced] = [false, true]));

	async function copy() {
		copied = await copyText(state.url);
		setTimeout(() => (copied = false), 1500);
	}

	onMount(() => {
		look();
		const timer = setInterval(look, EVERY);
		return () => clearInterval(timer);
	});
</script>

{#snippet toggle(which, name, about, bad)}
	<button type="button" role="switch" disabled={working} aria-checked={state[which]} aria-busy={busy === which} aria-label="{name}. {about}" class="pick-row row" onclick={() => flip(which)}>
		<span class="min-w-0 flex-1 truncate">{name}</span>
		<span class={['shrink-0 text-[11px]', bad ? 'text-danger' : 'text-soft']}>{about}</span>
		<span class="pick-switch" aria-hidden="true"></span>
	</button>
{/snippet}

{#snippet secret()}
	<input class="pick-field" bind:value={token} type="password" required aria-label="Cloudflare token" placeholder="Cloudflare API token" autocomplete="off" spellcheck="false" disabled={working} />
{/snippet}

{#snippet trouble()}
	{#if problem}<p class="text-danger" role="alert">{problem}</p>{/if}
{/snippet}

<div class="flex min-h-0 flex-1 flex-col" aria-busy={!state}>
	{#if !state}
		<p class="px-3 py-2 text-soft">Looking…</p>
	{:else if state.ready}
		<div class="pick-scroll relative isolate min-h-0 flex-1 p-1">
			<Glide rests={[':focus-visible']} />
			<p class={['px-2 pt-1 pb-1 text-[11px] leading-4', (problem && !rekeying) || (failed && !working) ? 'text-danger' : 'text-soft']} role={problem && !rekeying ? 'alert' : 'status'}>
				{(!rekeying && problem) || note}
			</p>
			{@render toggle('on', 'Remote access', status, failed)}
			{@render toggle('login', 'Start at login', state.login ? 'Along with the chat' : 'Off after a restart')}

			{#if state.on}
				<section aria-label="Address of this chat">
					<h2 class="head">Address of this chat</h2>
					<div class="flex items-center">
						<a href={state.url} target="_blank" rel="noreferrer" class="pick-row row"><span class="truncate">{state.url.slice(8)}</span></a>
						<button type="button" class="pick-row text-soft" aria-label="Copy the address" title="Copy the address" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={14} /></button>
					</div>
				</section>
				<section aria-label="Servers of agents">
					<h2 class="head">Servers of agents</h2>
					{#each state.servers as { port, name, folder, url } (`${port} ${folder}`)}
						<div class="flex items-center" title={folder}>
							<svelte:element this={url ? 'a' : 'div'} href={url} target={url && '_blank'} rel={url && 'noreferrer'} class={['row', url ? 'pick-row' : 'idle']}>
								<span class="name truncate">{name} <span class="text-soft">:{port}</span></span>
								<span class="min-w-0 flex-1 truncate text-soft">{url ? url.slice(8) : 'No free address. Stop another one'}</span>
							</svelte:element>
							<button type="button" class="pick-row text-soft" aria-label="Stop {name} on port {port}" title="Stop this server" aria-busy={stopping === `${port} ${folder}`} disabled={!!stopping} onclick={() => stop(port, folder)}><Icon name="stop" size={14} /></button>
						</div>
					{:else}
						<p class="px-2 py-1.5 text-soft">None now. They show up here by themselves.</p>
					{/each}
				</section>
			{/if}
		</div>

		{#if leaving}
			<div class="pick-foot" role="alertdialog" aria-label="Switch off remote access?">
				<div class="grid gap-2 p-1">
					<p class="px-1">You’re using it right now. This page will stop working, and you can only switch it on again at the computer.</p>
					<div class="flex justify-end gap-1.5">
						<button type="button" class="pick-choice" onclick={() => (leaving = false)}>Cancel</button>
						<button type="button" class="pick-choice sure" onclick={() => flip('on')}>Switch off</button>
					</div>
				</div>
			</div>
		{:else if !state.outside}
			<div class="pick-foot">
				{#if rekeying}
					<form class="grid gap-2 p-1" onsubmit={replace}>
						<div class="grid gap-1 px-1">
							<p>The old key stops working, and the connection drops for a moment.</p>
							<p class="text-soft"><a href={form} target="_blank" rel="noreferrer" class="link">Make a token</a> with Workers Scripts: Edit. It’s used once and not kept.</p>
							{@render trouble()}
						</div>
						{@render secret()}
						<div class="flex justify-end gap-1.5">
							<button type="button" class="pick-choice" disabled={working} onclick={() => ([rekeying, token, problem] = [false, '', ''])}>Cancel</button>
							<button type="submit" class="pick-choice go" disabled={working || !!busy || !token.trim()}>{working ? 'Replacing…' : 'Replace key'}</button>
						</div>
					</form>
				{:else}
					<button type="button" class="pick-row row change" title="If someone else may have seen the key this computer connects with" disabled={working} onclick={() => ([rekeying, replaced, problem] = [true, false, ''])}>
						<span class="min-w-0 flex-1 truncate">Replace connection key…</span>
						{#if replaced}<span class="shrink-0 text-[11px] text-soft" role="status">Replaced</span>{/if}
					</button>
				{/if}
			</div>
		{/if}
	{:else if state.outside}
		<p class="px-3 py-2 text-soft">This can only be set up on the computer itself.</p>
	{:else}
		<form class="flex min-h-0 flex-1 flex-col" onsubmit={connect}>
			<div class="pick-scroll min-h-0 flex-1 p-1">
				<p class="px-2 pt-1 pb-1 text-[11px] leading-4 text-soft">Open this chat from anywhere, through your own Cloudflare account. The free plan is enough.</p>
				<ol class="grid gap-3 px-2 pt-2 pb-2">
					<li class="step">
						<p>Switch on <a href="https://one.dash.cloudflare.com/" target="_blank" rel="noreferrer" class="link">Zero Trust</a> in Cloudflare, if it isn’t yet.</p>
					</li>
					<li class="step">
						<p><a href={form} target="_blank" rel="noreferrer" class="link">Make a token</a> that expires tomorrow. It needs:</p>
						<ul class="mt-0.5 text-[11px] leading-4 text-soft">
							{#each state.permissions as { name, type } (name)}<li>{name}: {type}</li>{/each}
						</ul>
					</li>
					<li class="step">
						<p class="mb-1.5">Paste it here. It’s used once and not kept.</p>
						{@render secret()}
					</li>
					<li class="step">
						<p class="mb-1.5">Say who may sign in.</p>
						<input class="pick-field" bind:value={email} type="email" required aria-label="Your email" placeholder="Your email" autocomplete="email" disabled={working} />
						<p class="mt-1.5 text-[11px] leading-4 text-soft">Whoever gets in can use this computer as you, so protect your Cloudflare and email accounts with a second factor.</p>
					</li>
				</ol>
			</div>
			<div class="pick-foot">
				<div class="flex items-center gap-3 p-1">
					<div class="min-w-0 flex-1 px-1">
						{#if working}<p class="text-soft" role="status">{note}</p>{:else}{@render trouble()}{/if}
					</div>
					<button type="submit" class="pick-choice go" disabled={working || !token.trim() || !email.trim()}>Set up</button>
				</div>
			</div>
		</form>
	{/if}
</div>

<style>
	.row {
		width: 100%;
		min-width: 0;
		flex: 1;
		gap: 12px;
	}
	.idle {
		display: flex;
		min-height: 30px;
		align-items: center;
		padding: 0 8px;
	}
	.name {
		flex: none;
		max-width: 50%;
	}
	.head {
		padding: 8px 8px 4px;
		color: var(--color-soft);
		font-size: 11px;
		line-height: 16px;
	}
	.pick-row:disabled {
		cursor: default;
		opacity: 0.4;
	}
	.change:hover:enabled {
		background: var(--color-line);
	}
	.step {
		position: relative;
		min-width: 0;
		padding-left: 24px;
		counter-increment: step;
	}
	.step::before {
		content: counter(step);
		position: absolute;
		left: 0;
		color: var(--color-soft);
	}
	.link {
		text-decoration: underline;
		text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
		text-underline-offset: 3px;
	}
	.link:hover {
		text-decoration-color: currentColor;
	}
	.pick-row:focus-visible,
	.link:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -2px;
	}
</style>
