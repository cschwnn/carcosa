// The computer's own notifications, for when the chat isn't in front. Off until they're switched on.

import { KEYS, read, write } from './settings/browser.js';

const WANTED = KEYS.notifications.wanted;

export const possible = () => 'Notification' in window;
export const blocked = () => possible() && Notification.permission === 'denied';
export const wanted = () => possible() && Notification.permission === 'granted' && read(WANTED) === true;

/** Switches them on or off. The browser asks for its permission the first time. Returns whether they're on. */
export async function want(on) {
	const allowed = on && possible() && (await Notification.requestPermission()) === 'granted';
	write(WANTED, allowed);
	return allowed;
}

/** `tag` keeps two windows from saying the same thing twice. */
export function notify(title, { body, tag, onclick }) {
	if (!wanted() || document.hasFocus()) return;
	const note = new Notification(title, { body, tag });
	note.onclick = () => {
		window.focus();
		note.close();
		onclick();
	};
}
