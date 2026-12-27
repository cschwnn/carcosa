import { start } from '#lib/server/autopilot.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';

export const init = () => start();

export async function handle({ event, resolve }) {
	const { request, route, url } = event;
	onlyLocal(url);
	const api = route.id?.startsWith('/api/');
	const site = request.headers.get('sec-fetch-site') ?? 'none';
	const visiting = !api && request.headers.get('sec-fetch-mode') === 'navigate';
	if (!['same-origin', 'none'].includes(site) && !visiting) return new Response(null, { status: 403 });
	if (api && (request.headers.has('origin') || !['GET', 'HEAD'].includes(request.method))) onlyOwnPage(request, url);

	const response = await resolve(event);
	if (api) response.headers.set('cache-control', 'no-store');
	response.headers.set('x-frame-options', 'DENY');
	response.headers.set('referrer-policy', 'same-origin');
	return response;
}
