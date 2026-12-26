/** What the model may do in a chat, from the least to the most. Chats start with the second. */
export const MODES = [
	{ id: 'read', name: 'Read only', icon: 'eye', about: 'Reads files and searches the web.' },
	{ id: 'ask', name: 'Asks first', icon: 'hand', about: 'Changes files, runs commands and uses MCP tools, once you allow each one.' },
	{ id: 'full', name: 'Full access', icon: 'unlock', about: 'Changes and runs anything on this computer without asking.' }
];

export const isMode = (id) => MODES.some((mode) => mode.id === id);

// Full access is granted to one chat only, including when a new one branches from it.
export const initialMode = (mode) => mode === 'read' ? 'read' : 'ask';
