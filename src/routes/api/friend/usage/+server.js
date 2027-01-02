import { json } from '@sveltejs/kit';
import { limitsSeen } from '#lib/server/friend-chat.js';
import { AGES } from '#lib/settings/usage.js';

export async function GET({ locals, url }) {
	return json(await limitsSeen(locals.share, AGES[url.searchParams.get('when')] ?? AGES.look));
}
