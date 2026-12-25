// Each public address has its own Access application, audience and fixed hostname.
// Only the separate connector Worker can attach the computer to the Durable Object.
export default {
	async fetch(request, env) {
		const { host } = new URL(request.url);
		if (host !== env.ADDRESS || !request.headers.get('cf-access-jwt-assertion')) {
			return new Response('Sign in first.', { status: 403 });
		}
		try {
			const link = env.LINK.get(env.LINK.idFromName('home'));
			return await link.fetch(request);
		} catch {
			return new Response('The connection to the computer was interrupted.', { status: 502 });
		}
	}
};
