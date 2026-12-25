// One channel per HTTP exchange or browser WebSocket. A small window bounds how much
// each HTTP stream can have in flight, even if a phone or the local app stops reading.
export const WINDOW = 8;
export const CHUNK = 64 * 1024;
export const LIMIT = 64;
export const PING = 'ping';
export const PONG = 'pong';

export function control(socket, id, type, fields) {
	socket.send(JSON.stringify({ id, type, ...fields }));
}

// Text on the wire is always a control message. Browser text frames travel as UTF-8.
export function payload(socket, id, value) {
	const text = typeof value === 'string';
	const bytes = text ? new TextEncoder().encode(value) : new Uint8Array(value.buffer ?? value, value.byteOffset, value.byteLength);
	if (bytes.length > 8 * 1024 * 1024) throw new Error('Frame too large');
	const frame = new Uint8Array(5 + bytes.length);
	new DataView(frame.buffer).setUint32(0, id);
	frame[4] = Number(text);
	frame.set(bytes, 5);
	socket.send(frame);
}

export function unpack(data) {
	if (typeof data === 'string') return JSON.parse(data);
	const view = new DataView(data);
	const bytes = new Uint8Array(data, 5);
	return { id: view.getUint32(0), type: 'data', value: view.getUint8(4) ? new TextDecoder().decode(bytes) : bytes };
}
