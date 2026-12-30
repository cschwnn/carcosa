import { dayTime, timeLeft } from '../when.js';

const LOW = 20;
const MINUTE = 60_000;

export const AGES = { start: 360 * MINUTE, look: 5 * MINUTE, reply: MINUTE, failed: 5000 };

export const windowName = (minutes) => (minutes < 1440 ? 'h' : minutes < 10080 ? 'd' : minutes < 40320 ? 'w' : 'm');
export const limitText = ({ name, left }) => `${name}${left}%`;
export const isLow = ({ left }) => left <= LOW;
export const startsOver = ({ resets }, now = Date.now()) => (resets > now ? `starts over ${dayTime(resets, undefined, now)}, ${timeLeft(resets, now)}` : '');
