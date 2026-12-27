export default {
	async fetch(request, env) {
		const { host, pathname } = new URL(request.url);
		const invited = /^\/~friend\/[\w-]{43}$/.test(pathname) || /(^|;\s*)__Host-carcosa-friend=[\w-]{43}(;|$)/.test(request.headers.get('cookie') ?? '');
		if (host !== env.ADDRESS || !invited) {
			return new Response('Open the link you were given.', { status: 403, headers: { 'x-carcosa': 'friend', 'cache-control': 'no-store' } });
		}
		try {
			return await env.LINK.get(env.LINK.idFromName('home')).fetch(request);
		} catch {
			return new Response('The connection to the computer was interrupted.', { status: 502 });
		}
	}
};
