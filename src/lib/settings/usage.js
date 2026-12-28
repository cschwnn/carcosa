import { dayTime } from '../when.js';

const NAMES = { 300: '5h', 1440: 'd', 10080: 'w', 43200: 'm' };
const LOW = 20;

export const windowName = (minutes) => NAMES[minutes] ?? `${Math.round(minutes / 60)}h`;
export const isLow = ({ left }) => left <= LOW;
export const startsOver = ({ resets }) => (resets > Date.now() ? `starts over ${dayTime(resets)}` : '');
