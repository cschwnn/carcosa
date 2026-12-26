export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const hasMouse = () => matchMedia('(pointer: fine)').matches;

export const soon = (promise, most = 200) => Promise.race([promise, new Promise((done) => setTimeout(done, most))]);

export const asJson = (method, body) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

// Cookies on localhost would also go to unrelated servers on other ports.
const SESSION = 'carcosa.session';
let current;
export function remember(token) {
	current = token;
	try {
		sessionStorage.setItem(SESSION, token);
	} catch {} // still works until the page reloads
}

export async function api(path, options = {}) {
	if (current === undefined) {
		try {
			current = sessionStorage.getItem(SESSION);
		} catch {}
	}
	const headers = new Headers(options.headers);
	if (current) headers.set('authorization', `Bearer ${current}`);
	const response = await fetch(path, { ...options, headers, mode: 'same-origin', redirect: 'error' });
	if (response.status === 401 && path !== '/api/session') window.dispatchEvent(new Event('carcosa-locked'));
	return response;
}

export const copyText = (text) =>
	navigator.clipboard.writeText(text).then(
		() => true,
		() => false
	);
