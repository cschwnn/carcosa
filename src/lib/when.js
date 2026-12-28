import { Cron } from 'croner';

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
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
	return new Date(ms).toLocaleString(undefined, { timeZone, year, weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

/* ---------- a cron expression in words ---------- */

const two = (number) => String(number).padStart(2, '0');
const both = (words) => (words.length < 2 ? words.join() : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const some = (words) => (words.length > 7 ? `${words.slice(0, 5).join(', ')}…` : both(words));
const nth = (day) => `${day}${(day % 100 > 10 && day % 100 < 14 ? '' : ['', 'st', 'nd', 'rd'][day % 10]) || 'th'}`;
const inRow = (numbers) => numbers.every((number, i) => !i || number === numbers[i - 1] + 1);

// Every number a field stands for.
function spread(field, from, to, names = []) {
	const read = (text) => (/^\d+$/.test(text) ? Number(text) : names.findIndex((name) => name.toUpperCase() === text.toUpperCase()) + from);
	const found = new Set();
	for (const part of field.split(',')) {
		const [range, step = 1] = part.split('/');
		const [first, last = first] = range === '*' ? [from, to] : range.split('-').map(read);
		const end = last < first ? last + names.length : last;
		for (let at = first; at <= end; at += Number(step)) found.add(at);
	}
	return [...found].sort((a, b) => a - b);
}

// How far apart they are, if that's the same all the way around the clock.
function pace(numbers, size) {
	const step = size / numbers.length;
	return numbers.length > 1 && Number.isInteger(step) && numbers.every((number, i) => number === i * step) ? step : null;
}

// { at } is one or a few times of the day, { every } goes on through it.
function clockWords(minutes, hours) {
	if (minutes.length * hours.length <= 4) return { at: both(hours.flatMap((hour) => minutes.map((minute) => `${two(hour)}:${two(minute)}`))) };
	const [minute] = minutes;
	const past = minutes.length === 1 && minute ? ` at :${two(minute)}` : '';
	const [step, gap] = [pace(minutes, 60), pace(hours, 24)];
	const often = minutes.length === 1 ? 'every hour' : step === 1 ? 'every minute' : step ? `every ${step} minutes` : `at minutes ${some(minutes)}`;
	if (gap === 1) return { every: often + past };
	if (minutes.length === 1 && gap) return { every: `every ${gap} hours${past}` };
	if (hours.length === 1 || inRow(hours)) return { every: `${often} from ${two(hours[0])}:${two(minute)} to ${two(hours.at(-1))}:${two(minutes.at(-1))}` };
	return { every: `${minutes.length === 1 ? `at :${two(minute)}` : often}, in the hours ${some(hours)}` };
}

/** What a valid expression means, such as “Weekdays at 09:00”. */
export function cronWords(expression) {
	const [minute, hour, day, month, weekday] = expression.trim().split(/\s+/);
	const time = clockWords(spread(minute, 0, 59), spread(hour, 0, 23));
	const days = spread(day, 1, 31);
	const months = spread(month, 1, 12, MONTHS);
	const week = [...new Set(spread(weekday, 0, 6, DAYS).map((one) => one % 7))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

	const name = week.join() === '1,2,3,4,5' ? 'weekdays' : week.join() === '6,0' ? 'weekends' : both(week.map((one) => DAYS[one]));
	const dates = `the ${some(days.map(nth))}`;
	// Any day will do if either field says so. If both leave some out, a day only has to fit one of them.
	const daily = (day === '*' && weekday === '*') || (day !== '*' && days.length === 31) || (weekday !== '*' && week.length === 7);
	const date = !daily && weekday === '*' && days.length === 1 && months.length === 1;
	const which = daily ? '' : date ? `${MONTHS[months[0] - 1]} ${days[0]}` : day === '*' ? name : weekday === '*' ? `on ${dates}` : `on ${dates} and on ${name}`;
	const season = date || months.length === 12 ? '' : `, in ${both(months.map((one) => MONTHS[one - 1]))}`;
	const words = (time.at ? `${which || 'every day'} at ${time.at}` : [time.every, which].filter(Boolean).join(', ')) + season;
	return words[0].toUpperCase() + words.slice(1);
}

/** The same schedule as an expression, for one from before there was only cron. Null if none says quite the same. */
export function asCron(when, timeZone) {
	if (when.kind === 'cron') return when;
	if (when.kind === 'daily') {
		const [hour, minute] = when.at.split(':').map(Number);
		const days = [...new Set(when.days)].sort();
		const week = days.length === 7 ? '*' : days.length > 2 && inRow(days) ? `${days[0]}-${days.at(-1)}` : days.join();
		return { kind: 'cron', expression: `${minute} ${hour} * * ${week}` };
	}
	if (when.kind === 'once') {
		const parts = new Intl.DateTimeFormat('en-GB', { timeZone, month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(when.at);
		const [minute, hour, day, month] = ['minute', 'hour', 'day', 'month'].map((type) => Number(parts.find((part) => part.type === type).value));
		return { kind: 'cron', expression: `${minute} ${hour} ${day} ${month} *`, once: true };
	}
	return null;
}

export function isWhen(when) {
	if (when?.kind === 'cron') return cronRuns(when.expression).length > 0;
	if (when?.kind === 'daily') return /^([01]\d|2[0-3]):[0-5]\d$/.test(when.at) && Array.isArray(when.days) && when.days.length > 0 && when.days.every((day) => Number.isInteger(day) && day >= 0 && day < 7);
	if (when?.kind === 'hours') return Number.isInteger(when.every) && when.every >= 1 && when.every <= 168;
	if (when?.kind === 'once') return Number.isFinite(when.at);
	if (when?.kind === 'after') return typeof when.task === 'string';
	return when?.kind === 'limit';
}

export const isOnce = ({ kind, once }) => kind === 'once' || kind === 'limit' || (kind === 'cron' && once === true);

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
	if (when.kind === 'cron') return cronWords(when.expression) + (when.once ? ', only once' : '');
	if (when.kind === 'once') return `Once, ${atTime(when.at)}`;
	if (when.kind === 'hours') return when.every === 1 ? 'Every hour' : `Every ${when.every} hours`;
	if (when.kind === 'limit') return `When ${by}’s limit starts over`;
	if (when.kind === 'after') return other ? `After “${other}”` : 'After one that’s gone';
	const days = [...when.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
	const name = days.length === 7 ? 'Every day' : days.join() === '1,2,3,4,5' ? 'Weekdays' : days.join() === '6,0' ? 'Weekends' : days.map((day) => DAYS[day]).join(', ');
	return `${name} at ${clock(new Date(`2026-01-01T${when.at}`))}`;
}

export const taskName = ({ text }) => (text.length > 40 ? `${text.slice(0, 40).trim()}…` : text);
