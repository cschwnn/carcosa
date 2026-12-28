import { json } from '@sveltejs/kit';
import { basename } from 'node:path';
import { offered } from '#lib/server/friend-chat.js';

export async function GET({ locals }) {
	return json({ until: locals.share.until, folder: locals.share.folder ? basename(locals.share.folder) : null, programs: await offered(locals.share) });
}
