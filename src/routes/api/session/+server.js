import { homedir } from 'node:os';
import { error, json } from '@sveltejs/kit';
import { signIn } from '#lib/server/access.js';
import { chats } from '#lib/server/settings/environment.js';

function profile(token) {
	const name = chats.person();
	return json({ token, name: name.charAt(0).toUpperCase() + name.slice(1), folder: chats.folder(), home: homedir() }, {
		headers: { 'cache-control': 'no-store' }
	});
}

export const GET = () => profile();

export async function POST({ request }) {
	if (request.headers.has('x-local-chat-remote')) error(403);
	const token = signIn((await request.json().catch(() => null))?.code);
	if (!token) error(401, 'That code is wrong or expired.');
	return profile(token);
}
