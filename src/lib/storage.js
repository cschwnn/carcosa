// Small JSON values kept in this browser.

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
