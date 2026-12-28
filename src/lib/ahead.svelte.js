export function ahead() {
	let said = $state.raw(null);
	let steps = $state.raw([]);
	let problem = $state('');
	let moves = 0;
	let looks = 0;
	let latest = 0;
	let last = Promise.resolve();
	const now = $derived(said && steps.reduce((all, change) => change(all), said));

	const take = (found) => ([said, problem] = [found, '']);

	return {
		get now() {
			return now;
		},
		get problem() {
			return problem;
		},
		async look(ask) {
			const [mine, before] = [++looks, moves];
			try {
				const found = await ask();
				if (before === moves && mine > latest) {
					latest = mine;
					take(found);
				}
			} catch (cause) {
				if (!said) problem = cause.message;
			}
			return now;
		},
		do(change, work) {
			const step = (all) => change(all);
			moves++;
			steps = [...steps, step];
			const settle = () => {
				moves++;
				steps = steps.filter((one) => one !== step);
			};
			const done = last.then(work).then(
				(found) => {
					settle();
					take(found);
				},
				(cause) => {
					settle();
					throw cause;
				}
			);
			last = done.catch(() => {});
			return done;
		}
	};
}
