import http from 'node:http';
import net from 'node:net';
import { Readable } from 'node:stream';
import { agentServers } from '../remote/agents.js';
import { load, STATUS } from '../settings/remote.js';
import { dress, dressed, isShown, script, SCRIPT, SCRIPT_HEADERS } from './dress.js';

const FRESH = 3000;
const views = (globalThis[Symbol.for('carcosa.views')] ??= new Map());

let last = { at: 0, found: null };
export function servers() {
	if (Date.now() - last.at > FRESH) last = { at: Date.now(), found: agentServers().catch(() => []) };
	return last.found;
}

const HOPS = ['connection', 'keep-alive', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'];

function asked(headers, own, to) {
	const theirs = `http://localhost:${to.port}`;
	const out = { ...headers, host: `localhost:${to.port}`, 'accept-encoding': 'identity' };
	if (out.origin === own) out.origin = theirs;
	if (out.referer?.startsWith(`${own}/`)) out.referer = theirs + out.referer.slice(own.length);
	return out;
}

function serve(to, chat) {
	const server = http.createServer(async (request, response) => {
		const own = `http://localhost:${server.address().port}`;
		if (`http://${request.headers.host}` !== own) return response.writeHead(403).end();
		if (request.url === SCRIPT) return response.writeHead(200, SCRIPT_HEADERS).end(await script());
		const headers = Object.fromEntries(Object.entries(asked(request.headers, own, to)).filter(([name]) => !HOPS.includes(name)));
		const going = http.request({ host: to.address, port: to.port, method: request.method, path: request.url, headers }, (answer) => {
			const shown = isShown(request, answer);
			let back = Object.fromEntries(Object.entries(answer.headers).filter(([name]) => !HOPS.includes(name)));
			if (back.location?.startsWith(`http://localhost:${to.port}`)) back.location = own + back.location.slice(`http://localhost:${to.port}`.length);
			if (shown) back = dressed(back, chat);
			response.writeHead(answer.statusCode, back);
			const body = shown ? Readable.from(dress(answer)) : answer;
			body.on('error', () => response.destroy());
			response.on('close', () => answer.destroy());
			body.pipe(response);
		});
		going.on('error', () => {
			if (response.headersSent) return response.destroy();
			response.writeHead(502, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': `frame-ancestors ${chat}` });
			response.end('<!doctype html><body style="font:13px ui-monospace,monospace;color:#777;padding:24px">This server doesn’t answer right now. Reload in a moment.');
		});
		request.pipe(going);
	});
	server.on('upgrade', (request, socket, head) => {
		const own = `http://localhost:${server.address().port}`;
		if (`http://${request.headers.host}` !== own) return socket.destroy();
		const link = net.connect({ host: to.address, port: to.port }, () => {
			const { 'accept-encoding': _encoding, ...headers } = asked(request.headers, own, to);
			link.write(`${request.method} ${request.url} HTTP/1.1\r\n${Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join('\r\n')}\r\n\r\n`);
			if (head?.length) link.write(head);
			link.pipe(socket);
			socket.pipe(link);
		});
		for (const [one, other] of [[link, socket], [socket, link]]) one.on('error', () => other.destroy()).on('close', () => other.destroy());
	});
	return server;
}

export async function open({ port, folder }, chat, outside) {
	const to = (await servers()).find((one) => one.port === port && one.folder === folder);
	if (!to) throw new Error('That server isn’t running any more.');
	if (outside) {
		const { host } = (await load(STATUS).catch(() => null))?.servers.find((one) => one.port === port && one.folder === folder) ?? {};
		if (!host) throw new Error('It has no address from outside. There are six, so stop another server under Remote access.');
		return `https://${host}/`;
	}
	const key = `${port} ${chat}`;
	let view = views.get(key);
	if (view) Object.assign(view.to, to);
	else {
		const own = { ...to };
		const server = serve(own, chat);
		await new Promise((resolve, reject) => server.once('error', reject).listen(0, 'localhost', resolve));
		server.unref?.();
		views.set(key, (view = { server, to: own }));
	}
	return `http://localhost:${view.server.address().port}/`;
}

