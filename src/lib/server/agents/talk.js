export function talk(child, on) {
	let complaint = '';
	child.stderr.on('data', (chunk) => (complaint = (complaint + chunk).slice(-2000)));
	child.stdin.on('error', () => {});
	let rest = '';
	child.stdout.setEncoding('utf8');
	child.stdout.on('data', (chunk) => {
		const lines = (rest + chunk).split('\n');
		rest = lines.pop();
		for (const line of lines) {
			if (!line.startsWith('{')) continue;
			try {
				on(JSON.parse(line));
			} catch (cause) {
				console.error('[talk]', cause.message, line.slice(0, 200));
			}
		}
	});
	return {
		write: (message) => child.stdin.write(`${JSON.stringify(message)}\n`),
		complaint: () => complaint.trim()
	};
}
