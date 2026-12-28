<script>
	import { onMount } from 'svelte';
	import Loading from '../Loading.svelte';
	import { begin, lookNow, update } from './update.svelte.js';
	import '../menu.css';

	let { atRisk = '' } = $props();
	const said = $derived(update.said);
	const newer = $derived(said?.newer);
	const step = $derived(update.going ? said?.step || 'Restarting' : '');
	const looking = $derived(update.looking && !newer && !step);
	const problem = $derived(update.problem || said?.failed || '');
	const stuck = $derived(!newer && !step && (said ? Boolean(said.problem) : !looking));
	const stands = $derived(newer && (said.reason || atRisk));
	const day = (at) => new Date(at).toLocaleString('en', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
	const title = $derived(
		looking
			? 'Looking for a new version…'
			: !said
				? 'Couldn’t look for a new version.'
				: newer
					? `New version${newer.at ? `, ${day(newer.at)}` : ''}`
					: said.problem || !said.known
						? 'Can’t tell if there’s a new version'
						: update.finished && !problem
							? 'Updated. This is the newest version'
							: 'This is the newest version'
	);
	const about = $derived(newer ? (said.version ? `You have the one from ${day(said.version)}.` : '') : (!looking && said?.problem) || (said?.known === false && said.reason) || (said?.version ? `From ${day(said.version)}.` : ''));

	onMount(() => void lookNow());
</script>

<div class="flex min-h-0 flex-1 flex-col">
	<div class="pick-scroll min-h-0 flex-1 p-1" role="region" aria-label={title}>
		<div class="flex items-center gap-3 px-2 py-1.5">
			<div class="min-w-0 flex-1">
				{#if looking}<Loading doing="Looking for" what="a new version" class="" />{:else}<p>{title}</p>{/if}
				{#if about}<p class="text-tiny text-soft">{about}</p>{/if}
			</div>
			{#if stuck}<button type="button" class="pick-choice go" disabled={looking} onclick={lookNow}>Try again</button>{/if}
		</div>
		{#if newer?.changes.length}
			<ul class="grid gap-1 px-2 pt-1 pb-2 text-soft">
				{#each newer.changes as change, i (i)}<li class="change">{change}</li>{/each}
				{#if newer.count > newer.changes.length}<li>And {newer.count - newer.changes.length} more</li>{/if}
			</ul>
		{/if}
	</div>
	{#if newer || step || problem}
		<div class="pick-foot">
			<div class="flex items-center gap-3 p-1">
				<div class="min-w-0 flex-1 px-1">
					{#if step}
						<p class="text-soft" role="status">{step}…</p>
					{:else if stands}
						<p class="text-soft">{stands}</p>
					{:else if problem}
						<p class="text-danger" role="alert">{problem}</p>
					{:else}
						<p class="text-soft">It waits for replies in progress, then restarts. Your chats and settings stay.</p>
					{/if}
				</div>
				{#if newer && !stands}
					<button type="button" class="pick-choice go" disabled={update.going} onclick={begin}>{step ? 'Updating…' : problem ? 'Try again' : 'Update'}</button>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.change {
		position: relative;
		padding-left: 12px;
		overflow-wrap: anywhere;
	}
	.change::before {
		content: '';
		position: absolute;
		top: 8px;
		left: 1px;
		width: 3px;
		height: 3px;
		border-radius: 50%;
		background: currentColor;
	}
</style>
