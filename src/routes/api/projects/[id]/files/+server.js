import { error, json } from '@sveltejs/kit';
import { MAX_BYTES, PROJECT_FILES } from '#lib/settings/limits.js';
import { onlyOwnPage } from '#lib/server/local.js';
import { addFiles, list, removeFile } from '#lib/server/projects.js';

const failed = ({ message }) => error(409, message);

export async function POST({ params, request, url }) {
	onlyOwnPage(request, url);
	if (Number(request.headers.get('content-length')) > MAX_BYTES + 100_000) error(413, `A project has room for ${PROJECT_FILES} files, ${MAX_BYTES / 1024 / 1024} MB together.`);
	const form = await request.formData().catch(() => error(400, 'Those files didn’t arrive in one piece. Try again.'));
	const files = form.getAll('files').filter((entry) => entry instanceof File);
	if (!files.length) error(400, 'No files arrived.');
	await addFiles(params.id, files).catch(failed);
	return json({ projects: await list() });
}

export async function DELETE({ params, request, url }) {
	onlyOwnPage(request, url);
	const { file } = (await request.json().catch(() => null)) ?? {};
	await removeFile(params.id, file).catch(failed);
	return json({ projects: await list() });
}
