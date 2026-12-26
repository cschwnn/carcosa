export const WIDTH = 'min(440px, calc(100% - 16px))';

export const CATEGORIES = [
	{
		id: 'update',
		name: 'Update',
		icon: 'update',
		place: 'right-29',
		quiet: true,
		height: 'min(360px, 70cqh)',
		command: { name: 'update', also: ['version'], about: 'Look for a new version of Carcosa' }
	},
	{
		id: 'agents',
		name: 'Agents and models',
		icon: 'chip',
		place: 'right-20',
		height: 'min(440px, 70cqh)',
		command: { name: 'agents', also: ['models'], about: 'Choose the agents and models to use here' }
	},
	{
		id: 'remote',
		name: 'Remote access',
		icon: 'web',
		place: 'right-11',
		height: 'min(520px, 80cqh)',
		command: { name: 'remote', also: ['tunnel'], about: 'Reach this chat from other devices' }
	},
	{
		id: 'tools',
		name: 'MCP servers and plugins',
		icon: 'plug',
		place: 'right-2',
		height: 'min(440px, 70cqh)',
		command: { name: 'mcp', also: ['plugins'], about: 'Switch MCP servers and plugins on and off' }
	}
];
