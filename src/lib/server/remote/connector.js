// The Mac makes one outbound WebSocket connection. Only an authenticated request
// for a configured hostname can open an HTTP request or a dev socket on loopback.
import http from 'node:http';
import https from 'node:https';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { createGzip } from 'node:zlib';
import { admission, inside, outgoing, packs, zipped } from './gateway.js';
import { dress, dressed, isShown, script, SCRIPT, SCRIPT_HEADERS } from '../view/dress.js';
import { CHUNK, LIMIT, PING, PONG, WINDOW, control, payload, unpack } from './wire.js';

function dial({ host, key }) {
	return new WebSocket(`wss://${host}/connect`, {
		headers: { Authorization: 'Bearer ' + key },
		perMessageDeflate: false
	});
}

// Verify the route and secret before moving any of the public addresses over.
export function checkLink(relay, open = dial) {
	return new Promise((resolve, reject) => {
		const link = open(relay);
		let timer = setTimeout(() => finish(false), 8000);
		let first = true;
		function finish(ok) {
			clearTimeout(timer);
			link.onclose = link.onerror = link.onmessage = link.onopen = null;
			if (link.readyState === 1) link.close();
			else link.terminate();
			if (ok) resolve();
			else reject(Object.assign(new Error(first ? 'The WebSocket on port 443 didn’t answer.' : 'The WebSocket dropped during the connection test.'), { unstable: !first }));
		}
		link.onopen = () => link.send(PING);
		// A handshake by itself also worked on networks that dropped the old
		// tunnel seconds later. Check the same socket again after it has idled.
		link.onmessage = ({ data }) => {
			if (data !== PONG || !first) return finish(data === PONG);
			first = false;
			clearTimeout(timer);
			timer = setTimeout(() => {
				timer = setTimeout(() => finish(false), 8000);
				link.send(PING);
			}, 25_000);
		};
		link.onclose = link.onerror = () => finish(false);
	});
}

/** A pong proves the key works. A broken connection says nothing about revocation. */
export function accepts(relay, open = dial) {
	return new Promise((resolve) => {
		const link = open(relay);
		const finish = (yes) => {
			clearTimeout(timer);
			link.onclose = link.onerror = link.onmessage = link.onopen = null;
			link.terminate();
			resolve(yes);
		};
		const timer = setTimeout(() => finish(null), 8000);
		link.onopen = () => link.send(PING);
		link.onmessage = ({ data }) => finish(data === PONG ? true : null);
		link.onclose = link.onerror = () => finish(null);
	});
}

// WebSocket.onerror hides the HTTP reply. Send the same upgrade over HTTPS so
// only the relay's explicit refusal (including already deployed Workers) counts.
export function refuses({ host, key }, request = https.request) {
	return new Promise((resolve) => {
		const expected = 'Not found'; // relay.js returns this for a rejected upgrade
		const headers = {
			authorization: `Bearer ${key}`,
			connection: 'Upgrade',
			upgrade: 'websocket',
			'sec-websocket-version': '13',
			'sec-websocket-key': randomBytes(16).toString('base64')
		};
		const req = request(`https://${host}/connect`, { headers, agent: false });
		const timer = setTimeout(() => finish(false), 8000);
		function finish(refused) {
			clearTimeout(timer);
			resolve(refused);
			req.destroy();
		}
		req.on('response', (res) => {
			if (res.statusCode !== 404) return finish(false);
			let body = '';
			res.on('data', (part) => {
				body += part;
				if (body.length > expected.length) finish(false);
			});
			res.on('end', () => finish(body === expected));
			res.on('error', () => finish(false));
		});
		req.on('upgrade', (_response, socket) => {
			socket.destroy();
			finish(false);
		});
		req.on('error', () => finish(false));
		req.end();
	});
}

function exchanges(link, admit, chatAt, used) {
	const streams = new Map();
	let watch = null;
	const look = async () => {
		for (const stream of [...streams.values()].filter(({ still }) => still)) if (!(await stream.still())) finish(stream, 'error');
		if (streams.size) return;
		clearInterval(watch);
		watch = null;
	};

	function finish(stream, type) {
		if (!streams.delete(stream.id)) return;
		stream.wake?.();
		stream.request?.destroy();
		stream.answer?.destroy();
		stream.peer?.close();
		if (type && link.readyState === 1) control(link, stream.id, type);
	}

	async function reply(stream, response, route) {
		const { id } = stream;
		if (!streams.has(id)) return response.destroy();
		stream.answer = response;
		let headers = outgoing(response, route.own, route.to.port, route.chat);
		let source = response;
		if (!route.chat && (!route.friend || route.preview) && isShown(stream.original, response)) {
			headers = dressed(headers, route.preview ? route.own : chatAt);
			source = Readable.from(dress(response));
		} else if (packs(stream.original, response)) {
			headers = zipped(headers);
			source = response.pipe(createGzip({ level: 5 }));
			response.on('error', (error) => source.destroy(error));
		}
		const pairs = Object.entries(headers).flatMap(([name, value]) => [value].flat().map((v) => [name, v]));
		control(link, id, 'head', { status: response.statusCode, headers: pairs });
		for await (const chunk of source) {
			for (let start = 0; start < chunk.length; start += CHUNK) {
				if (!stream.credit) await new Promise((wake) => (stream.wake = wake));
				if (!streams.has(id)) return;
				stream.credit--;
				payload(link, id, chunk.subarray(start, start + CHUNK));
			}
		}
		finish(stream, 'end');
	}

	async function start(stream, message) {
		const { id, path, method, ws, body } = message;
		const route = await admit(message);
		if (!streams.has(id)) return;
		if (route.refused || !/^\/(?!\/)/.test(path) || /[\r\n\\]/.test(path) || method === 'CONNECT') {
			control(link, id, 'head', { status: route.refused || 400, headers: [['cache-control', 'no-store'], ...(route.headers ?? [])] });
			if (method !== 'HEAD') payload(link, id, route.why ?? 'Invalid request');
			return finish(stream, 'end');
		}
		const { to, own, chat } = route;
		if (chat && !to.socketPath) return finish(stream, 'error');
		stream.original = message;
		stream.still = route.still;
		if (!chat && (!route.friend || route.preview) && !ws && path === SCRIPT) {
			control(link, id, 'head', { status: 200, headers: Object.entries(SCRIPT_HEADERS) });
			payload(link, id, await script());
			return finish(stream, 'end');
		}
		const headers = inside(message.headers, own, to.port, chat, route.pass);
		if (ws) {
			const protocols = headers['sec-websocket-protocol']?.split(',').map((p) => p.trim()) ?? [];
			for (const name of Object.keys(headers)) if (name.startsWith('sec-websocket-')) delete headers[name];
			const address = to.address === '::1' ? '[::1]' : '127.0.0.1';
			const target = chat ? `ws+unix://${to.socketPath}:${path}` : `ws://${address}:${to.port}${path}`;
			const peer = stream.peer = new WebSocket(target, { headers, protocols });
			peer.binaryType = 'arraybuffer';
			peer.onopen = () => control(link, id, 'upgrade', { protocol: peer.protocol });
			peer.onmessage = ({ data }) => {
				try { payload(link, id, data); } catch { finish(stream, 'error'); }
			};
			peer.onerror = () => finish(stream, 'error');
			peer.onclose = () => finish(stream, 'end');
			return;
		}

		// Let the HTTP client frame the request itself. Keep compressed replies in
		// their original encoding all the way through the Worker.
		delete headers['content-length'];
		delete headers.expect;
		headers['accept-encoding'] = 'identity';
		const target = chat ? { socketPath: to.socketPath } : { host: to.address, port: to.port };
		const req = stream.request = http.request({ ...target, method, path, headers }, (response) => {
			reply(stream, response, route).catch(() => finish(stream, 'error'));
		});
		req.on('error', () => finish(stream, 'error'));
		if (body) control(link, id, 'credit', { count: WINDOW });
		else req.end();
	}

	return {
		message(data) {
			const frame = unpack(data);
			const { id, type, value } = frame;
			const stream = streams.get(id);
			if (type === 'open') {
				if (stream || streams.size >= LIMIT) return control(link, id, 'error');
				const next = { id, credit: 0 };
				streams.set(id, next);
				watch ??= setInterval(look, 1000);
				used();
				start(next, frame).catch(() => finish(next, 'error'));
			} else if (stream) {
				if (type === 'credit') {
					stream.credit += frame.count;
					stream.wake?.();
				} else if (type === 'data' && stream.peer) stream.peer.send(value);
				else if (type === 'data') stream.request.write(value, () => {
					if (streams.has(id)) control(link, id, 'credit', { count: 1 });
				});
				else if (type === 'end') stream.request.end();
				else finish(stream);
			}
		},
		close() {
			for (const stream of streams.values()) finish(stream);
			clearInterval(watch);
		}
	};
}

// After a network change, start a new session. Never replay a request whose
// response was interrupted, since it may already have changed something.
export function connect(config, find, open = dial, findShared) {
	const admit = admission(config, find, findShared);
	const chatAt = `https://${Object.keys(config.hosts).find((host) => config.hosts[host].kind === 'chat')}`;
	const state = { connected: false, problem: '', used: Date.now(), close: () => {} };
	let backoff = 1000;

	function retry() {
		state.connected = false;
		state.problem = 'Lost the WebSocket to Cloudflare on port 443. Reconnecting…';
		const timer = setTimeout(begin, backoff);
		state.close = () => clearTimeout(timer);
		backoff = Math.min(30_000, backoff * 2);
	}

	function begin() {
		let socket;
		try { socket = open(config.relay); } catch { return retry(); }
		const active = exchanges(socket, admit, chatAt, () => (state.used = Date.now()));
		let deadline = setTimeout(disconnect, 12_000);
		let heartbeat;
		let closed = false;
		function disconnect(reconnect = true) {
			if (closed) return;
			closed = true;
			clearTimeout(deadline);
			clearInterval(heartbeat);
			socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
			active.close();
			socket.terminate();
			if (reconnect) retry();
		}
		function ping() {
			clearTimeout(deadline);
			deadline = setTimeout(disconnect, 10_000);
			socket.send(PING);
		}
		state.close = () => disconnect(false);
		socket.binaryType = 'arraybuffer';
		socket.onopen = () => {
			ping();
			heartbeat = setInterval(ping, 20_000);
		};
		socket.onmessage = ({ data }) => {
			if (data === PONG) {
				clearTimeout(deadline);
				state.connected = true;
				state.problem = '';
				backoff = 1000;
			} else {
				try { active.message(data); } catch { disconnect(); }
			}
		};
		socket.onclose = socket.onerror = () => disconnect();
	}

	begin();
	return state;
}
