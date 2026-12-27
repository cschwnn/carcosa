self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
	const { title, body, tag, chat } = event.data.json();
	event.waitUntil(self.registration.showNotification(title, { body, tag, icon: '/icon-192.png', data: { chat } }));
});

self.addEventListener('notificationclick', (event) => {
	const { chat } = event.notification.data ?? {};
	event.notification.close();
	event.waitUntil(open(chat));
});

async function open(chat) {
	const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
	const page = pages.find(({ url }) => chat && new URL(url).pathname === `/chat/${chat}`) ?? pages.find(({ visibilityState }) => visibilityState === 'visible') ?? pages[0];
	if (!page) return self.clients.openWindow(chat ? `/chat/${chat}` : '/');
	await page.focus().catch(() => {});
	if (chat) page.postMessage({ open: chat });
}
