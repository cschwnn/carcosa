// Small JSON values kept in this browser.

export const read = (storage, key) => {
	try {
		return JSON.parse(storage.getItem(key));
	} catch {
		return null;
	}
};

export const write = (storage, key, value) => {
	try {
		storage.setItem(key, JSON.stringify(value));
	} catch {
		// Storage is full or blocked. The chat still works, it just isn't saved.
	}
};
