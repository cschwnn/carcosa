import { blocked, isPushed, needsHome, possible, want, wanted } from './notify.js';

export const bell = $state({ on: false, stuck: false, pushed: false, busy: false, hint: false });

export const HOW = 'For notifications, add this page to your Home Screen: Share, then Add to Home Screen. Open it from there and tap the bell.';

export const offered = () => possible() || needsHome();

export function lookAtBell() {
	Object.assign(bell, { on: wanted(), stuck: blocked(), pushed: isPushed(), hint: false });
}

export async function ring() {
	if (needsHome()) return void (bell.hint = !bell.hint);
	bell.busy = true;
	bell.on = await want(!bell.on);
	Object.assign(bell, { stuck: blocked(), pushed: isPushed(), busy: false });
}

export function saysBell() {
	if (bell.stuck) return 'Notifications are blocked for this page in the browser’s settings';
	if (bell.on) return bell.pushed ? 'Notifications are on' : 'Notifications are on while this page is open';
	return 'Notify me when a reply is ready or needs me';
}
