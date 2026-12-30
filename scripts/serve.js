import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createReadableStream, getRequest, setResponse } from '@sveltejs/kit/node';
import sirv from 'sirv';
import { serveKeeper } from '../src/lib/server/remote/socket.js';

process.env.NODE_ENV ??= 'production';
const root = join(import.meta.dirname, '..');
process.chdir(root);
const built = join(root, '.svelte-kit', 'output');
const port = Number(process.argv[2]) || 5173;

if (!existsSync(join(built, 'server', 'manifest.js'))) {
	console.error('Carcosa isn’t built yet. Run: bun run build');
	process.exit(1);
}

const { configure } = await import(join(built, 'server', 'index.js'));
const { manifest } = await import(join(built, 'server', 'manifest.js'));
const app = await configure({ manifest, env: process.env, read: (file) => createReadableStream(join(built, 'server', file)), assets: '' });
await app.init();

const files = sirv(join(built, 'client'), {
	setHeaders: (response, path) => {
		if (path.startsWith('/_app/immutable/')) response.setHeader('cache-control', 'public,max-age=31536000,immutable');
	}
});

async function answer(request, response) {
	try {
		const asked = await getRequest({ base: `http://${request.headers.host}`, request, response });
		await setResponse(response, await app.respond(asked, { getClientAddress: () => request.socket.remoteAddress ?? '127.0.0.1', read: (file) => readFileSync(join(built, 'server', file)) }));
	} catch (cause) {
		console.error('[serve]', cause);
		if (!response.headersSent) response.writeHead(500);
		response.end();
	}
}

const handle = (request, response) => files(request, response, () => answer(request, response));
const server = createServer(handle);
serveKeeper({ httpServer: server, middlewares: handle });
server.on('error', (cause) => {
	console.error(cause.code === 'EADDRINUSE' ? `Port ${port} is already in use` : cause);
	process.exit(1);
});
server.listen(port, 'localhost', () => console.log(`Carcosa is at http://localhost:${port}`));
for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(name, () => process.exit());
