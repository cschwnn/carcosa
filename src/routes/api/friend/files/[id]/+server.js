import { error } from '@sveltejs/kit';
import { owns } from '#lib/server/friend-pictures.js';
import { GET as show } from '../../../files/[id]/+server.js';

export async function GET(event) {
	if (!(await owns(event.locals.share, event.params.id))) error(404, 'No such picture.');
	return show(event);
}
