// The computer's own notifications, for when the chat isn't in front. Off until they're switched on.

import { asJson } from './browser.js';
import { KEYS, read, write } from './settings/browser.js';

const WANTED = KEYS.notifications.wanted;
const WORKER = '/push-worker.js';

let pushed = false;
let show = () => {};

export const possible = () => 'Notification' in window;
export const blocked = () => possible() && Notification.permission === 'denied';
export const wanted = () => possible() && Notification.permission === 'granted' && read(WANTED) === true;
export const isPushed = () => pushed;
export const needsHome = () => !possible() && navigator.standalone === false;

const registered = async () => (await navigator.serviceWorker?.getRegistration('/').catch(() => null)) ?? null;
const said = (response) => (response.ok ? response : Promise.reject(new Error(`The server answered ${response.status}.`)));

async function subscribe() {
	if (!('serviceWorker' in navigator && 'PushManager' in window)) return false;
	const { key } = await said(await fetch('/api/push')).json();
	await navigator.serviceWorker.register(WORKER);
	const { pushManager } = await navigator.serviceWorker.ready;
	const options = { userVisibleOnly: true, applicationServerKey: key };
	const before = await pushManager.getSubscription();
	const device = await pushManager.subscribe(options).catch(async (cause) => {
		if (!before) throw cause;
		await before.unsubscribe();
		return pushManager.subscribe(options);
	});
	said(await fetch('/api/push', asJson('POST', device)));
	return true;
}

async function unsubscribe() {
	const device = await (await registered())?.pushManager?.getSubscription();
	if (!device) return;
	await device.unsubscribe();
	await fetch('/api/push', asJson('DELETE', { endpoint: device.endpoint }));
}

const settle = async () => {
	pushed = await subscribe().catch((cause) => (console.warn('No notifications without the page:', cause.message), false));
};

export function start(open) {
	show = open;
	const heard = ({ data }) => data?.open && show(data.open);
	navigator.serviceWorker?.addEventListener('message', heard);
	navigator.serviceWorker?.startMessages();
	if (wanted()) settle();
	return () => navigator.serviceWorker?.removeEventListener('message', heard);
}

/** Switches them on or off. The browser asks for its permission the first time. Returns whether they're on. */
export async function want(on) {
	const allowed = on && possible() && (await Notification.requestPermission()) === 'granted';
	write(WANTED, allowed);
	if (allowed) await settle();
	else {
		pushed = false;
		await unsubscribe().catch(() => {});
	}
	return allowed;
}

/** `tag` keeps two windows from saying the same thing twice. */
export async function notify(title, { body, tag, chat = null }) {
	if (!wanted() || document.hasFocus() || (pushed && chat)) return;
	const worker = await registered();
	if (worker?.active) return worker.showNotification(title, { body, tag, icon: '/icon-192.png', data: { chat } });
	const note = new Notification(title, { body, tag });
	note.onclick = () => {
		window.focus();
		note.close();
		if (chat) show(chat);
	};
}
