import { start } from '#lib/server/autopilot.js';
import { FRIEND } from '#lib/server/remote/gateway.js';
import { guest } from '#lib/server/remote/friend.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';

export const init = () => start();

const FRIENDLY = /^\/(api\/)?friend(\/|$)/;

export async function handle({ event, resolve }) {
	const { request, route, url } = event;
	onlyLocal(url);
	const pass = request.headers.get(FRIEND);
	const friendly = FRIENDLY.test(route.id ?? '');
	if (pass !== null || friendly) {
		const share = pass && friendly ? await guest(pass) : null;
		if (!share) return Response.json({ message: 'This link doesn’t work any more. Ask for a new one.' }, { status: 403 });
		event.locals.share = share;
	}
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
