import { json } from '@sveltejs/kit';
import { offered } from '#lib/server/friend-chat.js';

export async function GET({ locals }) {
	return json({ until: locals.share.until, programs: await offered(locals.share) });
}
