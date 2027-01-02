import { reachBy } from './ask.js';
import { keepAt } from './files.js';
import { KEYS, read, write } from './settings/browser.js';

const EVERY = 30_000;
export const OVER = 'This link doesn’t work any more. Ask for a new one.';

export function visit() {
	let programs = $state.raw([]);
	let until = $state(0);
	let over = $state(false);
	let lost = $state(false);
	let loading = $state(true);
	let limits = $state.raw({});
	reachBy('/api/friend/chat', () => (over = true));
	keepAt('/api/friend/files');

	async function load() {
		const response = await fetch('/api/friend').catch(() => null);
		if (response?.status === 403) over = true;
		const said = response?.ok ? await response.json().catch(() => null) : null;
		loading = false;
		lost = !said && !over;
		if (said) ({ until, programs } = said);
	}

	async function checkLimits(when) {
		if (when === 'failed') load();
		const response = await fetch(`/api/friend/usage?when=${when}`).catch(() => null);
		if (response?.ok) limits = await response.json();
	}

	function watch() {
		load();
		checkLimits('start');
		const timer = setInterval(load, EVERY);
		return () => clearInterval(timer);
	}

	function end() {
		if (!until || over) return;
		const timer = setTimeout(() => (over = true), Math.max(0, until - Date.now()));
		return () => clearTimeout(timer);
	}

	const kept = () => read(KEYS.chats.guest);

	return {
		get until() {
			return until;
		},
		get over() {
			return over;
		},
		get lost() {
			return lost;
		},
		load,
		watch,
		end,
		source: { programs: () => programs, isLoading: () => loading, usage: () => limits, checkLimits, load, picked: () => read(KEYS.models.picked) },
		current: () => kept()?.id,
		saved: {
			known: () => null,
			list: async () => [],
			get: async (id) => (kept()?.id === id ? kept() : null),
			save: async (chat) => (chat.turns.length && write(KEYS.chats.guest, chat), true),
			remove: async (id) => kept()?.id === id && localStorage.removeItem(KEYS.chats.guest),
			newer: async () => null,
			adopt() {},
			merge() {},
			isSaving: () => false,
			bringOver: async () => {},
			firstVisit: () => true,
			unread: () => [],
			setUnread() {}
		}
	};
}
