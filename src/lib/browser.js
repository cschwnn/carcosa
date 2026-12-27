export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const hasMouse = () => matchMedia('(pointer: fine)').matches;

let shift = false;
if (typeof document !== 'undefined') {
	document.addEventListener('keydown', ({ key }) => key !== 'Enter' && (shift = key === 'Shift'), true);
	document.addEventListener('keyup', ({ key }) => key === 'Shift' && (shift = false), true);
}

export const sends = ({ key, shiftKey, isComposing }) => key === 'Enter' && !isComposing && !(shiftKey && (shift || hasMouse()));

export const soon = (promise, most = 200) => Promise.race([promise, new Promise((done) => setTimeout(done, most))]);

export const asJson = (method, body) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const copyText = (text) =>
	navigator.clipboard.writeText(text).then(
		() => true,
		() => false
	);
