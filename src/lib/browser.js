export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const hasMouse = () => matchMedia('(pointer: fine)').matches;

export const asJson = (method, body) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const copyText = (text) =>
	navigator.clipboard.writeText(text).then(
		() => true,
		() => false
	);
