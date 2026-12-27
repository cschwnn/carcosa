<script>
	import Icon from './Icon.svelte';

	let { compact, title, folder, fixed, incognito, leaving, news, activity, badge, menu, ontoggle, onfolder, onprivate, onnew, onview } = $props();
</script>

<div class={['bars', compact && 'compact']}>
	<header>
		<button type="button" class="about" disabled={fixed} aria-label={title ? `${title}, folder: ${folder}` : `Folder: ${folder}`} onclick={onfolder}>
			{#if title}<span class="max-w-full truncate text-small font-medium">{title}</span>{/if}
			<span class={['where', title ? 'text-tiny text-soft' : 'chip']}>
				<Icon name={incognito && title ? 'ghost' : 'folder'} size={title ? 13 : 17} />
				<span class="truncate">{folder}</span>
				{#if !fixed}<span class="rotate-90"><Icon name="more" size={12} /></span>{/if}
			</span>
		</button>
		{#if onview}
			<button type="button" class="view" aria-label="Look at the page" onclick={onview}><Icon name="window" size={21} /></button>
		{/if}
	</header>
	<nav aria-label="Chat controls">
		<button data-menu-button type="button" class="history" aria-label={activity ? `Chats. ${activity}` : 'Chats'} aria-haspopup="dialog" aria-expanded={menu === 'history'} onclick={() => ontoggle('history')}>
			<span class="relative"><Icon name="chats" size={19} />{#if news}<span class={['state', news]}></span>{/if}</span>
			<span class="label">Chats</span>
		</button>
		{#if title}
			<button type="button" aria-label="New chat" onclick={onnew}>
				<Icon name="write" size={19} /><span class="label">New chat</span>
			</button>
		{:else}
			<button type="button" aria-label="Private chat" aria-pressed={incognito} disabled={leaving} onclick={onprivate}>
				<Icon name="ghost" size={19} /><span class="label">Private</span>
			</button>
		{/if}
		<button data-menu-button type="button" aria-label="Settings" aria-haspopup="dialog" aria-expanded={menu === 'settings'} onclick={() => ontoggle('settings')}>
			<span class="relative"><Icon name="settings" size={19} />{#if badge}<span class={['state', badge]}></span>{/if}</span>
			<span class="label">Settings</span>
		</button>
	</nav>
</div>

<style>
	.bars {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	header, nav {
		position: absolute;
		inset-inline: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	header, .compact {
		height: 62px;
		padding: 6px 8px 12px;
		background: linear-gradient(var(--color-card) 78%, transparent);
	}
	header {
		padding-inline: 56px;
	}
	nav {
		bottom: max(4px, var(--safe-bottom));
		max-width: 500px;
		margin-inline: auto;
		padding-inline: 6px;
		height: 48px;
	}
	button {
		pointer-events: auto;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		border-radius: 16px;
	}
	button:enabled {
		cursor: pointer;
	}
	button:focus-visible {
		outline: 2px solid var(--color-ink);
	}
	nav button {
		flex: 1;
		gap: 7px;
		font-size: var(--text-tiny);
		font-weight: 500;
		letter-spacing: -0.03em;
	}
	.state {
		position: absolute;
		top: -2px;
		right: -3px;
		width: 8px;
		height: 8px;
		box-shadow: 0 0 0 2px var(--color-card);
	}
	button[aria-pressed='true'], button[aria-expanded='true'] {
		color: var(--color-accent);
		background: var(--color-bubble);
	}
	nav button:active, .view:active, .about:enabled:active .where {
		background: var(--color-line);
	}
	.about {
		min-width: 0;
		max-width: 100%;
		flex-direction: column;
		line-height: 1.35;
	}
	.where {
		display: flex;
		align-items: center;
		max-width: 100%;
		gap: 6px;
	}
	.chip {
		height: 36px;
		padding: 0 14px;
		border-radius: 18px;
		background: var(--color-field);
		box-shadow: 0 0 0 1px var(--color-line);
	}
	.view {
		position: absolute;
		right: 8px;
	}
	.compact {
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.compact nav {
		display: contents;
	}
	.compact nav button {
		flex: none;
	}
	.compact header {
		flex: 1;
		min-width: 0;
		height: auto;
		position: static;
		background: none;
		padding: 0;
	}
	.compact .view {
		position: static;
	}
	.compact .history {
		order: -1;
	}
	.compact .label {
		display: none;
	}
	@container (width < 355px) {
		nav button {
			gap: 4px;
		}
	}
	@container (height < 220px) {
		.bars {
			display: none;
		}
	}
</style>
