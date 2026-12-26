<script>
	import { onMount } from 'svelte';
	import Chat from '#lib/Chat.svelte';
	import { api, asJson, remember } from '#lib/browser.js';

	// It's the same chat window at every address, so it stays while the address changes.
	let { children } = $props();
	let profile = $state.raw(null);
	let locked = $state(false);
	let code = $state('');
	let problem = $state('');
	let busy = $state(false);

	async function enter(login = false) {
		if (busy) return;
		busy = true;
		problem = '';
		try {
			const response = await api('/api/session', login ? asJson('POST', { code: code.trim() }) : {});
			if (response.status === 401) {
				locked = true;
				if (login) problem = 'That code is wrong or expired. Get a new one and try again.';
				return;
			}
			if (!response.ok) throw new Error();
			const { token, ...user } = await response.json();
			if (token) remember(token);
			profile = user;
			locked = false;
		} catch {
			problem = 'Couldn’t open the chat. Reload the page to try again.';
		} finally {
			code = '';
			busy = false;
		}
	}

	onMount(() => {
		// The `carcosa` command opens the page with a code. It works once, so it needn't stay in the address.
		const given = location.hash.match(/^#code=([\w-]+)$/)?.[1];
		if (given) {
			code = given;
			history.replaceState(history.state, '', location.pathname + location.search);
		}
		enter(!!given);
	});
</script>

<svelte:window oncarcosa-locked={() => (locked = true)} />

<main class="h-dvh">
	{#if profile}
		<div class="h-full" inert={locked}><Chat {...profile} /></div>
	{/if}
	{#if locked || problem}
		<div class="fixed inset-0 z-50 grid place-items-center bg-card p-5">
			<form class="grid w-full max-w-sm gap-4 text-sm" onsubmit={(event) => { event.preventDefault(); enter(true); }}>
				<h1 class="text-xl font-medium">Open Carcosa</h1>
				{#if locked}
					<p>Run <code class="font-medium">carcosa</code> in a terminal on this computer to open it signed in. Or run <code class="font-medium">carcosa login</code>, or <code class="font-medium">bun run login</code> in Carcosa’s own folder, and paste the code here within five minutes.</p>
					<input type="password" aria-label="Sign-in code" placeholder="Sign-in code" autocomplete="off" required bind:value={code} class="rounded-xl bg-field px-4 py-3" />
					<button class="rounded-xl bg-ink px-4 py-3 text-field" disabled={busy || !code.trim()}>Sign in</button>
				{/if}
				{#if problem}<p class="text-danger" role="alert">{problem}</p>{/if}
			</form>
		</div>
	{/if}
</main>
{@render children()}
