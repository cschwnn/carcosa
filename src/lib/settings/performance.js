export const MINUTES = [1, 5, 10, 15, 30, null];
export const USUAL = { unload: true, minutes: 5 };

export const isPerformance = ({ unload, minutes } = {}) => typeof unload === 'boolean' && MINUTES.includes(minutes);
export const unloads = ({ unload, minutes }) => unload && minutes !== null;
export const minutesText = (minutes) => (minutes === null ? 'Never' : `${minutes} min`);
export const memoryText = (bytes) => {
	const mega = bytes / 1024 ** 2;
	return mega < 1000 ? `${Math.round(mega)} MB` : `${(mega / 1024).toFixed(1)} GB`;
};
