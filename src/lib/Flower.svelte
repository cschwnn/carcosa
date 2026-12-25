<script>
	import { AT, PETAL } from './motion.js';

	// Five petals around an open centre. Chat.svelte animates `.petal` for the
	// fold and bloom; the `.pulse` layer inside is for the waiting loop, so the
	// two never fight. `elapsed` lets the loop pick up mid-pulse.
	let { pulsing = false, elapsed = 0 } = $props();
	const sizes = [1, 0.95, 1.04, 0.97, 1.02];
</script>

<svg
	style:--pulse={PETAL.pulse}
	style:--half="{AT.pulse.for}ms"
	style:--elapsed="-{elapsed}ms"
	viewBox="-50 -50 100 100" class={['block size-full overflow-visible', pulsing && 'pulsing']} aria-hidden="true">
	<g transform="rotate(-10)">
		{#each sizes as size, i (i)}
			<g transform="rotate({i * 72})">
				<g class="petal"><ellipse class="pulse" rx={17 * size} ry={21 * size} fill="currentColor" /></g>
			</g>
		{/each}
		<circle class="eye" r="7" />
	</g>
</svg>

<style>
	.petal {
		transform: translateY(-27px) scale(1);
	}
	.eye {
		fill: var(--color-card);
	}
	.pulsing .pulse {
		animation: pulse var(--half) var(--elapsed) ease-in-out infinite alternate;
	}
	@keyframes pulse {
		to {
			transform: var(--pulse);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pulsing .pulse {
			animation: none;
		}
	}
</style>
