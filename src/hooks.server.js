import { authenticated } from '#lib/server/access.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';

export async function handle({ event, resolve }) {
	const { request, route, url } = event;
	onlyLocal(url);
	const api = route.id?.startsWith('/api/');
	if (api) {
		const site = request.headers.get('sec-fetch-site');
		if (site && site !== 'same-origin' && site !== 'none') return new Response(null, { status: 403 });
		if (request.headers.has('origin') || !['GET', 'HEAD'].includes(request.method)) onlyOwnPage(request, url);
		const signingIn = route.id === '/api/session' && request.method === 'POST' && !request.headers.has('x-local-chat-remote');
		if (!signingIn && !authenticated(request)) return new Response(null, { status: 401 });
	}
	const response = await resolve(event);
	if (api) response.headers.set('cache-control', 'no-store');
	response.headers.set('x-frame-options', 'DENY');
	response.headers.set('referrer-policy', 'same-origin');
	return response;
}
