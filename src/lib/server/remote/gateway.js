// The only way in from outside. Everything that comes through the tunnel ends up here, and nothing goes on to the
// chat or to a server unless Cloudflare Access has signed it, for this very address and for this one person.
// The Worker and Access check before, but this doesn't rely on them: whoever gets through can run commands here.

import { createPublicKey, verify } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { constants, createGzip } from 'node:zlib';

const REMOTE = 'x-local-chat-remote'; // tells the chat that a request comes from outside
const LEEWAY = 60; // seconds two clocks may be apart
const HOPS = ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'];

// A development server sends its files as they are, and there are a lot of them. Replies that come in bit by bit
// aren't among these.
const PACKS = /^(text\/(html|css|javascript|plain|xml)|application\/(javascript|json|manifest\+json)|image\/svg\+xml)\b/;
export const packs = ({ method, headers: asked }, { statusCode, headers }) =>
	method === 'GET' && statusCode === 200 && /\bgzip\b/.test(asked['accept-encoding'] ?? '') && !headers['content-encoding'] && PACKS.test(headers['content-type'] ?? '') && !(Number(headers['content-length']) < 1000);

export const zipped = ({ 'content-length': _length, vary, ...headers }) => ({
	...headers,
	'content-encoding': 'gzip',
	vary: [vary, 'accept-encoding'].filter(Boolean).join(', ')
});

/** Checks what Access signs. `issuer` is the person's team there. */
export function access(issuer) {
	let keys = new Map();
	let fetched = 0;
	let asking;

	// They change every few weeks. An unknown one is looked up, but not over and over.
	async function keyFor(kid) {
		if (!keys.has(kid) || Date.now() - fetched > 3600_000) {
			if (Date.now() - fetched > 10_000)
				asking ??= fetch(`${issuer}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(8000), redirect: 'error' })
					.then((response) => response.json())
					.then(({ keys: all }) => {
						keys = new Map(all.map((jwk) => [jwk.kid, createPublicKey({ key: jwk, format: 'jwk' })]));
						fetched = Date.now();
					})
					.catch((cause) => console.error('[gateway] Couldn’t get the keys of Access:', cause.message))
					.finally(() => (asking = undefined));
			await asking;
		}
		return keys.get(kid);
	}

	/** Whether `token` is good for `aud` and belongs to `email`. */
	return async function allows(token, aud, email) {
		try {
			const [head, body, signature, more] = token.split('.');
			if (more !== undefined || !aud || !email) return false;
			const { alg, kid } = JSON.parse(Buffer.from(head, 'base64url'));
			if (alg !== 'RS256') return false;
			const key = await keyFor(kid);
			if (key?.asymmetricKeyType !== 'rsa' || !verify('RSA-SHA256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url'))) return false;
			const said = JSON.parse(Buffer.from(body, 'base64url'));
			const now = Date.now() / 1000;
			return (
				said.iss === issuer &&
				[said.aud].flat().includes(aud) &&
				said.exp > now - LEEWAY &&
				(said.nbf ?? said.iat ?? 0) < now + LEEWAY &&
				typeof said.email === 'string' &&
				said.email.toLowerCase() === email.toLowerCase()
			);
		} catch {
			return false;
		}
	};
}

// What the server behind it gets to see: a request as if it came from this computer, without any proof of who
// it was. A page an agent wrote mustn't get hold of that.
export function inside(headers, own, port, chat) {
	const local = `http://localhost:${port}`;
	const kept = Object.entries(headers).filter(([name]) => !HOPS.includes(name) && !/^(cf-|x-forwarded-|x-real-ip|x-remote-|x-local-chat|forwarded|host$)/.test(name));
	const out = { ...Object.fromEntries(kept), host: `localhost:${port}` };
	if (out.origin) out.origin = local;
	if (out.referer) out.referer = out.referer.startsWith(`${own}/`) ? local + out.referer.slice(own.length) : `${local}/`;
	if (out.cookie) {
		out.cookie = out.cookie.split(/;\s*/).filter((one) => !/^CF_/i.test(one)).join('; ');
		if (!out.cookie) delete out.cookie;
	}
	if (chat) out[REMOTE] = '1';
	return out;
}

/** `config` as in config.js. `find(host)` gives the { address, port } of the server that has this address now. */
export function admission(config, find) {
	const allows = access(config.issuer);

	/** Where a request goes: { own, chat, to }, or { refused, why }. */
	return async function admit({ headers, method }) {
		const host = headers['x-remote-host'];
		const place = typeof host === 'string' && Object.hasOwn(config.hosts, host) ? config.hosts[host] : null;
		if (!place || !(await allows(String(headers['x-remote-token'] ?? ''), place.aud, config.email))) return { refused: 403, why: 'This is only for its owner.' };
		const own = `https://${host}`;
		// Another site, or another of these addresses, may link here but not act here.
		const visiting = headers['sec-fetch-mode'] === 'navigate' && ['GET', 'HEAD'].includes(method);
		const elsewhere = ['cross-site', 'same-site'].includes(headers['sec-fetch-site']);
		if ((headers.origin !== undefined && headers.origin !== own) || (elsewhere && !visiting)) return { refused: 403, why: 'Not from another page.' };
		const chat = place.kind === 'chat';
		const to = find(host);
		return to ? { own, chat, to } : { refused: chat ? 502 : 404, why: chat ? 'The chat isn’t running on the computer right now. It starts by itself in a moment.' : 'No server has this address right now. The chat lists the ones that run.' };
	};
}

export function outgoing(answer, own, port, chat) {
	const local = `http://localhost:${port}`;
	const headers = Object.fromEntries(Object.entries(answer.headers).filter(([name]) => !HOPS.includes(name)));
	if (headers.location?.startsWith(local)) headers.location = own + headers.location.slice(local.length);
	if (chat) Object.assign(headers, { 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin' });
	return headers;
}

// The original gateway stays available until this installation switches to WebSockets.
export function gateway(config, find) {
	const admit = admission(config, find);
	const server = http.createServer(async (request, response) => {
		const refuse = (status, why) => {
			if (response.headersSent) return response.destroy();
			response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end(why);
		};
		const { refused, why, own, chat, to } = await admit(request);
		if (refused) return refuse(refused, why);

		const passed = http.request(
			{ host: to.address, port: to.port, method: request.method, path: request.url, headers: inside(request.headers, own, to.port, chat) },
			(answer) => {
				const headers = outgoing(answer, own, to.port, chat);
				answer.on('error', () => response.destroy());
				if (packs(request, answer)) {
					response.writeHead(200, zipped(headers));
					answer.pipe(createGzip({ level: 5, flush: constants.Z_SYNC_FLUSH })).pipe(response); // a page may come in parts
					return;
				}
				response.writeHead(answer.statusCode, headers);
				response.flushHeaders?.();
				answer.pipe(response);
			}
		);
		passed.on('error', () => refuse(502, 'It didn’t answer.'));
		response.on('close', () => passed.destroy());
		request.pipe(passed);
	});

	// WebSockets, which development servers use to reload a page.
	server.on('upgrade', async (request, socket, head) => {
		socket.on('error', () => socket.destroy());
		const { refused, own, chat, to } = await admit(request);
		if (refused) return socket.end(`HTTP/1.1 ${refused} Refused\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
		const headers = { ...inside(request.headers, own, to.port, chat), connection: 'Upgrade', upgrade: 'websocket' };
		const behind = net.connect(to.port, to.address, () => {
			behind.write(`GET ${request.url} HTTP/1.1\r\n${Object.entries(headers).map(([name, value]) => `${name}: ${value}\r\n`).join('')}\r\n`);
			if (head.length) behind.write(head);
			behind.pipe(socket);
			socket.pipe(behind);
		});
		behind.on('error', () => socket.destroy());
		behind.on('close', () => socket.destroy());
		socket.on('close', () => behind.destroy());
	});
	return server;
}
