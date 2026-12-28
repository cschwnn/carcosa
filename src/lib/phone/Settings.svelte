<script>
	import Icon from '../Icon.svelte';
	import { bell, HOW, lookAtBell, offered, ring, saysBell } from '../bell.svelte.js';
	import { reduced } from '../browser.js';
	import { CATEGORIES, GROUPS } from '../settings/categories.js';
	import { swipe } from './phone.svelte.js';
	import '../menu.css';

	let { shown, nested, badges, waiting, contents, onopen, onback, onclose } = $props();

	const title = $derived(CATEGORIES.find(({ id }) => id === shown)?.name ?? 'Settings');
	const groups = $derived(
		GROUPS.map((ids) => ids.filter((id) => id !== 'bell' || offered()).map((id) => CATEGORIES.find((one) => one.id === id) ?? { id, name: 'Notifications', icon: 'bell' }))
	);

	const time = (ms) => (reduced() ? 0 : ms);
	const settle = (t) => 1 - (1 - t) ** 4;
	const rise = () => ({ duration: time(380), easing: settle, css: (_, away) => `transform: translateY(${away * 100}%)` });
	const slide = (_, side) => ({ duration: time(300), easing: settle, css: (t, away) => `transform: translateX(${away * side * 100}%); opacity: ${t}` });

	lookAtBell();
</script>

<div data-menu role="dialog" aria-modal="true" aria-label={title} class="sheet page" transition:rise|global>
	<header {@attach swipe({ down: () => onclose() })}>
		{#if nested}
			<button type="button" class="round-glass" aria-label="Back to the settings" onclick={onback}><span class="rotate-180"><Icon name="more" size={20} /></span></button>
		{:else}
			<button type="button" class="round-glass" aria-label="Close" onclick={onclose}><Icon name="close" size={22} /></button>
		{/if}
		<h2>{title}</h2>
	</header>
	<div class="views">
		{#key shown}
			<div class="view" in:slide={nested ? 1 : -0.3} out:slide={nested ? -0.3 : 1}>
				{#if shown === 'settings'}
					<div class="list">
						{#each groups as group, i (i)}
							<div class="group">
								{#each group as { id, name, icon } (id)}
									{#if id === 'bell'}
										<button type="button" role="switch" aria-checked={bell.on} class="line" disabled={bell.stuck || bell.busy} onclick={ring}>
											<Icon name={icon} size={22} /><span class="name">{name}</span><span class="pick-switch" aria-hidden="true"></span>
										</button>
									{:else}
										<button type="button" class="line" aria-busy={waiting === id} onclick={() => onopen(id)}>
											<Icon name={icon} size={22} /><span class="name">{name}</span>
											{#if badges[id] || waiting === id}<span class={['state', waiting === id ? 'running' : badges[id]]}></span>{/if}
											<span class="text-soft"><Icon name="more" size={18} /></span>
										</button>
									{/if}
								{/each}
							</div>
							{#if group.some(({ id }) => id === 'bell') && (bell.hint || bell.stuck)}<p class="note" role="status">{bell.hint ? HOW : saysBell()}</p>{/if}
						{/each}
					</div>
				{:else}<div class="pick-page">{@render contents(shown)}</div>{/if}
			</div>
		{/key}
	</div>
</div>

<style>
	.sheet {
		position: absolute;
		z-index: 20;
		inset: calc(12px + env(safe-area-inset-top)) 0 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border-radius: 32px 32px 0 0;
		background: var(--color-card);
		box-shadow: 0 0 0 1px var(--color-line);
		padding-bottom: env(safe-area-inset-bottom);
	}
	header {
		position: relative;
		flex: none;
		padding: 14px 16px 10px;
	}
	h2 {
		position: absolute;
		inset: 14px 72px auto;
		overflow: hidden;
		font-weight: 600;
		line-height: 46px;
		text-align: center;
		text-overflow: ellipsis;
		white-space: nowrap;
		pointer-events: none;
	}
	.views {
		display: grid;
		min-height: 0;
		flex: 1;
		grid-template: minmax(0, 1fr) / minmax(0, 1fr);
		overflow: hidden;
	}
	.view {
		display: flex;
		min-height: 0;
		grid-area: 1 / 1;
		flex-direction: column;
	}
	.list {
		min-height: 0;
		flex: 1;
		padding: 12px 16px 24px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.group {
		overflow: hidden;
		border-radius: 24px;
		background: var(--color-field);
	}
	.group ~ .group {
		margin-top: 20px;
	}
	.line {
		position: relative;
		display: flex;
		width: 100%;
		min-height: 56px;
		align-items: center;
		gap: 16px;
		padding: 0 16px;
		text-align: left;
	}
	.line + .line::before {
		content: '';
		position: absolute;
		inset: 0 16px auto 54px;
		height: 1px;
		background: var(--color-line);
	}
	.line:active {
		background: var(--color-line);
	}
	.line:disabled {
		opacity: 0.5;
	}
	.line:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: -3px;
		border-radius: 24px;
	}
	.name {
		min-width: 0;
		flex: 1;
	}
	.note {
		padding: 8px 16px 0;
		color: var(--color-soft);
		font-size: var(--text-small);
	}
</style>
