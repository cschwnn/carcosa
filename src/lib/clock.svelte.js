import { createSubscriber } from 'svelte/reactivity';

const EVERY = 10_000;

const ticking = createSubscriber((tick) => {
	const timer = setInterval(tick, EVERY);
	return () => clearInterval(timer);
});

export function minute() {
	ticking();
	return Date.now();
}
