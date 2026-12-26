import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { serveKeeper } from './src/lib/server/remote/socket.js';

export default defineConfig({
	server: { cors: false },
	preview: { cors: false },
	plugins: [
		{ name: 'carcosa-keeper', configureServer: serveKeeper, configurePreviewServer: serveKeeper },
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
			}
		})
	]
});
