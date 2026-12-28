export const PAGES = [
	{ id: 'arena', name: 'Arena' },
	{ id: 'autopilot', name: 'Autopilot' },
	{ id: 'memory', name: 'Memory' },
	{ id: 'settings', name: 'Settings' }
];

export const CATEGORIES = [
	{
		id: 'arena',
		name: 'Arena',
		page: 'arena',
		command: { name: 'arena', also: ['compare', 'versions'], about: 'Give several agents the same task and keep the best result' }
	},
	{
		id: 'autopilot',
		name: 'Autopilot',
		page: 'autopilot',
		command: { name: 'autopilot', also: ['schedule', 'later', 'every'], about: 'Have it do something later, or again and again' }
	},
	{
		id: 'memory',
		name: 'Memory',
		page: 'memory',
		command: { name: 'memory', also: ['notes'], about: 'See and change what agents remember about this project' }
	},
	{
		id: 'agents',
		name: 'Agents and models',
		page: 'settings',
		command: { name: 'agents', also: ['models', 'settings'], about: 'Choose the agents and models to use here' }
	},
	{
		id: 'remote',
		name: 'Remote access',
		page: 'settings',
		command: { name: 'remote', also: ['tunnel'], about: 'Reach this chat from other devices' }
	},
	{
		id: 'tools',
		name: 'MCP servers and plugins',
		page: 'settings',
		command: { name: 'mcp', also: ['plugins'], about: 'Switch MCP servers and plugins on and off' }
	},
	{
		id: 'update',
		name: 'Update',
		page: 'settings',
		command: { name: 'update', also: ['version'], about: 'Look for a new version of carcosa' }
	}
];

export const pageOf = (id) => CATEGORIES.find((category) => category.id === id)?.page ?? id;
