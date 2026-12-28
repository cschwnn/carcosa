// Small JSON values kept in this browser.

export const KEYS = {
	chats: { mode: 'local-chat.mode', folders: 'local-chat.folders', visited: 'local-chat.visited', unread: 'local-chat.unread', before: 'local-chat.chats', drafts: 'local-chat.drafts', opinion: 'local-chat.opinion', guest: 'carcosa.friend' },
	models: { picked: 'local-chat.model', known: 'local-chat.models' },
	notifications: { wanted: 'local-chat.notify' }
};

export const read = (key) => {
	try {
		return JSON.parse(localStorage.getItem(key));
	} catch {
		return null;
	}
};

export const write = (key, value) => {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Storage is full or blocked. The chat still works, it just isn't saved.
	}
};
