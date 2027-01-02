import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { FRIEND_BYTES, MAX_FILES } from '../settings/limits.js';
import { discard, find, isId, pictureIn, store, TEMPORARY } from './files.js';

// The pictures a friend attaches. They're with the copies of private chats, which go by themselves after a day.
// A mark next to each says which link it came through, and nobody with a link gets to any other file.

const PER_LINK = 200 * 1024 * 1024;
const ENDINGS = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp' };
const markOf = (id) => `friend-${id}`;

const refuse = (status, text) => {
	throw Object.assign(new Error(text), { status });
};
const TOO_MUCH = `Attach up to ${MAX_FILES} pictures, ${FRIEND_BYTES / 1024 / 1024} MB together.`;

export const owns = async (share, id) => isId(id) && Boolean(share.id) && (await stat(join(TEMPORARY, id, markOf(share.id))).then((info) => info.isDirectory(), () => false));
export const owned = async (share, ids) => (await Promise.all(ids.map(async (id) => ((await owns(share, id)) ? id : [])))).flat();

const allOf = async (share) => owned(share, (await readdir(TEMPORARY).catch(() => [])).filter(isId));

// The length a request claims doesn't get through the connection, so what arrives is counted.
async function formIn(request) {
	const parts = [];
	let size = 0;
	for await (const part of request.body ?? []) {
		if ((size += part.length) > FRIEND_BYTES + 100_000) refuse(413, TOO_MUCH);
		parts.push(part);
	}
	return new Response(Buffer.concat(parts), { headers: { 'content-type': request.headers.get('content-type') ?? '' } }).formData().catch(() => refuse(400, 'Those pictures didn’t arrive in one piece. Try again.'));
}

async function take(share, request) {
	const files = (await formIn(request)).getAll('files').filter((entry) => entry instanceof File);
	if (!files.length) refuse(400, 'No pictures arrived.');
	if (files.length > MAX_FILES || files.reduce((sum, { size }) => sum + size, 0) > FRIEND_BYTES) refuse(413, TOO_MUCH);
	const pictures = await Promise.all(
		files.map(async (file) => {
			const bytes = await file.arrayBuffer();
			const ending = ENDINGS[pictureIn(Buffer.from(bytes, 0, Math.min(12, bytes.byteLength)))];
			if (!ending) refuse(415, 'Only pictures can be sent here: PNG, JPEG, GIF or WebP.');
			return new File([bytes], `${basename(file.name, extname(file.name)).slice(0, 80) || 'picture'}${ending}`);
		})
	);
	const before = (await Promise.all((await allOf(share)).map(find))).reduce((sum, file) => sum + (file?.size ?? 0), 0);
	if (pictures.reduce((sum, { size }) => sum + size, before) > PER_LINK) refuse(413, 'That’s all the room this link has for pictures. Start a new chat to clear the ones in this one.');

	const stored = [];
	try {
		for (const picture of pictures) {
			const kept = await store(picture, true);
			stored.push(kept);
			await mkdir(join(TEMPORARY, kept.id, markOf(share.id)));
		}
	} catch (cause) {
		await discard(stored.map(({ id }) => id));
		throw cause;
	}
	return stored;
}

let last = Promise.resolve(); // one at a time, so that together they stay in their room

/** Keeps the pictures in a request, and resolves to { id, name, size, image } for each. */
export function keep(share, request) {
	const mine = last.then(() => take(share, request));
	last = mine.catch(() => {});
	return mine;
}

export const drop = async (share, ids) => discard(await owned(share, ids));

export const dropAll = async (share) => {
	for (const id of await allOf(share)) await rm(join(TEMPORARY, id), { recursive: true, force: true });
};
