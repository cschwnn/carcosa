import { Cron } from 'croner';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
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

export function dayTime(ms, timeZone, now = Date.now()) {
	const partsOf = (at) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'long', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(at).map(({ type, value }) => [type, type === 'weekday' ? value : Number(value)]));
	const [then, today] = [partsOf(ms), partsOf(now)];
	const dayOf = ({ year, month, day }) => Date.UTC(year, month - 1, day) / (24 * HOUR);
	const ahead = dayOf(then) - dayOf(today);
	const near = { '-1': 'yesterday', 0: 'today', 1: 'tomorrow' }[ahead];
	const date = `on ${MONTHS[then.month - 1]} ${then.day}${then.year === today.year ? '' : `, ${then.year}`}`;
	return `${near ?? (ahead > 1 && ahead < 7 ? `on ${then.weekday}` : date)} at ${then.hour}:${two(then.minute)}`;
}

export function timeLeft(ms, now = Date.now()) {
	const minutes = Math.ceil((ms - now) / 60_000);
	if (minutes < 1) return 'any moment now';
	const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
	const parts = days ? [`${days} ${days === 1 ? 'day' : 'days'}`, hours && `${hours} h`] : [hours && `${hours} h`, rest && `${rest} min`];
	return `in ${parts.filter(Boolean).join(' ')}`;
}

export function clockOf(timeZone) {
	if (!timeZone || timeZone === Intl.DateTimeFormat().resolvedOptions().timeZone) return '';
	return `, ${timeZone.split('/').at(-1).replaceAll('_', ' ')} time`;
}

/* ---------- a cron expression in words ---------- */

const two = (number) => String(number).padStart(2, '0');
const both = (words) => (words.length < 2 ? words.join() : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const some = (words) => (words.length > 7 ? `${words.slice(0, 5).join(', ')}…` : both(words));
const nth = (day) => `${day}${(day % 100 > 10 && day % 100 < 14 ? '' : ['', 'st', 'nd', 'rd'][day % 10]) || 'th'}`;
const inRow = (numbers) => numbers.every((number, i) => !i || number === numbers[i - 1] + 1);

// Every number a field stands for.
function spread(field, from, to, names = []) {
	const read = (text) => (/^\d+$/.test(text) ? Number(text) : names.findIndex((name) => name.slice(0, 3).toUpperCase() === text.toUpperCase()) + from);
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
	const [minute] = minutes;
	const time = (hour, minute) => `${hour}:${two(minute)}`;
	if (minutes.length * hours.length <= 4) return { at: both(hours.flatMap((hour) => minutes.map((minute) => time(hour, minute)))) };
	const past = minutes.length === 1 && minute ? `, at ${minute} ${minute === 1 ? 'minute' : 'minutes'} past` : '';
	const [step, gap] = [pace(minutes, 60), pace(hours, 24)];
	const often = minutes.length === 1 ? 'every hour' : step === 1 ? 'every minute' : step ? `every ${step} minutes` : `at ${some(minutes)} minutes past every hour`;
	if (gap === 1) return { every: often + past };
	if (minutes.length === 1 && gap) return { every: `every ${gap} hours${past}` };
	if (hours.length === 1 || inRow(hours)) return { every: `${often} from ${time(hours[0], minute)} to ${time(hours.at(-1), minutes.at(-1))}` };
	if (minutes.length === 1) return { at: some(hours.map((hour) => time(hour, minute))) };
	return { every: `${often}, in the hours that begin at ${some(hours.map((hour) => time(hour, 0)))}` };
}

/** What a valid expression means, such as “Every weekday at 9:00”. */
export function cronWords(expression, once = false) {
	const [minute, hour, day, month, weekday] = expression.trim().split(/\s+/);
	const time = clockWords(spread(minute, 0, 59), spread(hour, 0, 23));
	const days = spread(day, 1, 31);
	const months = spread(month, 1, 12, MONTHS);
	const week = [...new Set(spread(weekday, 0, 6, DAYS).map((one) => one % 7))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

	const named = week.join() === '1,2,3,4,5' ? 'weekday' : both(week.map((one) => DAYS[one]));
	const name = `every ${named}`;
	const dates = `on the ${some(days.map(nth))}`;
	// Any day will do if either field says so. If both leave some out, a day only has to fit one of them.
	const daily = (day === '*' && weekday === '*') || (day !== '*' && days.length === 31) || (weekday !== '*' && week.length === 7);
	const date = !daily && weekday === '*' && days.length === 1 && months.length === 1;
	const year = months.length === 12;
	if (once) {
		if (!time.at || !(date || (year && (daily || day === '*')))) return 'Only once, the next time it’s due';
		return `Only once, ${date ? `on ${MONTHS[months[0] - 1]} ${days[0]} ` : daily ? '' : `on the next ${named.replace(' and ', ' or ')} `}at ${time.at.replace(' and ', ' or ')}`;
	}
	const within = both(months.map((one) => MONTHS[one - 1]));
	const monthly = `${dates} of ${year ? 'every month' : within}`;
	const which = daily ? '' : date ? `every ${MONTHS[months[0] - 1]} ${days[0]}` : day === '*' ? name : weekday === '*' ? monthly : `${monthly}, and ${name}`;
	const season = year || (which && day !== '*' && weekday === '*') ? '' : `, in ${within}`;
	const words = (time.at ? `${which || 'every day'} at ${time.at}` : [time.every, which].filter(Boolean).join(', ')) + season;
	return words[0].toUpperCase() + words.slice(1);
}

export function fieldWords(expression) {
	const fields = expression.trim().split(/\s+/);
	const kinds = [
		[0, 59, [], some],
		[0, 23, [], some],
		[1, 31, [], (all) => some(all.map(nth))],
		[1, 12, MONTHS, (all) => some(all.map((one) => MONTHS[one - 1].slice(0, 3)))],
		[0, 6, DAYS, (all) => some([...new Set(all.map((one) => one % 7))].map((one) => DAYS[one].slice(0, 3)))]
	];
	return kinds.map(([from, to, names, say], i) => {
		const field = fields[i];
		if (!field) return null;
		if (field === '*') return 'any';
		const alone = ['*', '*', '*', '*', '*'].with(i, field).join(' ');
		if (!cronRuns(alone).length) return null;
		const all = spread(field, from, to, names);
		return all.length > 2 && inRow(all) ? `${say([all[0]])} to ${say([all.at(-1)])}` : say(all);
	});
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

export function inWords(when, { by = 'its', other, timeZone } = {}) {
	if (when.kind === 'cron') return cronWords(when.expression, when.once);
	if (when.kind === 'once') return `Once, ${dayTime(when.at, timeZone)}`;
	if (when.kind === 'hours') return when.every === 1 ? 'Every hour' : `Every ${when.every} hours`;
	if (when.kind === 'limit') return `When ${by}’s limit starts over`;
	if (when.kind === 'after') return other ? `After “${other}”` : 'After one that’s gone';
	return cronWords(asCron(when).expression);
}

export const taskName = ({ text }) => (text.length > 40 ? `${text.slice(0, 40).trim()}…` : text);
