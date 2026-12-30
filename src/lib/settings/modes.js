/** What the model may do in a chat, from the least to the most. Chats start with Asks first. */
export const MODES = [
	{ id: 'read', name: 'Read only', icon: 'eye', changes: false, says: 'is read only', about: 'Reads files and searches the web.', alone: 'It can only read files and search the web, so it can’t run anything, such as tests.' },
	{ id: 'plan', name: 'Plans first', icon: 'plan', changes: false, says: 'only plans so far', about: 'Looks around and proposes a plan. Changes nothing until you agree.', alone: 'It leaves a plan in the chat and changes nothing. You read it later and let it begin.' },
	{ id: 'ask', name: 'Asks first', icon: 'hand', changes: true, about: 'Changes files, runs commands and uses MCP tools, once you allow each one.', alone: 'It stops at each change and command until you allow it.' },
	{ id: 'full', name: 'Full access', icon: 'unlock', changes: true, about: 'Changes and runs anything on this computer without asking.', alone: 'It will change and run anything on this computer without asking, while nobody is watching. Something it reads could talk it into harm.' }
];

export const isMode = (id) => MODES.some((mode) => mode.id === id);
export const modeName = (id) => MODES.find((mode) => mode.id === id)?.name;
export const mayChange = (id) => MODES.some((mode) => mode.id === id && mode.changes);
export const refuses = (command, id) => `/${command} runs commands or changes files, and this chat ${MODES.find((mode) => mode.id === id).says}. Switch it with /asks-first.`;

// Full access is granted to one chat only, including when a new one branches from it.
export const initialMode = (mode) => (isMode(mode) && mode !== 'full' ? mode : 'ask');
