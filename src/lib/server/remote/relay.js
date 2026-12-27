// Cloudflare entry point for the computer only. The seven Access-protected Workers
// have private bindings to the same object. The one for friends is
// open to everybody, and the computer checks each of its requests for a link that still counts.
import { DurableObject } from 'cloudflare:workers';
import { CHUNK, LIMIT, PING, PONG, WINDOW, control, payload, unpack } from './wire.js';

function connector(request, env) {
	const url = new URL(request.url);
	return url.host === env.ADDRESS && url.pathname === '/connect' && request.method === 'GET' &&
		request.headers.get('upgrade')?.toLowerCase() === 'websocket' && env.KEY &&
		request.headers.get('authorization') === 'Bearer ' + env.KEY;
}

export default {
	fetch(request, env) {
		if (!connector(request, env)) return new Response('Not found', { status: 404 });
		return env.LINK.get(env.LINK.idFromName('home')).fetch(request);
	}
};

const offline = () => new Response('The computer is offline. Check Remote access on the Mac.', {
	status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '3' }
});

export class Link extends DurableObject {
	constructor(ctx, env) {
		super(ctx, env);
		this.pending = new Map();
		this.next = crypto.getRandomValues(new Uint32Array(1))[0];
		this.mac = ctx.getWebSockets('mac').find((ws) => ws.readyState === 1);
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
	}

	fetch(request) {
		const { host, pathname, search } = new URL(request.url);
		if (host === this.env.ADDRESS) {
			if (!connector(request, this.env)) return new Response(null, { status: 403 });
			if (this.mac) {
				const old = this.mac;
				this.disconnected(old);
				old.close(1000, 'Reconnected');
			}
			const [client, server] = Object.values(new WebSocketPair());
			this.ctx.acceptWebSocket(server, ['mac']);
			this.mac = server;
			return new Response(null, { status: 101, webSocket: client });
		}

		const friend = Boolean(this.env.FRIEND) && host === this.env.FRIEND;
		const token = request.headers.get('cf-access-jwt-assertion');
		if (!friend && (!token || !this.env.HOSTS.split(',').includes(host))) return new Response(null, { status: 403 });
		const mac = this.mac;
		if (mac?.readyState !== 1) return offline();
		if (friend && [...this.pending.values()].filter((one) => one.friend).length >= LIMIT / 2) return new Response('Too many requests', { status: 429 });
		if (this.pending.size >= LIMIT) return new Response('Too many requests', { status: 429 });
		const id = this.next = (this.next + 1) >>> 0;
		const ws = request.headers.get('upgrade')?.toLowerCase() === 'websocket';
		const { method } = request;
		const headers = Object.fromEntries([...request.headers].filter(([key]) =>
			!/^(cf-|x-remote-|x-local-chat|connection$|upgrade$|transfer-encoding$|host$)/i.test(key)));
		headers['x-remote-host'] = host;
		if (!friend) headers['x-remote-token'] = token;
		const body = !ws && request.body !== null;
		return new Promise((resolve) => {
			const stream = { id, mac, resolve, ws, method, request, friend };
			this.pending.set(id, stream);
			stream.abort = () => this.finish(stream, true);
			request.signal.addEventListener('abort', stream.abort, { once: true });
			this.timeout(stream);
			try {
				control(mac, id, 'open', { path: pathname + search, method, headers, ws, body });
				if (body) this.upload(stream).catch(stream.abort);
			} catch { stream.abort(); }
		});
	}

	timeout(stream) {
		clearTimeout(stream.timer);
		stream.timer = setTimeout(stream.abort, 60_000);
	}

	async upload(stream) {
		const { request, mac, id } = stream;
		const reader = stream.reader = request.body.getReader();
		stream.credit = 0;
		while (this.pending.has(id)) {
			const { value, done } = await reader.read();
			if (!this.pending.has(id)) return;
			if (done) {
				stream.reader = null;
				control(mac, id, 'end');
				return;
			}
			for (let start = 0; start < value.length; start += CHUNK) {
				if (!stream.credit) await new Promise((wake) => (stream.wake = wake));
				if (!this.pending.has(id)) return;
				stream.credit--;
				this.timeout(stream);
				payload(mac, id, value.subarray(start, start + CHUNK));
			}
		}
	}

	webSocketMessage(mac, data) {
		if (this.mac !== mac) return;
		const { id, type, value, status, headers, protocol, count } = unpack(data);
		const stream = this.pending.get(id);
		if (!stream) return;
		try {
			if (type === 'credit') {
				stream.credit += count;
				stream.wake?.();
			} else if (type === 'head') {
				clearTimeout(stream.timer);
				const empty = stream.method === 'HEAD' || [204, 205, 304].includes(status);
				const body = empty ? null : new ReadableStream({
					start(controller) { stream.controller = controller; },
					pull: (controller) => {
						if (!this.pending.has(id)) return;
						const needed = controller.desiredSize - stream.outstanding;
						if (needed > 0) {
							stream.outstanding += needed;
							control(mac, id, 'credit', { count: needed });
						}
					},
					cancel: stream.abort
				}, { highWaterMark: WINDOW });
				stream.outstanding = 0;
				stream.resolve(new Response(body, { status, headers, encodeBody: 'manual' }));
			} else if (type === 'upgrade' && stream.ws) {
				clearTimeout(stream.timer);
				const [client, peer] = Object.values(new WebSocketPair());
				stream.peer = peer;
				peer.binaryType = 'arraybuffer';
				peer.accept();
				peer.addEventListener('message', ({ data }) => {
					try { payload(mac, id, data); } catch { stream.abort(); }
				});
				peer.addEventListener('close', stream.abort);
				peer.addEventListener('error', stream.abort);
				const selected = protocol ? { 'sec-websocket-protocol': protocol } : {};
				stream.resolve(new Response(null, { status: 101, headers: selected, webSocket: client }));
			} else if (type === 'data') {
				if (stream.peer) stream.peer.send(value);
				else {
					stream.outstanding--;
					stream.controller.enqueue(value);
				}
			} else this.finish(stream, false, type === 'end');
		} catch { stream.abort(); }
	}

	finish(stream, cancel, complete = false) {
		const { id, mac, controller, peer } = stream;
		if (!this.pending.delete(id)) return;
		clearTimeout(stream.timer);
		stream.request.signal.removeEventListener('abort', stream.abort);
		stream.reader?.cancel().catch(() => {});
		stream.wake?.();
		if (cancel && mac.readyState === 1) control(mac, id, 'cancel');
		if (peer?.readyState === 1) peer.close(complete ? 1000 : 1011);
		if (controller) {
			if (complete) controller.close();
			else controller.error(new Error('Connection interrupted'));
		} else if (!peer || !complete) stream.resolve(offline());
	}

	disconnected(mac) {
		if (this.mac !== mac) return;
		this.mac = null;
		for (const stream of this.pending.values()) this.finish(stream, false);
	}

	webSocketClose(mac) { this.disconnected(mac); }
	webSocketError(mac) { this.disconnected(mac); }
}
