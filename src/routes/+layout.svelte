<script>
	import '#lib/assets/fonts/geist-mono.css';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import latin from '#lib/assets/fonts/geist-mono-latin.woff2';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="preload" href={latin} as="font" type="font/woff2" crossorigin="anonymous" />
</svelte:head>

{@render children()}
