export const WIDTH = 'min(440px, calc(100% - 16px))';

export const CATEGORIES = [
	{
		id: 'arena',
		name: 'Arena',
		icon: 'versions',
		quiet: true,
		height: 'min(620px, 82cqh)',
		command: { name: 'arena', also: ['compare', 'versions'], about: 'Give several agents the same task and keep the best result' }
	},
	{
		id: 'autopilot',
		name: 'Autopilot',
		icon: 'calendar',
		quiet: true,
		height: 'min(620px, 82cqh)',
		command: { name: 'autopilot', also: ['schedule', 'later', 'every'], about: 'Have it do something later, or again and again' }
	},
	{
		id: 'memory',
		name: 'Memory',
		icon: 'bookmark',
		quiet: true,
		height: 'min(520px, 80cqh)',
		command: { name: 'memory', also: ['notes'], about: 'See and change what agents remember about this project' }
	},
	{
		id: 'update',
		name: 'Update',
		icon: 'update',
		quiet: true,
		height: 'min(360px, 70cqh)',
		command: { name: 'update', also: ['version'], about: 'Look for a new version of Carcosa' }
	},
	{
		id: 'agents',
		name: 'Agents and models',
		icon: 'chip',
		height: 'min(440px, 70cqh)',
		command: { name: 'agents', also: ['models'], about: 'Choose the agents and models to use here' }
	},
	{
		id: 'remote',
		name: 'Remote access',
		icon: 'web',
		height: 'min(520px, 80cqh)',
		command: { name: 'remote', also: ['tunnel'], about: 'Reach this chat from other devices' }
	},
	{
		id: 'tools',
		name: 'MCP servers and plugins',
		icon: 'plug',
		height: 'min(440px, 70cqh)',
		command: { name: 'mcp', also: ['plugins'], about: 'Switch MCP servers and plugins on and off' }
	}
];

export const TABS = ['arena', 'autopilot', 'memory'];
export const GROUPS = [['agents', 'tools'], ['remote', 'bell'], ['update']];
