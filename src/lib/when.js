import { Cron } from 'croner';

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOUR = 3600_000;

// Only calendar expressions. In particular, keep aliases, random offsets and seconds out.
export function cronRuns(expression, from = Date.now(), count = 1, timezone) {
	if (typeof expression !== 'string' || expression.length > 256) return [];
	const fields = expression.trim().split(/\s+/);
	if (fields.length !== 5) return [];
	if (!fields.every((field) => /^(?:[\d*,/-]|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|SUN|MON|TUE|WED|THU|FRI|SAT)+$/i.test(field))) return [];
	try {
		const cron = new Cron(fields.join(' '), { mode: '5-part', timezone });
		return cron.nextRuns(count, new Date(from)).map((date) => date.getTime());
	} catch {
		return [];
	}
}

export function cronTime(ms, timeZone, now = Date.now()) {
	const year = new Date(ms).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric';
	return new Date(ms).toLocaleString(undefined, { timeZone, year, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

export function isWhen(when) {
	if (when?.kind === 'cron') return cronRuns(when.expression).length > 0;
	if (when?.kind === 'daily') return /^([01]\d|2[0-3]):[0-5]\d$/.test(when.at) && Array.isArray(when.days) && when.days.length > 0 && when.days.every((day) => Number.isInteger(day) && day >= 0 && day < 7);
	if (when?.kind === 'hours') return Number.isInteger(when.every) && when.every >= 1 && when.every <= 168;
	if (when?.kind === 'once') return Number.isFinite(when.at);
	if (when?.kind === 'after') return typeof when.task === 'string';
	return when?.kind === 'limit';
}

export const isOnce = ({ kind }) => kind === 'once' || kind === 'limit';

export function nextOf(when, from = Date.now()) {
	if (when.kind === 'cron') return cronRuns(when.expression, from)[0] ?? null;
	if (when.kind === 'once') return when.at;
	if (when.kind === 'hours') return from + when.every * HOUR;
	if (when.kind !== 'daily') return null;
	const [hour, minute] = when.at.split(':').map(Number);
	for (let ahead = 0; ahead <= 7; ahead++) {
		const date = new Date(from);
		date.setDate(date.getDate() + ahead);
		date.setHours(hour, minute, 0, 0);
		if (date.getTime() > from && when.days.includes(date.getDay())) return date.getTime();
	}
	return null;
}

const clock = (date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const atTime = (ms) => {
	const [date, now] = [new Date(ms), new Date()];
	const time = clock(date);
	return date.toDateString() === now.toDateString() ? time : `${date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}, ${time}`;
};

export function inWords(when, { by = 'its', other } = {}) {
	if (when.kind === 'cron') return `Cron · ${when.expression.trim()}`;
	if (when.kind === 'once') return `Once, ${atTime(when.at)}`;
	if (when.kind === 'hours') return when.every === 1 ? 'Every hour' : `Every ${when.every} hours`;
	if (when.kind === 'limit') return `When ${by}’s limit starts over`;
	if (when.kind === 'after') return other ? `After “${other}”` : 'After one that’s gone';
	const days = [...when.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
	const name = days.length === 7 ? 'Every day' : days.join() === '1,2,3,4,5' ? 'Weekdays' : days.join() === '6,0' ? 'Weekends' : days.map((day) => DAYS[day]).join(', ');
	return `${name} at ${clock(new Date(`2026-01-01T${when.at}`))}`;
}

export const taskName = ({ text }) => (text.length > 40 ? `${text.slice(0, 40).trim()}…` : text);
