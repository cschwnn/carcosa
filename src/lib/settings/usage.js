import { dayTime, timeLeft } from '../when.js';

const LOW = 20;

export const windowName = (minutes) => (minutes < 1440 ? 'h' : minutes < 10080 ? 'd' : minutes < 40320 ? 'w' : 'm');
export const limitText = ({ name, left }) => `${name}${left}%`;
export const isLow = ({ left }) => left <= LOW;
export const startsOver = ({ resets }, now = Date.now()) => (resets > now ? `starts over ${dayTime(resets, undefined, now)}, ${timeLeft(resets, now)}` : '');
