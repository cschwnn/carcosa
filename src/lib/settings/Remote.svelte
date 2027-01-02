<script module>
	import { asJson, copyText } from '../browser.js';

	let known = null; // what the server last said, to have something to show at once

	async function ask(method, body) {
		const response = await fetch('/api/remote', body && asJson(method, body)).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
		return said;
	}
</script>

<script>
	import { onMount } from 'svelte';
	import Glide from '../Glide.svelte';
	import Icon from '../Icon.svelte';
	import Loading from '../Loading.svelte';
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
	let copied = $state('');
	let sharing = $state('');
	let hours = $state(1);
	let linking = $state(false);
	let silent = $state('');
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

	const CHAT = { chat: true, name: 'carcosa' };
	const keyOf = ({ chat, port, folder }) => (chat ? 'chat' : `${port} ${folder}`);
	const chosen = $derived([CHAT, ...(state?.servers ?? [])].find((one) => keyOf(one) === sharing));
	let skipped = $state([]);
	let filing = $state(false);
	let serving = $state(false);
	let most = $state(0);
	const lends = ({ id }) => !skipped.includes(id);
	const lent = $derived((state?.lenders ?? []).filter(lends));

	function lend({ id }) {
		skipped = skipped.includes(id) ? skipped.filter((one) => one !== id) : [...skipped, id];
	}
	const limited = $derived(lent.filter(({ limits }) => limits).map(({ name }) => name).join(' and '));
	const given = $derived(state?.shared ?? null);
	const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
	const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
	const until = $derived(given && (new Date(given.until).toDateString() === new Date().toDateString() ? clock : day).format(given.until));

	function openShare(server) {
		[rekeying, leaving, token, problem] = [false, false, '', ''];
		sharing = sharing === keyOf(server) ? '' : keyOf(server);
	}

	async function link(hours) {
		if (linking) return;
		problem = '';
		linking = true;
		const { port, folder } = chosen;
		const what = chosen.chat ? { chat: true, providers: lent.map(({ id }) => id), files: filing || serving, servers: serving, ...(limited && most && { most }) } : { port, folder };
		try {
			state = known = await ask('PATCH', { ...what, hours });
			if (!hours) sharing = '';
		} catch (cause) {
			problem = cause.message;
		}
		linking = false;
	}

	async function look() {
		const said = await ask().catch((cause) => void (silent = cause.message));
		if (said && !busy && !stopping && !linking) state = known = said;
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
	const addAddress = (event) => submit(event, { friends: true });
	const replace = (event) => submit(event, { rekey: true }, () => ([rekeying, replaced] = [false, true]));

	async function copy(url) {
		if (await copyText(url)) copied = url;
		setTimeout(() => (copied = ''), 1500);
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
		<span class={['shrink-0 text-tiny', bad ? 'text-danger' : 'text-soft']}>{about}</span>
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
		<Loading what="remote access" problem={silent} />
	{:else if state.ready}
		<div class="pick-scroll relative isolate min-h-0 flex-1 p-1">
			<Glide rests={[':focus-visible']} />
			<p class={['px-2 pt-1 pb-1 text-tiny', (problem && !rekeying && !chosen) || (failed && !working) ? 'text-danger' : 'text-soft']} role={problem && !rekeying && !chosen ? 'alert' : 'status'}>
				{(!rekeying && !chosen && problem) || note}
			</p>
			{@render toggle('on', 'Remote access', status, failed)}
			{@render toggle('login', 'Start at login', state.login ? 'Along with the chat' : 'Off after a restart')}

			{#if state.on}
				<section aria-label="Address of this chat">
					<h2 class="head">Address of this chat</h2>
					<div class="flex items-center">
						<a href={state.url} target="_blank" rel="noreferrer" class="pick-row row"><span class="truncate">{state.url.slice(8)}</span></a>
						<button type="button" class="pick-row square text-soft" aria-label="Copy the address" title="Copy the address" onclick={() => copy(state.url)}><Icon name={copied === state.url ? 'check' : 'copy'} size={16} /></button>
						<button type="button" class={['pick-row square', given?.chat ? 'text-bloom' : 'text-soft']} aria-label="Link for a friend to talk to your models" title="Link for a friend" aria-expanded={sharing === 'chat'} onclick={() => openShare(CHAT)}><Icon name="link" size={16} /></button>
					</div>
					{#if given?.chat}<p class="px-2 pb-1 text-tiny text-bloom">A friend can talk to your models until {until}{given.most ? `, ${given.spent}% of ${given.most}% used` : ''}</p>{/if}
				</section>
				<section aria-label="Servers of agents">
					<h2 class="head">Servers of agents</h2>
					{#each state.servers as server (keyOf(server))}
						{@const { port, name, folder, url, carcosa } = server}
						{@const open = given && keyOf(given) === keyOf(server)}
						<div class="flex items-center" title={folder}>
							<svelte:element this={url ? 'a' : 'div'} href={url} target={url && '_blank'} rel={url && 'noreferrer'} class={['row', url ? 'pick-row' : 'idle']}>
								<span class="name truncate">{name} <span class="text-soft">:{port}</span></span>
								<span class={['min-w-0 flex-1 truncate', open ? 'text-bloom' : 'text-soft']}>{stopping === `${port} ${folder}` ? 'Stopping…' : open ? `Link until ${until}` : url ? url.slice(8) : 'No free address. Stop another one'}</span>
							</svelte:element>
							{#if carcosa === false}
								<button type="button" class={['pick-row square', open ? 'text-bloom' : 'text-soft']} aria-label="Link for a friend to {name} on port {port}" title="Link for a friend" aria-expanded={sharing === keyOf(server)} onclick={() => openShare(server)}><Icon name="link" size={16} /></button>
							{/if}
							<button type="button" class="pick-row square text-soft" aria-label="Stop {name} on port {port}" title="Stop this server" aria-busy={stopping === `${port} ${folder}`} disabled={!!stopping} onclick={() => stop(port, folder)}><Icon name="stop" size={16} /></button>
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
		{:else if state.on && chosen}
			<div class="pick-foot pick-scroll lending" role="group" aria-label="Link for a friend">
				{#if !state.friends && state.outside}
					<div class="grid gap-2 p-1">
						<p class="px-1">Links for friends need an address of their own first. Add it at the computer itself, in this panel.</p>
						<div class="flex justify-end"><button type="button" class="pick-choice" onclick={() => (sharing = '')}>Close</button></div>
					</div>
				{:else if !state.friends}
					<form class="grid gap-2 p-1" onsubmit={addAddress}>
						<div class="grid gap-1 px-1">
							<p>Links for friends need an address of their own, added once. The connection drops for a moment.</p>
							<p class="text-soft"><a href={form} target="_blank" rel="noreferrer" class="link">Make a token</a> with Workers Scripts: Edit. It’s used once and not kept.</p>
							{#if working}<p class="text-soft" role="status">{note}</p>{/if}
							{@render trouble()}
						</div>
						{@render secret()}
						<div class="flex justify-end gap-1.5">
							<button type="button" class="pick-choice" disabled={working} onclick={() => ([sharing, token, problem] = ['', '', ''])}>Cancel</button>
							<button type="submit" class="pick-choice go" disabled={working || !!busy || !token.trim()}>{working ? 'Adding…' : 'Add address'}</button>
						</div>
					</form>
				{:else if given && keyOf(given) === sharing}
					<div class="grid gap-2 p-1">
						<div class="grid gap-1 px-1">
							<p>Works until {until}, then switches itself off.</p>
							{#if chosen.chat}<p>Commands and servers: {given.servers ? 'Allowed inside their sandbox' : 'Off'}</p>{/if}
							{#if given.most}<p>5-hour limit: {given.spent}% used of the {given.most}% they can have.</p>{/if}
							<p class="text-soft">{chosen.chat ? `Anyone who has it can talk to the models you picked, without signing in.${given.folder ? ` Their files are in ${given.folder}. Look at them before you run any.` : ''}` : `Anyone who has it can open ${chosen.name}, without signing in.`}</p>
							{@render trouble()}
						</div>
						<input class="pick-field" readonly aria-label="Link for a friend" value={given.url} onfocus={(event) => event.currentTarget.select()} />
						<div class="flex justify-end gap-1.5">
							<button type="button" class="pick-choice" onclick={() => (sharing = '')}>Close</button>
							<button type="button" class="pick-choice sure" disabled={linking} onclick={() => link(0)}>{linking ? 'Ending…' : 'End link'}</button>
							<button type="button" class="pick-choice go" onclick={() => copy(given.url)}>{copied === given.url ? 'Copied' : 'Copy'}</button>
						</div>
					</div>
				{:else}
					<div class="grid gap-2 p-1">
						<div class="grid gap-1 px-1">
							<p>{chosen.chat ? 'Whoever has the link can use these models without signing in.' : `Whoever has the link can open ${chosen.name} without signing in, and nothing else here.`}</p>
							<p class="text-soft">{chosen.chat ? 'They get the same screen, without your chats, folders and settings. Commands are off unless you allow them below.' : 'They can do all this server allows. A development server also shows its code.'}{given ? ' The link that’s on now ends.' : ''}</p>
							{@render trouble()}
						</div>
						{#if chosen.chat}
							<div role="group" aria-label="Models to lend">
								{#each state.lenders as one (one.id)}
									<button type="button" role="switch" aria-checked={lends(one)} class="pick-row row lend" onclick={() => lend(one)}>
										<span class="min-w-0 flex-1 truncate">{one.name}</span>
										<span class="pick-switch" aria-hidden="true"></span>
									</button>
								{:else}
									<p class="px-1 text-soft">No provider is on. Switch on a provider under Agents and models first.</p>
								{/each}
							</div>
						{/if}
						{#if chosen.chat && state.lenders.length}
							<button type="button" role="switch" aria-checked={filing || serving} disabled={serving} class="pick-row row lend" onclick={() => (filing = !filing)}>
								<span class="min-w-0 flex-1 truncate">Folder for their files</span>
								<span class="shrink-0 text-tiny text-soft">{filing || serving ? 'A new, empty one' : 'None, they only talk'}</span>
								<span class="pick-switch" aria-hidden="true"></span>
							</button>
							<button type="button" role="switch" aria-checked={serving} class="pick-row row lend" onclick={() => (serving = !serving)}>
								<span class="min-w-0 flex-1">Run commands and servers in sandbox</span>
								<span class="shrink-0 text-tiny text-soft">{serving ? 'Allowed' : 'Off'}</span>
								<span class="pick-switch" aria-hidden="true"></span>
							</button>
							<p class="px-2 text-tiny text-soft">Codex commands can read and write only their working folder, plus the system runtime needed to execute programs. Desktop and other personal folders are blocked by the operating system. Providers without folder isolation are unavailable. Servers use Bun on localhost. Commands and servers cannot make outbound connections.</p>
						{/if}
						{#if chosen.chat && limited}
							<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
								<div class="min-w-0 flex-1 basis-40 px-1">
									<p>{limited} 5-hour limit</p>
									<p class="text-tiny text-soft">{most ? `They can use ${most}% of it, each time it starts over` : 'They can use all that’s left'}</p>
								</div>
								<div class="flex gap-1.5" role="radiogroup" aria-label="How much of the 5-hour limit they can use">
									{#each [...state.parts, 0] as part (part)}
										<button type="button" role="radio" aria-checked={most === part} class={['pick-choice', most === part && 'picked']} onclick={() => (most = part)}>{part ? `${part}%` : 'All'}</button>
									{/each}
								</div>
							</div>
						{/if}
						<div class="flex flex-wrap items-center gap-1.5">
							<div class="flex gap-1.5" role="radiogroup" aria-label="How long it works">
								{#each state.hours as many (many)}
									<button type="button" role="radio" aria-checked={hours === many} class={['pick-choice', hours === many && 'picked']} onclick={() => (hours = many)}>{many === 24 ? '1 day' : `${many} h`}</button>
								{/each}
							</div>
							<div class="ml-auto flex gap-1.5">
								<button type="button" class="pick-choice" onclick={() => (sharing = '')}>Cancel</button>
								<button type="button" class="pick-choice go" disabled={linking || (chosen.chat && !lent.length)} onclick={() => link(hours)}>{linking ? 'Making…' : 'Make link'}</button>
							</div>
						</div>
					</div>
				{/if}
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
						{#if replaced}<span class="shrink-0 text-tiny text-soft" role="status">Replaced</span>{/if}
					</button>
				{/if}
			</div>
		{/if}
	{:else if state.outside}
		<p class="px-3 py-2 text-soft">This can only be set up on the computer itself.</p>
	{:else}
		<form class="flex min-h-0 flex-1 flex-col" onsubmit={connect}>
			<div class="pick-scroll min-h-0 flex-1 p-1">
				<p class="px-2 pt-1 pb-1 text-tiny text-soft">Open this chat from anywhere, through your own Cloudflare account. The free plan is enough.</p>
				<ol class="grid gap-3 px-2 pt-2 pb-2">
					<li class="step">
						<p>Switch on <a href="https://one.dash.cloudflare.com/" target="_blank" rel="noreferrer" class="link">Zero Trust</a> in Cloudflare, if it isn’t yet.</p>
					</li>
					<li class="step">
						<p><a href={form} target="_blank" rel="noreferrer" class="link">Make a token</a> that expires tomorrow. It needs:</p>
						<ul class="mt-0.5 text-tiny text-soft">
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
						<p class="mt-1.5 text-tiny text-soft">Whoever gets in can use this computer as you, so protect your Cloudflare and email accounts with a second factor.</p>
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
		min-height: var(--button);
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
		font-size: var(--text-tiny);
		line-height: 1.5;
	}
	.lending {
		min-height: 0;
		flex: 0 0.001 auto;
		overscroll-behavior: contain;
		overflow-anchor: none;
	}
	.lend:hover {
		background: var(--color-line);
	}
	.pick-row:disabled {
		cursor: default;
		opacity: 0.4;
	}
	.change:hover:enabled {
		background: var(--color-line);
	}
	.picked {
		background: var(--color-ink);
		color: var(--color-field);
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
