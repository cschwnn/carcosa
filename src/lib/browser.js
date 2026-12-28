export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const hasMouse = () => matchMedia('(pointer: fine)').matches;

export const isNarrow = () => matchMedia('(width <= 640px), (height <= 480px)').matches;

export const soon = (promise, most = 200) => Promise.race([promise, new Promise((done) => setTimeout(done, most))]);

export const asJson = (method, body) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const copyText = (text) =>
	navigator.clipboard.writeText(text).then(
		() => true,
		() => false
	);
