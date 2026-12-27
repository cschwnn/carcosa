<script>
	import '#lib/assets/fonts/geist.css';
	import '#lib/assets/fonts/geist-mono.css';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import cyrillic from '#lib/assets/fonts/geist-cyrillic.woff2';
	import latin from '#lib/assets/fonts/geist-latin.woff2';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="apple-touch-icon" href="/icon-180.png" />
	<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
	{#each [latin, cyrillic] as font (font)}<link rel="preload" href={font} as="font" type="font/woff2" crossorigin="anonymous" />{/each}
</svelte:head>

{@render children()}
