import { lstatSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { prepareRuntime, remoteProof, socketFor } from '../access.js';
import { startCleanup } from '../files.js';

// Serve the same app to the keeper through an account-private Unix socket.
// The public TCP port is never a forwarding destination for chat traffic.
export function serveKeeper({ httpServer, middlewares }) {
	if (!httpServer) return;
	prepareRuntime();
	httpServer.once('listening', () => {
		const path = socketFor(httpServer.address().port);
		const previous = lstatSync(path, { throwIfNoEntry: false });
		if (previous) {
			if (!previous.isSocket() || previous.uid !== process.getuid()) throw new Error(`Unexpected file at ${path}`);
			unlinkSync(path);
		}
		const bridge = createServer((request, response) => {
			request.headers['x-local-chat-remote'] = remoteProof;
			middlewares(request, response);
		});
		bridge.on('upgrade', (...args) => httpServer.emit('upgrade', ...args));
		bridge.listen(path);
		const cleanup = startCleanup();
		httpServer.once('close', () => {
			clearInterval(cleanup);
			bridge.close();
		});
	});
}
