import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const SCRIPT = '/__carcosa/mark.js';
const TAG = `<script src="${SCRIPT}"></script>`;
const FAR = 64 * 1024;

export const script = () => readFile(join(process.cwd(), 'src/lib/server/view/mark.js'));
export const SCRIPT_HEADERS = { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };

export const isShown = ({ method, headers: asked }, { headers }) =>
	method === 'GET' && asked['sec-fetch-dest'] === 'iframe' && /^text\/html\b/i.test(headers['content-type'] ?? '') && !headers['content-encoding'];

export function dressed({ 'content-length': _length, 'x-frame-options': _frame, 'content-security-policy': _policy, etag: _etag, 'last-modified': _changed, ...headers }, chat) {
	return { ...headers, 'content-security-policy': `frame-ancestors ${chat}`, 'cache-control': 'no-store' };
}

function add(html) {
	const at = html.match(/<head(\s[^>]*)?>/i) ?? html.match(/<!doctype[^>]*>/i);
	const end = at ? at.index + at[0].length : 0;
	return html.slice(0, end) + TAG + html.slice(end);
}

export async function* dress(body) {
	let start = Buffer.alloc(0);
	let done = false;
	for await (const chunk of body) {
		if (done) yield chunk;
		else {
			start = Buffer.concat([start, chunk]);
			const text = start.toString('latin1');
			if (!/<head(\s[^>]*)?>/i.test(text) && start.length < FAR) continue;
			done = true;
			yield Buffer.from(add(text), 'latin1');
		}
	}
	if (!done) yield Buffer.from(add(start.toString('latin1')), 'latin1');
}
