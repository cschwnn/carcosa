/** What the model may do in a chat, from the least to the most. Chats start with the second. */
export const MODES = [
	{ id: 'read', name: 'Read only', icon: 'eye', about: 'Reads files and searches the web.', alone: 'It can only read files and search the web, so it can’t run anything, such as tests.' },
	{ id: 'ask', name: 'Asks first', icon: 'hand', about: 'Changes files, runs commands and uses MCP tools, once you allow each one.', alone: 'It stops at each change and command until you allow it.' },
	{ id: 'full', name: 'Full access', icon: 'unlock', about: 'Changes and runs anything on this computer without asking.', alone: 'It will change and run anything on this computer without asking, while nobody is watching. Something it reads could talk it into harm.' }
];

export const isMode = (id) => MODES.some((mode) => mode.id === id);

// Full access is granted to one chat only, including when a new one branches from it.
export const initialMode = (mode) => mode === 'read' ? 'read' : 'ask';
