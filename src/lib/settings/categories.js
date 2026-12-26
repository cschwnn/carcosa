export const CATEGORIES = [
	{
		id: 'agents',
		name: 'Agents and models',
		icon: 'chip',
		place: 'right-20',
		height: 'min(440px, 70cqh)',
		width: 'min(440px, calc(100% - 16px))',
		command: { name: 'agents', also: ['models'], about: 'Choose the agents and models to use here' }
	},
	{
		id: 'remote',
		name: 'Remote access',
		icon: 'web',
		place: 'right-11',
		height: 'min(520px, 80cqh)',
		width: 'min(380px, calc(100% - 16px))',
		command: { name: 'remote', also: ['tunnel'], about: 'Reach this chat from other devices' }
	},
	{
		id: 'tools',
		name: 'MCP servers and plugins',
		icon: 'plug',
		place: 'right-2',
		height: 'min(440px, 70cqh)',
		width: 'min(440px, calc(100% - 16px))',
		command: { name: 'mcp', also: ['plugins'], about: 'Switch MCP servers and plugins on and off' }
	}
];
