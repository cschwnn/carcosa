<script>
	import { onMount, tick, untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { afterNavigate, goto, preloadCode } from '$app/navigation';
	import { page } from '$app/state';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import Agents from './settings/Agents.svelte';
	import Performance from './settings/Performance.svelte';
	import Arena from './settings/Arena.svelte';
	import ArenaChats from './ArenaChats.svelte';
	import { arena as arenas, holding, look as prepareArena, remove as removeArena, say as sayToAll, start as startArena, watch as watchArenas } from './settings/arena.svelte.js';
	import Autopilot, { schedule, whenFree } from './settings/Autopilot.svelte';
	import Changes from './Changes.svelte';
	import Commands from './Commands.svelte';
	import Tools from './settings/Tools.svelte';
	import Update from './settings/Update.svelte';
	import { update, watch } from './settings/update.svelte.js';
	import DebugPanel from './DebugPanel.svelte';
	import FileChip from './FileChip.svelte';
	import Flower from './Flower.svelte';
	import FolderPicker, { lastFolder, startIn } from './FolderPicker.svelte';
	import History from './History.svelte';
	import Icon from './Icon.svelte';
	import Loading from './Loading.svelte';
	import Markdown from './Markdown.svelte';
	import Memory from './settings/Memory.svelte';
	import Mentions, { mention, mentioning } from './Mentions.svelte';
	import Message from './Message.svelte';
	import ModelPicker from './ModelPicker.svelte';
	import Notice from './Notice.svelte';
	import ModePicker from './ModePicker.svelte';
	import Opinion from './Opinion.svelte';
	import Permission from './Permission.svelte';
	import Plan from './Plan.svelte';
	import Remote from './settings/Remote.svelte';
	import ReplyInfo from './ReplyInfo.svelte';
	import CornerMenu from './CornerMenu.svelte';
	import Schedule from './Schedule.svelte';
	import Status from './Status.svelte';
	import TaskModels from './TaskModels.svelte';
	import Viewer from './Viewer.svelte';
	import Waiting from './Waiting.svelte';
	import { add, allow, ask, halt, rejoin, switchMode } from './ask.js';
	import { background, isAway, look as lookAtBackground, watch as watchBackground } from './background.svelte.js';
	import { copyText, hasMouse, reduced, soon } from './browser.js';
	import { asCommand, called, commanding, commandsOf as commandsThere } from './commands.js';
	import { addressOf, discard, renew, upload } from './files.js';
	import { OVER } from './guest.svelte.js';
	import * as history from './history.js';
	import { limitText, startsOver } from './settings/usage.js';
	import { FRIEND_BYTES, MAX_BYTES, MAX_FILES } from './settings/limits.js';
	import { nextItem } from './numbered.js';
	import { changes, modeIn, modesOf } from './settings/abilities.js';
	import { initialMode, mayChange, refuses } from './settings/modes.js';
	import { AT, AT_BACK, EASE, EASE_BACK, PETAL, TOTAL, TOTAL_BACK } from './motion.js';
	import { addNote, removeNote } from './memory.svelte.js';
	import { notify, start as startNotifying } from './notify.js';
	import { look as lookAtProjects, projectAt, projects } from './projects.svelte.js';
	import { around as roomBy, arrive, follow, leave, takeOver } from './panel.js';
	import { askPast, isIn, makeCopy, NOTHING } from './past.js';
	import { CATEGORIES, MORE, WIDTH } from './settings/categories.js';
	import { KEYS, read, write } from './settings/browser.js';
	import { addStage, finish, fresh, goingOn, hear, inWords, isReview, moveTo, newTurn, onPlan, ranOut, shorten, shownOf, soFar, titleOf, turnTo, wasOther } from './turn.js';
	import { asCron, atTime, timeLeft } from './when.js';
	import { minute } from './clock.svelte.js';

	let { name = '', folder, first = null, none = null, home, timeZone, placeholder = 'Ask anything…', guest = null } = $props();
	const saved = guest?.saved ?? history;
	const commandsOf = guest ? async () => [] : commandsThere;

	// `tips` is how far each of the programs' own copies of the chat goes: thread → its last point, see `mark` in turn.js.
	// `mode` is what the model may do, see settings/modes.js.
	// `choice` is the { provider, model, effort, fast } it goes on with, from its first message on.
	const MODE = KEYS.chats.mode; // the one for new chats. Full access is only ever for the chat it was picked in
	const blank = (folder = null, mode = 'ask') => ({ id: crypto.randomUUID(), tips: {}, folder, mode: initialMode(mode), choice: null, private: false, turns: [], queue: [] });
	const nextMode = () => initialMode(read(MODE));
	const nextFolder = () => lastFolder() ?? first;
	const nextChat = () => blank(nextFolder(), nextMode());

	let chat = $state(blank(untrack(() => first)));
	let phase = $state('idle'); // idle is the welcome screen, chat is the conversation, and arena is several of them in columns
	let draft = $state('');
	let ghost = $state(''); // the message just sent, still drawn over the field while it fades
	let moving = $state(false); // the welcome layer stays mounted while it animates out
	let leaving = $state(false); // on the way back to a new chat, from the click until the welcome screen
	let entering = $state(false); // Back or Forward went from the welcome screen to a chat, which comes in as a whole
	let held = $state(false); // the first reply waits until its message has arrived
	let elapsed = $state(0); // how far into the flower's pulse the transition ended
	let lift = $state(0); // distance from the docked composer up to its welcome position
	let ready = $state(false);
	let whenReady;
	const prepared = new Promise((done) => (whenReady = done));
	let newcomer = $state(false); // their first visit, so it's "Welcome" without the "back"
	let menu = $state(''); // the one that's open in a corner: history, or one of the settings, see settings/categories.js
	let opened = $state(0);
	let project = $state(null);
	let remembering = $state(null);
	let task = $state(null); // extra options for the message being composed
	let taskModels = $state.raw();
	let timing = $state.raw();
	const arena = $derived(task?.kind === 'arena');
	const preparing = $derived(duel?.entries.some(({ state }) => state === 'preparing') ?? false);
	const modeOf = (id) => modeIn({ works: true, modes: [id] }, id).name;
	let panel = $state();
	const settings = $derived([MORE, ...CATEGORIES].filter(({ id }) => id === menu).map((category) => ({ ...category, key: opened })));
	let unread = $state.raw([]); // the chats with a reply that hasn't been seen
	let typing = $state(null); // what's being typed after an @ in the message, or after a / that begins it: { kind, letters }
	let attached = $state([]); // files waiting to go with the next message
	let notice = $state(''); // why a file couldn't be attached, or a command can't be used
	let settled = $state(''); // for a moment, after /copy
	let past = $state.raw(NOTHING);
	let opinion = $state.raw(null);
	let waved = $state(0);
	let adding = false; // words are on their way to the reply in progress
	let dropping = $state(false); // files are being dragged over the window
	let pages = $state.raw([]);
	let viewing = $state.raw(null);
	let comparing = $state(''); // the arena that's open
	let coming = $state('');
	const duel = $derived(phase === 'arena' ? arenas.all?.find(({ id }) => id === comparing) : null);
	const rivals = $derived(duel?.entries.filter(({ id }) => !duel.over && (!duel.kept || id === duel.kept)) ?? []);
	const fighting = $derived(rivals.filter(({ run, state }) => run && ['running', 'waiting'].includes(state)));
	const sharing = $derived(phase === 'arena' && !task);
	const around = $derived(phase === 'chat' && !leaving && chat.made?.arena ? holding(chat.id) : null);

	let hero, heroMark, slot, dock, composer, field, picker, content;
	let modelPicker = $state.raw();
	let modePicker = $state.raw();
	let folderPicker = $state.raw();
	let suggestions = $state(); // the list that goes with what's typed
	let thread = $state();
	let split = $state();
	let frame = $state();
	const live = new SvelteMap(); // chat id → { chat, turn, stop }: the replies in progress, also of chats that aren't open
	const lately = new Map();
	const passing = new SvelteSet();
	const removed = new Set(); // chats deleted while they were open
	const picked = new Map(); // key → { raw, preview }, for files chosen since the page opened
	let ghostEl = $state();
	let hintEl = $state();
	let composerHeight = $state(92);

	let anims = [];
	let clock;
	let start; // element → how it looked when New chat was pressed, if it was already moving
	let top = 0; // how far down the conversation was scrolled when it left
	let rest = 1; // how much of everything after the first message shows
	let full = 1; // how much of it did when New chat was pressed: less if the chat was still coming in
	let near; // the parts of it that are on screen while it fades
	let raf = 0;
	let closing = false; // the page is going away
	let here; // the address, or what it will be in a moment
	let run = 0; // bumped by every new action, so stale async work stops itself
	let pinned = true; // following the bottom of the conversation
	let revealing = false; // opening a reply's steps, which scrolls by its own rules

	// On the way back the greeting and the folder are already the next chat's, and that one starts out saved.
	const wouldLose = $derived(chat.private && chat.turns.length ? 'This private chat would be lost. Leave it first.' : attached.length ? 'Send or remove the attached files first.' : '');
	const incognito = $derived(chat.private && !leaving);
	const workplace = $derived((leaving ? nextFolder() : chat.folder) ?? folder);
	const loose = $derived(workplace === none);
	const greeted = $derived(incognito ? 'Incognito' : name);
	const words = $derived([
		...(incognito || newcomer ? ['Welcome'] : ['Welcome', 'back']).map((text, i, { length }) => ({
			text: greeted && i === length - 1 ? `${text},` : text,
			soft: Boolean(greeted)
		})),
		...greeted.split(' ').filter(Boolean).map((text) => ({ text }))
	]);
	const whole = $derived(leaving || entering || debug); // the entire conversation is on the clock, not just the first message
	const running = $derived(chat.turns.at(-1)?.status === 'running');
	const filled = $derived(Boolean(draft.trim() || attached.length));
	const locked = $derived(!sharing && (guest?.over || !modelPicker?.choice().model));
	const pinnedModel = $derived(incognito && !!chat.choice && !tape.preview);
	const missingModel = 'This private chat’s model is unavailable. Reconnect it or start a new chat.';
	const hint = $derived.by(() => {
		if (sharing && !rivals.length) return 'Open one on its own to go on';
		if (sharing) return rivals.length === 1 ? `Message ${rivals[0].name}…` : rivals.length === 2 ? 'Message both…' : 'Message all of them…';
		if (!locked || !modelPicker) return placeholder;
		if (pinnedModel) return missingModel;
		if (guest) return guest.over ? 'This link has ended' : modelPicker.isLoading() ? 'Looking for the models…' : guest.lost ? 'The computer isn’t answering' : 'No model is running there right now';
		const on = modelPicker.programs().filter((program) => program.on);
		if (modelPicker.isLoading()) return 'Looking for your agents and models…';
		return on.length ? 'Nothing to talk to yet. See what’s wrong' : 'Choose an agent or a local model to start';
	});
	const stopping = $derived(!task && (running || (sharing && fighting.length > 0)) && (!filled || locked)); // what the round button does: with something typed, it sends that
	const unsure = $derived(!modelPicker || (modelPicker.isLoading() && !modelPicker.programs().length));
	const asking = $derived(chat.turns.at(-1)?.asks?.length > 0);
	// What the other chats are up to, for the list and the button that opens it.
	const states = $derived({
		...Object.fromEntries(unread.map((id) => [id, 'unread'])),
		...Object.fromEntries(background.chats.map(({ id, state }) => [id, state])),
		...Object.fromEntries([...live.values()].filter((one) => !one.chat.private).map((one) => [one.chat.id, one.turn.asks.length ? 'waiting' : 'running']))
	});
	const NEWS = { waiting: 'A chat needs your go-ahead', unread: 'There’s a new reply', running: 'A chat is still replying' };
	const elsewhere = $derived(Object.entries(states).filter(([id]) => (id !== chat.id || leaving) && !duel?.entries.some((entry) => entry.chat === id)).map(([, state]) => state));
	const news = $derived(['waiting', 'unread', 'running'].find((state) => elsewhere.includes(state)));
	const calls = $derived(Object.values(states).filter((state) => state !== 'running').length);
	// A chat stays in its original folder once it has an answer.
	const begun = $derived(!leaving && !tape.preview && chat.turns.some(({ status, reply }) => status === 'running' || reply));
	const unsaved = new SvelteMap();
	const drafts = new Map(Object.entries(read(KEYS.chats.drafts) ?? {}).map(([id, text]) => [id, { text, files: [] }]));
	const hiding = new SvelteSet();
	let dropped = $state.raw(null);

	const reading = (theirs) => current(theirs);

	async function keep(mine) {
		const done = await saved.save(mine, reading);
		if (done) unsaved.delete(mine.id);
		else if (!closing) unsaved.set(mine.id, mine);
		return done;
	}

	const draftKey = () => (phase === 'arena' ? comparing : chat.private && !leaving ? null : phase === 'chat' && !leaving ? chat.id : 'new');

	function setDraft(key, text, files = []) {
		if (!key) return;
		if (text.trim() || files.length) drafts.set(key, { text, files });
		else drafts.delete(key);
		write(KEYS.chats.drafts, Object.fromEntries([...drafts].filter(([, { text }]) => text.trim()).map(([id, { text }]) => [id, text])));
	}

	function holdDraft() {
		if (!ready || task?.id) return; // editing a schedule leaves the chat draft alone
		const text = task && draft.trim() ? `/${task.kind} ${draft}` : draft;
		setDraft(draftKey(), text, $state.snapshot(attached));
	}

	function bringDraft() {
		const { text = '', files = [] } = drafts.get(draftKey()) ?? {};
		draft = text;
		attached = files;
	}

	const wait = (ms) => new Promise((done) => setTimeout(done, ms));
	// Layout pixels, even when a parent scales the whole chat.
	const middle = (el) => {
		const k = frame.offsetWidth / frame.getBoundingClientRect().width;
		const r = el.getBoundingClientRect();
		return { x: (r.left + r.width / 2) * k, y: (r.top + r.height / 2) * k, w: r.width * k };
	};
	// The field is taller than one line, so its middle isn't where the text sits.
	const firstLine = () => middle(field).y - field.offsetHeight / 2 + 10;

	/* ---------- the transition ---------- */

	function measure() {
		lift = middle(dock).y - middle(slot).y;
	}

	const ending = () => (leaving ? TOTAL_BACK : TOTAL);

	// Lays every animation on one shared clock. They all end with it (endDelay), so
	// the set can be paused and moved as one thing. Going back has its own timings.
	function build() {
		teardown();
		if (entering) top = thread.scrollHeight - thread.clientHeight;
		if (whole) thread.scrollTop = 0;
		measure();

		const [at, ease, total] = leaving ? [AT_BACK, EASE_BACK, TOTAL_BACK] : [AT, EASE, TOTAL];
		const add = (el, frames, timing, easing = 'linear') => {
			const a = el.animate(frames, {
				delay: timing.at,
				duration: timing.for,
				endDelay: total - timing.at - timing.for,
				easing,
				fill: 'both'
			});
			a.pause();
			anims.push(a);
			return a;
		};
		const seen = (el, property) => start?.get(el)?.[property];
		// One property of one element, from how it is on the welcome screen to how it is in the chat, or back.
		const shift = (el, property, welcome, chat, timing, easing) => {
			const ends = leaving ? [seen(el, property) ?? chat, welcome] : [seen(el, property) ?? welcome, chat];
			add(el, ends.map((value) => ({ [property]: value })), timing, easing);
		};

		const turn = thread.querySelector('[data-turn]');
		const find = (name) => turn.querySelector(`[data-${name}]`);
		const [markX, markY] = [find('mark-x'), find('mark-y')];
		const sent = [find('files'), find('bubble')].filter(Boolean); // a message can be just files

		clock = add(frame, [], { at: 0, for: total });

		// Flower: fold in, hold, bloom.
		const span = at.bloom.at + at.bloom.for;
		for (const petal of markY.querySelectorAll('.petal')) {
			const petals = [
				{ transform: seen(petal, 'transform') ?? PETAL.open, easing: ease.fold },
				{ transform: PETAL.folded, offset: at.fold.for / span },
				{ transform: PETAL.folded, offset: at.bloom.at / span, easing: ease.bloom },
				{ transform: PETAL.open }
			];
			add(petal, petals, { at: 0, for: span });
		}

		// Flower: travel. Two nested elements, one per axis.
		const from = middle(heroMark);
		const to = middle(markY);
		shift(markX, 'transform', `translateX(${from.x - to.x}px)`, 'none', at.markX, ease.markX);
		shift(markY, 'translate', `0 ${from.y - to.y}px`, '0 0', at.markY, ease.markY);
		shift(markY, 'scale', from.w / to.w, 1, at.markScale, ease.markScale);

		// Heading, word by word.
		hero.querySelectorAll('[data-word]').forEach((word, i) => {
			const { for: length, each, rise } = at.word;
			const begin = at.word.at + i * each;
			const fade = leaving ? { at: begin, for: length * 0.6 } : { at: begin + length * 0.68, for: length * 0.32 };
			shift(word, 'transform', 'none', `translateY(-${rise}px)`, { at: begin, for: length }, ease.word);
			shift(word, 'opacity', 1, 0, fade);
		});

		// Composer and message leave the same spot on the same curve, in opposite directions.
		const textLine = (ghostEl ? middle(ghostEl).y : firstLine()) - lift;
		shift(composer, 'transform', `translateY(${-lift}px)`, 'none', at.travel, ease.travel);
		const drop = textLine - middle(sent.at(-1)).y;
		for (const el of sent) {
			shift(el, 'transform', `translateY(${drop}px)`, 'none', at.travel, ease.travel);
			shift(el, 'opacity', 0, 1, at.bubble);
		}

		shift(find('chevron'), 'opacity', 0, 1, at.chevron);
		shift(find('status'), 'maskPosition', '100% 0', '0% 0', at.status);

		// The field ends up empty, with its placeholder, whichever way this goes.
		const box = (el, property, first, last, timing, easing) =>
			add(el, [{ [property]: first }, { [property]: last }], timing, easing);
		if (ghostEl) box(ghostEl, 'opacity', leaving ? (seen(ghostEl, 'opacity') ?? 0) : 1, 0, at.draft, 'ease-in-out');
		// Not there if they're already typing again. Without a message being sent, it just stays.
		if (hintEl && !entering) box(hintEl, 'maskPosition', leaving ? (seen(hintEl, 'maskPosition') ?? '0% 0') : '100% 0', '0% 0', at.placeholder);

		for (const petal of markY.querySelectorAll('.pulse')) {
			if (leaving) {
				shift(petal, 'transform', 'none', 'none', { at: 0, for: 200 }, 'ease-out');
				continue;
			}
			if (entering && !(running && chat.turns.length === 1)) break; // it isn't waiting for anything
			// The pulse runs to the end of the clock; CSS picks it up from there.
			const pulse = petal.animate([{ transform: 'none' }, { transform: PETAL.pulse }], {
				delay: AT.pulse.at,
				duration: AT.pulse.for,
				iterations: (TOTAL - AT.pulse.at) / AT.pulse.for,
				direction: 'alternate',
				easing: 'ease-in-out',
				fill: 'both'
			});
			pulse.pause();
			anims.push(pulse);
		}
	}

	// Remembers this frame, so the way back, or in again, can set off from it. In a chat at rest
	// only the pulse of a waiting flower is away from its usual place.
	function capture() {
		const moved = [...thread.querySelector('[data-turn]').querySelectorAll('.pulse')];
		if (clock) moved.push(...anims.map((a) => a.effect.target));
		start = new Map(
			moved.map((el) => {
				const { transform, translate, scale, opacity, maskPosition } = getComputedStyle(el);
				return [el, { transform, translate, scale, opacity, maskPosition }];
			})
		);
	}

	function jump(time) {
		for (const a of anims) a.currentTime = time;
		place(time);
	}

	function teardown() {
		cancelAnimationFrame(raf);
		for (const a of anims) a.cancel();
		anims = [];
		clock = near = undefined;
		if (content) for (const el of content.querySelectorAll('[data-turn], [data-reply], .steps')) el.style.opacity = '';
	}

	// Everything after the first message, and the scroll position, at one moment on the clock.
	// It's set frame by frame, so a reply can keep growing meanwhile.
	function place(time) {
		if (!whole) return;
		const fade = leaving ? AT_BACK.rest.for : AT.rest.for;
		const shown = leaving ? fade - time : time - AT.rest.at; // how many ms of the fade are left
		rest = Math.max(0, Math.min(1, shown / fade)) * (leaving ? full : 1);
		// Scrolled down, the first message is out of view, so it has to come in again.
		const shade = rest * rest * (3 - 2 * rest);
		const first = !top ? 1 : shade || Math.min(1, -shown / 150);
		thread.scrollTop = rest ? top : 0;
		content.firstElementChild.style.opacity = first;
		// A long chat fades only where it can be seen, so its length doesn't slow this down.
		if (rest === 1) near = undefined;
		else if (rest) near ??= new Set(others().filter(onScreen));
		for (const el of others()) el.style.opacity = rest === 1 || near?.has(el) ? shade : 0;
	}

	// Everything after the first message: what came back for it, and the later turns.
	function others() {
		const [turn, ...later] = content.children;
		return turn ? [...turn.querySelectorAll('[data-reply], .steps'), ...later] : later;
	}

	function onScreen(el) {
		const box = el.getBoundingClientRect();
		const view = thread.getBoundingClientRect();
		return box.bottom > view.top && box.top < view.bottom;
	}

	function play(rate = 1) {
		for (const a of anims) {
			a.playbackRate = rate;
			a.play();
		}
		const follow = () => {
			const time = clock?.currentTime ?? ending();
			place(time);
			if (time >= ending()) return leaving ? toIdle() : settle();
			raf = requestAnimationFrame(follow);
		};
		raf = requestAnimationFrame(follow);
	}

	async function open(text, files) {
		const id = ++run;
		setDraft('new', '');
		ghost = text;
		clearField();
		menu = '';
		chat.turns = [newTurn(text, files)];
		phase = 'chat';
		moving = held = true;
		start = undefined;
		pinned = true;
		answer(chat.turns[0]); // the model starts right away, while the screen is still moving
		await tick();
		thread.scrollTop = 0;
		if (id !== run) return;
		leaving = false;
		if (reduced()) {
			settle();
			frame.firstElementChild.animate([{ opacity: 0 }, { opacity: 1 }], 160);
			return;
		}
		build();
		play();
	}

	async function settle() {
		const follows = entering && pinned;
		moving = held = entering = false;
		ghost = '';
		elapsed = TOTAL - AT.pulse.at;
		await tick();
		teardown();
		if (follows) thread.scrollTop = thread.scrollHeight;
		// A long message leaves a tall field behind; ease it back to one line.
		const tall = field.offsetHeight;
		resizeField();
		if (field.offsetHeight !== tall && !reduced())
			field.animate([{ height: `${tall}px` }, {}], { duration: 220, easing: 'ease-out' });
	}

	async function toIdle() {
		++run;
		phase = 'idle';
		chat = nextChat();
		ghost = '';
		moving = leaving = held = false;
		if (!filled) bringDraft();
		locate();
		await tick();
		teardown();
		resizeField();
		measure();
		focusField();
	}

	/* ---------- the conversation ---------- */

	const byOf = (choice) => ({ ...choice, by: modelPicker.programs().find(({ id }) => id === choice?.provider)?.name });
	const choiceOf = (mine, turn) => (isReview(turn) ? byOf(turn.aim.choice) : isOpen(mine) ? modelPicker.choice() : byOf(mine.choice));

	async function answer(turn, mine = chat) {
		const { provider, by, model, effort, fast } = choiceOf(mine, turn);
		if (mine.private && mine.choice && (provider !== mine.choice.provider || model !== mine.choice.model)) {
			turn.error = missingModel;
			return finish(turn, 'failed');
		}
		if (model && !isReview(turn)) mine.choice = { provider, model, effort, fast };
		const at = mine.turns.findIndex(({ id }) => id === turn.id);
		const { seen, from } = goingOn(mine, at, provider);
		const switched = wasOther(mine, at);
		const { run } = turn;
		removed.delete(mine.id); // going on with a deleted chat brings it back
		if (dropped?.entry.id === mine.id) undrop();
		hiding.delete(mine.id);
		locate();
		turn.about = { by };
		turn.by = provider;
		const mode = (turn.mode = turn.now = isReview(turn) ? 'read' : mine.mode); // the one it was sent in, even if it's changed right after
		await track(mine, turn, async (signal, on) => {
			const typed = asCommand(turn.text);
			const command = typed && called(await commandsOf(provider, mine.folder), typed.name);
			turn.command = command?.name ?? null;
			const kept = keep(mine); // first, so the server can write down the end if the page is closed by then
			const waiting = turn.files.filter((file) => !file.id);
			if (waiting.length) {
				addStage(turn, { id: 'files', icon: 'clip', text: `Attaching ${waiting.length > 1 ? `${waiting.length} files` : waiting[0].name}` });
				await hand(waiting, mine, signal);
				if (signal.aborted && mine.private) discard([turn]);
				signal.throwIfAborted();
				await kept;
				await keep(mine);
			}
			await kept;
			signal.throwIfAborted();
			const { text, files } = turn;
			const message = { text, files: files.map((file) => file.id), earlier: soFar(mine.turns.slice(0, at), seen), from, command: command && { name: command.name, words: typed.words } };
			const aim = turn.aim && { kind: turn.aim.kind, of: turn.aim.of };
			await ask({ ...message, aim, run, chat: mine.private ? null : mine.id, mode, switched, provider, model, effort, fast, folder: mine.folder, signal }, on);
		});
	}

	async function hand(files, mine, signal) {
		if (files.some((file) => !picked.has(file.key))) throw new Error('Those files are gone since the page was reloaded. Attach them again.');
		const copies = await upload(files.map((file) => picked.get(file.key).raw), mine.private, signal);
		files.forEach((file, i) => Object.assign(file, copies[i]));
	}

	// A reply that was in progress when the page was closed or reloaded. It goes on without the page.
	async function resume(mine) {
		const turn = mine.turns.at(-1);
		if (turn?.status === 'running' && !live.has(mine.id)) await track(mine, turn, catchUp(mine, turn));
	}

	const catchUp = (mine, turn) => async (signal, on) => {
		const { run, text, command, mode, files, began, about, by } = turn;
		let begun = false;
		const again = (event) => {
			if (!begun && !signal.aborted) Object.assign(turn, fresh(text, files), { run, command, mode, began, by, about: { by: about?.by } }); // it's told from the beginning
			begun = true;
			on(event);
		};
		await rejoin(run, again, signal).catch(async (problem) => {
			if (!problem.gone) throw problem;
			const theirs = await saved.get(mine.id);
			if (theirs) saved.merge(mine, { ...current(theirs), rev: theirs.rev });
			const now = theirs?.turns.find((other) => other.id === turn.id);
			if (now && (now.status !== 'running' || now.reply.length > turn.reply.length)) Object.assign(turn, now);
			if (turn.status === 'running') finish(turn, 'stopped');
		});
	};

	// Follows a reply until it's finished, whichever chat is open by then.
	async function track(mine, turn, work) {
		const controller = new AbortController();
		const { run } = turn;
		const stop = () => {
			controller.abort();
			halt(run);
			finish(turn, 'stopped'); // right away, so that another message can follow
		};
		live.set(mine.id, { chat: mine, turn, stop });
		let told = turn.mode; // the mode the server goes by
		const on = (event) => {
			if (controller.signal.aborted) return;
			if (told !== mine.mode && !isReview(turn)) switchNow(turn, (told = mine.mode)); // changed before the server had this reply
			hear(mine, turn, event, { provider: turn.by, by: turn.about?.by });
			if (event.type === 'ask' && mine.mode !== 'full') call(mine, `${turn.about.by} needs your go-ahead`, event.id);
		};
		let problem;
		for (let tries = 0; ; tries++) {
			problem = await work(controller.signal, on).then(
				() => null,
				(cause) => cause
			);
			if (closing) return; // the server writes down the end
			if (controller.signal.aborted || !(problem?.lost || (problem && tries && !problem.gone))) break;
			await wait(Math.min(1000 * (tries + 1), 5000)); // the reply may well be going on, so pick it up again
			work = catchUp(mine, turn);
		}
		if (problem && !controller.signal.aborted) {
			turn.error = problem.message;
			finish(turn, 'failed');
		}
		if (controller.signal.aborted) finish(turn, 'stopped');
		if (live.get(mine.id)?.turn === turn) live.delete(mine.id);
		lately.set(mine.id, Date.now());
		background.chats = background.chats.filter(({ id }) => id !== mine.id);
		if (turn.about) turn.about = named(turn.about); // kept by name, since the list of models changes
		const last = mine.turns.at(-1);
		if (last?.id !== turn.id && last?.status === 'running') resume(mine);
		else if (!goOn(mine) && !removed.has(mine.id)) keep(mine);
		modelPicker?.checkLimits(turn.status === 'failed' ? 'failed' : 'reply');
		if (isOpen(mine)) lookBack();
		if (!controller.signal.aborted) call(mine, turn.status === 'failed' ? 'A reply didn’t finish' : `${turn.about?.by ?? 'The model'} has replied`, run, true);
	}

	// The program's own names for the model and the effort, as the panel calls them.
	function named(about) {
		const { model, effort } = about;
		return { ...about, model: model && (modelPicker?.nameOf(model) ?? model), effort: effort && (modelPicker?.effortName(effort) ?? effort) };
	}

	async function sync() {
		const mine = chat;
		const busy = () => !isOpen(mine) || moving || debug || mine.private || live.has(mine.id) || removed.has(mine.id) || saved.isSaving(mine.id);
		if (busy()) return;
		const theirs = await saved.newer(mine);
		if (!theirs || busy()) return;
		saved.merge(mine, { ...current(theirs), rev: theirs.rev });
		resume(mine);
	}

	let tended = 0;
	function tend() {
		if (document.hidden || (isAway() && !running && Date.now() - tended < 30_000)) return;
		tended = Date.now();
		for (const mine of unsaved.values()) keep(mine);
		sync();
		lookForPages();
	}

	const isOpen = (mine) => mine.id === chat.id && phase === 'chat' && !leaving;

	// Lets them know about a chat that they aren't looking at.
	function call(mine, what, tag, finished) {
		if (finished && !mine.private && !(isOpen(mine) && document.hasFocus())) setUnread([...unread.filter((id) => id !== mine.id), mine.id]);
		notify(what, { body: mine.private ? 'Private chat' : titleOf(mine).slice(0, 80), tag, chat: mine.private ? null : mine.id });
	}

	function setUnread(ids) {
		unread = ids;
		saved.setUnread(ids);
	}
	const seen = (...ids) => unread.some((id) => ids.includes(id)) && setUnread(unread.filter((id) => !ids.includes(id)));

	function stop() {
		if (phase !== 'arena') return live.get(chat.id)?.stop();
		for (const { run } of fighting) halt(run);
	}

	function decide(turn, { id }, yes) {
		allow(turn.run, id, yes);
		focusField();
	}

	function retry(turn) {
		Object.assign(turn, fresh(turn.text, turn.files));
		answer(turn);
	}

	// Asks the last question again, maybe in other words. The answer that was there stays as another version.
	async function again(turn, text = turn.text) {
		turnTo(turn, turn.versions?.length ?? 1);
		turn.text = text;
		pinned = true;
		answer(turn);
		await tick();
		if (!revealing) thread.scrollTop = thread.scrollHeight;
		focusField();
	}

	function flip(turn, version) {
		turnTo(turn, version);
		keep(chat);
	}

	// Other words for the last message replace it. For an earlier one, the chat up to there goes on
	// as a new one, and this one stays as it is.
	async function edit(turn, i, text, files = 'now') {
		const mine = chat;
		const since = runsOf(chat.turns.slice(i));
		const id = crypto.randomUUID();
		let copy;
		try {
			if (files === 'before') await askPast(chat.folder, 'undo', since);
			if (files === 'copy') copy = await makeCopy({ text, folder: chat.folder, mode: chat.mode, name: program.by, provider: program.provider, chat: id, runs: since });
		} catch ({ message }) {
			return message;
		}
		if (mine.id !== chat.id || running) return 'The chat has gone on meanwhile.';
		if (i === chat.turns.length - 1 && !copy) {
			lookBack();
			return again(turn, text);
		}
		const { folder, mode, choice, turns } = $state.snapshot(chat);
		tidy();
		++run;
		teardown();
		const next = newTurn(text, turns[i].files, turns[i].aim);
		const before = turns.slice(0, i).map((one) => ({ ...one, id: crypto.randomUUID() }));
		chat = { ...blank(folder, mode), id, choice, title: i || copy ? inWords(next) : undefined, turns: [...before, next] };
		if (copy) {
			moveTo(chat, copy);
			lookAtBackground();
			say('This chat works in a copy of the project. The Arena brings it into the project, or deletes it');
		}
		moving = held = false;
		pinned = true;
		answer(chat.turns.at(-1));
		await tick();
		thread.scrollTop = thread.scrollHeight;
		if (!reduced()) thread.animate([{ opacity: 0 }, { opacity: 1 }], 200);
		focusField();
	}

	const GO = 'Go ahead with this plan.';
	const FIX = 'Fix what’s right in that, then run the tests.';
	const runsOf = (turns) => turns.flatMap((turn) => [turn, ...(turn.versions ?? [])]).flatMap((one) => one?.run ?? []);

	async function lookBack() {
		if (guest) return;
		const mine = chat;
		if (phase !== 'chat' || leaving || mine.private || tape.preview || !begun) return void (past = NOTHING);
		const said = await askPast(mine.folder, 'about', runsOf(mine.turns)).catch(() => null);
		if (mine.id !== chat.id || !said) return;
		past = said;
		if (Object.entries(said.points).some(([run, { pending }]) => pending && !(running && run === chat.turns.at(-1).run))) setTimeout(() => mine.id === chat.id && lookBack(), 800);
	}

	const changedLast = $derived(chat.turns.findLast(({ run }) => isIn(past, run)));

	async function undoLast() {
		const { run, about } = changedLast;
		try {
			await askPast(chat.folder, 'undo', [run]);
			say(`Took out what ${about?.by ?? 'the reply'} changed: ${past.points[run].files === 1 ? '1 file' : `${past.points[run].files} files`}. You can put it back under the reply`);
		} catch (cause) {
			notice = cause.message;
		}
		lookBack();
	}

	async function afresh(turn) {
		try {
			await askPast(chat.folder, 'undo', runsOf([turn]));
		} catch (cause) {
			return (notice = cause.message);
		}
		lookBack();
		again(turn);
	}

	const canAsk = $derived(!guest && !running && !locked && !chat.private && !moving && !debug);
	const reviewers = $derived(modelPicker?.programs().filter(({ on, models }) => on && models.length) ?? []);

	async function askOpinion(turn, { choice, words, fixes }) {
		opinion = null;
		const of = chat.turns.at(-1) === turn ? 'the reply above' : `the reply to “${shorten(inWords(turn).replace(/\s+/g, ' '), 80)}”`;
		const run = crypto.randomUUID();
		if (fixes) chat.queue.unshift({ id: crypto.randomUUID(), run: crypto.randomUUID(), text: FIX, files: [], due: true, aim: { kind: 'fix', of: run } });
		await followUp([`Second opinion from ${byOf(choice).by}: check ${of}.`, words].filter(Boolean).join('\n\n'), [], { run, aim: { kind: 'review', of: turn.run, choice } });
		focusField();
	}

	const letFix = (turn) => followUp(FIX, [], { aim: { kind: 'fix', of: turn.run } });

	const plans = $derived(!running && !locked && !moving && !debug && works && chat.mode === 'plan' && !chat.queue.length);
	const isPlan = (turn) => plans && turn.id === chat.turns.at(-1).id && turn.mode === 'plan' && turn.status === 'done' && Boolean(turn.reply) && !isReview(turn);

	// Plans as the person is changing them. They're kept like a message that hasn't been sent yet.
	const planOf = (turn) => `${chat.id} plan ${turn.run}`;
	const edits = new SvelteMap([...drafts].filter(([key]) => key.includes(' plan ')).map(([key, { text }]) => [key, text]));

	const isEdited = (turn) => isPlan(turn) && edits.has(planOf(turn)); // then a field shows instead of the reply

	function editPlan(turn, text = null) {
		if (text === null) edits.delete(planOf(turn));
		else edits.set(planOf(turn), text);
		if (!chat.private) setDraft(planOf(turn), text ?? '');
	}

	// What goes with a message after a plan: the person's version of it, if they've changed it.
	function withPlan(text, turn) {
		const words = onPlan(text, turn.reply, edits.get(planOf(turn)));
		editPlan(turn);
		return words;
	}

	function goAhead(turn) {
		allowTo('ask');
		followUp(withPlan(GO, turn), [], {}); // what's typed in the message box stays there
	}

	const other = $derived(modelPicker?.instead());

	async function handOver(turn) {
		goOnWith(other.choice);
		await tick();
		if (!turn.reply && !turn.stages.some(({ kind }) => kind === 'tool')) return retry(turn);
		followUp(`Go on where ${turn.about?.by ?? 'the last one'} left off.`, [], { aim: { kind: 'handover', of: turn.run } });
	}

	const waysOn = (turn) => {
		if (chat.private) return [];
		return [
			other && (spent || ranOut(turn)) && { name: `Go on with ${other.name}`, off: debug || locked, run: () => handOver(turn) },
			spent && !guest && { name: `Go on at ${atTime(spent.resets)}, ${timeLeft(spent.resets, minute())}`, off: debug, run: goOnLater }
		];
	};

	async function forgetNote(turn, note) {
		const mine = chat;
		const at = turn.learnt.findIndex(({ id }) => id === note.id);
		turn.learnt = turn.learnt.filter(({ id }) => id !== note.id);
		try {
			await removeNote(mine.folder ?? folder, note.id);
		} catch (cause) {
			turn.learnt = turn.learnt.toSpliced(at, 0, note);
			if (isOpen(mine)) notice = cause.message;
		}
		keep(mine);
	}

	async function remember(words) {
		if (!words.trim()) return toggleMenu('memory');
		say('Remembered. Every agent gets to know it in this project');
		try {
			await addNote(workplace, words.trim());
		} catch (cause) {
			settled = '';
			notice = cause.message;
			if (!draft) put(`/remember ${words}`, words.length + 10);
		}
	}

	let saying;
	function say(text) {
		settled = text;
		clearTimeout(saying);
		saying = setTimeout(() => (settled = ''), Math.max(1500, text.length * 55));
	}

	// Later messages reuse the same moves in a shorter form.
	async function followUp(text, files, queued = null) {
		const start = firstLine();
		if (!queued) {
			++run;
			setDraft(chat.id, '');
			clearField();
		}
		elapsed = 0;
		pinned = true;
		chat.turns.push({ ...newTurn(text, files), ...queued });
		answer(chat.turns.at(-1));
		await tick();
		resizeField();
		thread.scrollTop = thread.scrollHeight;
		if (reduced()) return;

		const turn = [...thread.querySelectorAll('[data-turn]')].at(-1);
		const find = (name) => turn.querySelector(`[data-${name}]`);
		const go = (el, frames, delay, duration, easing = 'linear') =>
			el.animate(frames, { delay, duration, easing, fill: 'backwards' });
		const sent = [find('files'), find('bubble')].filter(Boolean);
		const rise = start - middle(sent.at(-1)).y;
		for (const el of sent) {
			go(el, [{ transform: `translateY(${rise}px)` }, { transform: 'none' }], 0, 720, EASE.travel);
			go(el, [{ opacity: 0 }, { opacity: 1 }], 200, 100);
		}
		go(find('mark-y'), [{ scale: 0 }, { scale: 1 }], 480, 260, EASE.bloom);
		go(find('chevron'), [{ opacity: 0 }, { opacity: 1 }], 560, 120);
		go(find('status'), [{ maskPosition: '100% 0' }, { maskPosition: '0% 0' }], 600, 400);
	}

	// Adds a message to the reply in progress. What the model can't take now waits for the end of the reply.
	async function steer(text, command) {
		if (adding) return;
		const mine = chat;
		const { run } = mine.turns.at(-1);
		const files = $state.snapshot(attached);
		const direct = !command && !mine.queue.some(({ due }) => due);
		if (direct && !files.length) {
			adding = true;
			const taken = await add(run, text);
			adding = false;
			if (isOpen(mine)) {
				if (!draft.trimStart().startsWith(text)) return;
				if (!taken && !running) return send(draft); // it had just finished
			}
			if (taken) return isOpen(mine) && cutDraft(text);
		}
		const item = line(mine, text, files);
		if (isOpen(mine)) {
			attached = [];
			cutDraft(text);
		}
		await passOn(mine, item, direct && run);
	}

	function line(mine, text, files) {
		const id = crypto.randomUUID();
		mine.queue.push({ id, run: crypto.randomUUID(), text, files, due: true });
		if (files.length) passing.add(id);
		return mine.queue.at(-1);
	}

	async function passOn(mine, item, run) {
		if (item.files.length) await pass(mine, item, run);
		if (!goOn(mine) && !removed.has(mine.id)) keep(mine);
	}

	async function remark(text, raws) {
		if (guest) {
			const notes = await Promise.all(raws.filter((file) => file.type === 'text/markdown').map((file) => file.text()));
			return followUp([text, ...notes].join('\n\n'), [], {});
		}
		const files = raws.map(takeIn);
		if (moving) await settle();
		const mine = chat;
		if (!running) return followUp(text, files, {});
		const direct = !mine.queue.some(({ due }) => due) && mine.turns.at(-1).run;
		if (direct && !files.length && (await add(direct, text))) return;
		await passOn(mine, line(mine, text, files), direct);
	}

	async function pass(mine, item, run) {
		const { id, text, files } = item;
		try {
			const fresh = files.filter((file) => !file.id);
			if (fresh.length) await hand(fresh, mine);
			if (mine.private && !isOpen(mine)) return discard([item]);
			if (run && live.get(mine.id)?.turn.run === run && (await add(run, text, files.map((file) => file.id)))) unqueue(mine, id);
		} catch (problem) {
			item.due = false;
			if (isOpen(mine)) notice = problem.message;
		} finally {
			passing.delete(id);
		}
	}

	async function cutDraft(text) {
		draft = draft.trimStart().slice(text.length).trimStart();
		holdDraft();
		typing = null;
		notice = '';
		await tick();
		resizeField();
	}

	function unqueue(mine, id) {
		mine.queue = mine.queue.filter((item) => item.id !== id);
	}

	const holdBack = (mine) => mine.queue.forEach((item) => (item.due = false));

	function goOn(mine) {
		if (live.has(mine.id)) return false;
		if (mine.turns.at(-1)?.status === 'running') return false;
		if (mine.turns.at(-1)?.status !== 'done' || removed.has(mine.id) || (mine.private && (!isOpen(mine) || locked))) {
			holdBack(mine);
			return false;
		}
		const next = mine.queue.find(({ due }) => due);
		if (!next || passing.has(next.id)) return false;
		sendQueued(mine, next);
		return true;
	}

	function sendQueued(mine, item) {
		const { id, run = crypto.randomUUID(), text, files, aim = null } = $state.snapshot(item);
		unqueue(mine, id);
		if (isOpen(mine) && pinned && !moving && !debug) return followUp(text, files, { id, run, aim });
		mine.turns.push({ ...newTurn(text, files, aim), id, run });
		answer(mine.turns.at(-1), mine);
	}

	async function sendNow(item) {
		if (locked) return;
		if (running) stop();
		if (moving) await settle();
		pinned = true;
		sendQueued(chat, item);
		focusField();
	}

	async function takeBack({ id, text, files }) {
		attached = [...$state.snapshot(files), ...attached];
		unqueue(chat, id);
		keep(chat);
		const words = [text, draft].filter(Boolean).join('\n\n');
		await put(words, words.length);
		focusField();
	}

	async function dismiss(item) {
		const gone = $state.snapshot(item);
		unqueue(chat, item.id);
		focusField();
		await keep(chat);
		discard([gone]);
	}

	// While a reply is coming in, a message is added to it. With `now` it ends that reply and gets its own.
	async function send(text, now = false) {
		if (!ready) {
			await prepared;
			await tick();
			if (draft !== text) return;
		}
		if (task) return sendTask(text.trim());
		if (locked) return;
		text = text.trim();
		const typed = asCommand(text);
		const own = typed && called(commands, typed.name);
		if (own) return perform(own, typed.words);
		if (phase === 'arena') return sendToAll(text);
		if (!(text || attached.length)) return;
		if (chat.private && !leaving && able && !able.private) return (notice = `${program.by} keeps a copy of every chat, so it can’t answer in a private one. Pick another model.`);
		const their = typed && called(await commandsOf(program.provider, chat.folder), typed.name);
		if (their && refusal(their)) return (notice = refusal(their).full);
		if (phase === 'chat' && !leaving && !running) await soon(sync(), 1000);
		if (draft.trim() !== text) return; // sent twice
		if (running && !leaving) {
			if (!now) return steer(text, their);
			stop();
		}
		const files = $state.snapshot(attached);
		if (leaving) await toIdle(); // sent before the welcome screen is back: it starts the new chat
		if (phase === 'idle') return open(text, files);
		if (moving) await settle();
		followUp(their ? text : withPlan(text, chat.turns.at(-1)), files);
	}

	async function sendToAll(text) {
		if (!text || arenas.busy || !duel) return;
		const id = comparing;
		notice = '';
		const sending = sayToAll(id, text);
		await put('', 0);
		if (!(await sending)) {
			const back = (now) => [text, now].filter((one) => one?.trim()).join('\n\n');
			if (phase === 'arena' && comparing === id && !task) await put(back(draft), text.length);
			else setDraft(id, back(drafts.get(id)?.text));
		}
		focusField();
	}

	// The address follows the chat that's open, so a reload stays in it, and Back returns to the one before.
	// A private chat has none, nor one that's been deleted. Those are at the start page's.
	function locate(replace = false) {
		if (guest) return;
		const id = phase === 'chat' && !leaving && !chat.private && !removed.has(chat.id) ? chat.id : undefined;
		const path = phase === 'arena' ? `/arena/${comparing}` : id ? `/chat/${id}` : '/';
		if (path === here) return;
		here = path;
		goto(path, { replace, reset: false });
	}

	afterNavigate(async ({ type, to }) => {
		here = to.url.pathname;
		if (type !== 'popstate') return;
		// Back or Forward: this time the chat follows the address.
		if (debug) await closeDebug();
		const { id } = to.params ?? {};
		if (id) openRow(to.route.id.includes('/arena/') ? { id, arena: true } : { id }, true);
		else newChat();
	});

	// Back to the welcome screen, on its own timings.
	async function newChat() {
		menu = coming = '';
		if (task && phase === 'idle') cancelTask();
		viewing = opinion = null;
		if (phase === 'arena') {
			holdDraft();
			teardown();
			clearField();
			await toIdle();
			if (!reduced()) hero.animate([{ opacity: 0 }, { opacity: 1 }], 200);
			return;
		}
		if (phase === 'idle') {
			++run; // a chat that was about to open doesn't any more
			return focusField();
		}
		if (leaving) return;
		holdDraft();
		if (guest) {
			removed.add(chat.id);
			saved.remove(chat.id);
		}
		tidy();
		const id = ++run;
		if (reduced()) {
			clearField();
			return toIdle();
		}
		const time = clock?.currentTime; // set if the first message is still on its way
		capture();
		top = thread.scrollTop;
		clearField();
		full = entering ? rest : 1;
		entering = false;
		moving = leaving = true;
		locate();
		await tick();
		if (id !== run) return;
		if (time === undefined) resizeField();
		build();
		jump(0);
		// A shorter way back takes less time.
		play(1 / (time === undefined ? 1 : Math.max(0.5, Math.min(1, time / (AT.travel.at + AT.travel.for)))));
	}

	const SLOW = 80;
	const NOT_FOUND = 'Couldn’t find that chat. It may have been deleted.';
	const NO_ARENA = 'Couldn’t find that arena. It may have been deleted.';

	// With `travels`, a chat that's opened from the welcome screen comes in the way it left.
	async function openSaved({ id }, travels = false) {
		menu = '';
		viewing = opinion = null;
		if (isOpen({ id })) return stayHere();
		const mine = ++run;
		const began = Date.now();
		const there = live.get(id)?.chat;
		coming = there ? '' : 'the chat';
		const entry = there ?? (await saved.get(id));
		if (mine !== run) return;
		coming = '';
		if (!entry) {
			locate(true);
			return (notice = NOT_FOUND);
		}
		travels &&= Date.now() - began < SLOW;
		holdDraft();
		tidy();
		// Right after Back most of the chat still shows, so then there's no way to go.
		travels &&= !reduced() && (phase === 'idle' || (leaving && !rest));
		start = undefined;
		if (travels && leaving) capture();
		teardown();
		leaving = held = false;
		moving = entering = travels;
		if (travels) elapsed = TOTAL - AT.pulse.at;
		show(entry);
		ghost = '';
		clearField();
		bringDraft();
		await tick();
		if (mine !== run) return;
		resizeField();
		if (travels) {
			build();
			jump(0);
			play(TOTAL / TOTAL_BACK); // there's nothing to wait for, so it takes as long as the way back
			return focusField();
		}
		thread.scrollTop = thread.scrollHeight;
		if (!reduced()) thread.animate([{ opacity: 0 }, { opacity: 1 }], 200);
		focusField();
	}

	function stayHere() {
		if (coming) run++;
		coming = '';
		focusField();
	}

	const openRow = (entry, travels) => (entry.arena ? openArena(entry.id) : openSaved(entry, travels));

	async function openArena(id) {
		menu = '';
		viewing = opinion = null;
		if (phase === 'arena' && comparing === id) return stayHere();
		const mine = ++run;
		const known = arenas.all?.some((one) => one.id === id);
		coming = known ? '' : 'the arena';
		if (!known) await prepareArena();
		if (mine !== run) return;
		coming = '';
		if (!arenas.all?.some((one) => one.id === id)) {
			locate(true);
			return (notice = NO_ARENA);
		}
		holdDraft();
		tidy();
		teardown();
		start = undefined;
		leaving = held = moving = entering = false;
		enter(id);
		clearField();
		bringDraft();
		await tick();
		if (mine !== run) return;
		resizeField();
		if (!reduced()) split.animate([{ opacity: 0 }, { opacity: 1 }], 200);
		focusField();
	}

	function enter(id) {
		chat = nextChat();
		ghost = '';
		comparing = id;
		phase = 'arena';
		locate();
	}

	const withAttachments = () => [...chat.turns, ...chat.queue, { files: attached }];

	$effect(() => {
		if (!incognito) return;
		const timer = setInterval(() => renew(withAttachments()), 30 * 60_000);
		return () => clearInterval(timer);
	});

	// Nobody can come back to a private chat, or to one that was deleted while it was open.
	// So its reply ends, and the copies of its files go too.
	function tidy() {
		if (tape.preview || !(chat.private || removed.has(chat.id))) return;
		stop();
		discard(withAttachments());
	}

	function show(entry) {
		const known = live.get(entry.id)?.chat ?? unsaved.get(entry.id);
		chat = known ?? current(entry);
		if (!known) saved.adopt(chat, entry.rev);
		if (chat.choice?.fast) chat.choice.fast = false; // it costs more, so it doesn't come back unasked
		phase = 'chat';
		pinned = true;
		locate();
		seen(entry.id);
		const last = chat.turns.at(-1);
		if (!known && last?.status !== 'running' && !(Date.now() - last?.about?.at < 8000)) holdBack(chat);
		resume(chat);
	}

	// What was added to a reply could be written down twice.
	const once = (added = []) => [...new Map(added.map((more) => [more.id, more])).values()];

	// Chats from earlier versions of this page.
	function current({ threads, thread, rev: _rev, ...entry }) {
		const turns = entry.turns.map((turn) => ({ files: [], ...turn, added: once(turn.added), asks: turn.asks ?? [], status: turn.status === 'running' && !turn.run ? 'stopped' : turn.status }));
		const tips = { ...entry.tips };
		// They said which turns a thread had seen. Before there was a choice of programs, all were Codex's.
		for (const [provider, { id, seen }] of Object.entries(threads ?? (thread ? { codex: { id: thread, seen: turns.length } } : {}))) {
			if (!turns[seen - 1]) continue;
			turns[seen - 1].mark = { provider, thread: id, at: null };
			tips[id] = null;
		}
		// They didn't keep the model either, but the last answer says which one it was.
		const { by, mark, about } = turns.findLast((turn) => turn.about?.model) ?? {};
		const choice = about ? { provider: by ?? mark?.provider ?? about.by?.toLowerCase(), model: about.model, effort: about.effort, fast: false } : null;
		return { mode: entry.act ? 'ask' : 'read', choice, folder: null, private: false, queue: [], ...entry, tips, turns };
	}

	// The conversation is at rest, not on its way in or out.
	const resting = () => !moving || (debug && rest > 0);
	const atBottom = () => thread.scrollHeight - thread.scrollTop - thread.clientHeight < 60;

	function onscroll() {
		if (!thread) return; // a last one can come after a new chat has begun
		if (whole && !rest) return (thread.scrollTop = 0); // the first message is on its way
		pinned = atBottom();
		if (debug) top = thread.scrollTop;
	}

	// Opening a reply's steps right above the message box would unfold them behind it. This scrolls along just enough
	// to see them, but never pushes the line that was clicked away. Closing them, it goes back as far as the chat gets
	// shorter. Both go with the animation of the steps, so the line that was clicked moves only once, and in one direction.
	// `swapped` means they're another answer's now. Then a chat that follows its end goes on doing that.
	function reveal(turn, motion, grows, swapped) {
		if (!resting()) return;
		const stay = swapped && pinned && grows <= 0;
		const box = thread.querySelector(`[data-turn="${turn.id}"] [data-steps]`).getBoundingClientRect();
		const from = thread.scrollTop;
		const hidden = Math.min(box.bottom + grows + 16 - composer.getBoundingClientRect().top, box.top - thread.getBoundingClientRect().top - 60);
		const { paddingTop, paddingBottom } = getComputedStyle(thread);
		const over = content.offsetHeight + parseFloat(paddingTop) + parseFloat(paddingBottom) - thread.clientHeight; // less than 0: it all fits
		const back = Math.max(0, over + grows) - from;
		const by = grows > 0 ? Math.max(0, hidden) : stay ? back : Math.min(0, back);
		// The part of the way on which there's something to scroll: the end of it on opening, the beginning on closing.
		const part = Math.min(1, Math.max(over, over + grows) / (Math.abs(grows) || 1));
		const along = (way) => (grows > 0 ? Math.max(0, 1 - (1 - way) / part) : Math.min(1, way / part));
		revealing = true;
		const follow = () => {
			if (motion.playState === 'idle') return; // clicked again, which has its own
			if (by) thread.scrollTop = from + by * along(motion.effect.getComputedTiming().progress ?? 1);
			if (motion.playState === 'running') return requestAnimationFrame(follow);
			revealing = false;
			if (stay) thread.scrollTop = thread.scrollHeight;
			pinned = atBottom();
		};
		follow();
	}

	/* ---------- attachments ---------- */

	const PICTURE = /^image\/(png|jpeg|gif|webp)$/;
	const mostBytes = guest ? FRIEND_BYTES : MAX_BYTES;
	const attaches = guest ? 'Attach pictures' : 'Attach files';

	function attach(files) {
		notice = '';
		for (const raw of files) {
			if (guest && !PICTURE.test(raw.type)) return (notice = 'Only pictures can be sent here: PNG, JPEG, GIF or WebP.');
			const size = attached.reduce((sum, file) => sum + file.size, raw.size);
			if (attached.length >= MAX_FILES) return (notice = `Up to ${MAX_FILES} files per message.`);
			if (size > mostBytes) return (notice = `${raw.name} is too big. ${guest ? 'Pictures' : 'Files'} can be ${mostBytes / 1024 / 1024} MB together.`);
			attached.push(takeIn(raw));
		}
		focusField();
	}

	function takeIn(raw) {
		const key = crypto.randomUUID();
		const image = PICTURE.test(raw.type);
		picked.set(key, { raw, preview: image && URL.createObjectURL(raw) });
		return { key, name: raw.name, size: raw.size, image };
	}

	function detach(file) {
		notice = '';
		attached = attached.filter((other) => other.key !== file.key);
		if (file.id) discard([{ files: [file] }]);
		const { preview } = picked.get(file.key) ?? {};
		if (preview) URL.revokeObjectURL(preview);
		picked.delete(file.key);
		focusField();
	}

	// The picked file while this page is open, the server's copy after a reload.
	const preview = (file) => file.image && (picked.get(file.key)?.preview || (file.id && addressOf(file.id)));

	function ondrop(event) {
		event.preventDefault();
		dropping = false;
		const items = [...event.dataTransfer.items].filter((item) => item.kind === 'file');
		const files = items.filter((item) => !item.webkitGetAsEntry?.()?.isDirectory).map((item) => item.getAsFile());
		attach(files);
		if (files.length < items.length) notice = 'Folders can’t be attached, only files.';
	}

	function onpaste(event) {
		const { files } = event.clipboardData;
		if (!files.length) return;
		event.preventDefault();
		if (task || sharing) return (notice = 'These prompts only take text. You can point to files with @.');
		attach(files);
	}

	/* ---------- field and past chats ---------- */

	function clearField() {
		task = null;
		draft = '';
		typing = null;
		attached = [];
		notice = '';
	}

	function resizeField() {
		field.style.height = 'auto';
		field.style.height = `${Math.min(field.scrollHeight, 168)}px`;
	}

	// On touch screens this would pop the keyboard up, so leave it to the person.
	function focusField() {
		if (hasMouse()) field.focus({ preventScroll: true });
	}

	// The caret is where a command or something after an @ may be typed.
	function look() {
		typing = null;
		if (document.activeElement !== field) return;
		for (const [kind, find] of [['command', commanding], ['mention', mentioning]]) {
			if ((kind === 'command' && task) || (kind === 'mention' && (guest || taskFolder === none))) continue;
			const letters = find(draft, field.selectionStart);
			if (letters !== null) typing = { kind, letters };
		}
	}

	async function put(text, caret) {
		draft = text;
		holdDraft();
		typing = null;
		await tick();
		field.setSelectionRange(caret, caret);
		resizeField();
	}

	function fill(path) {
		const { text, caret } = mention(draft, field.selectionStart, path);
		put(text, caret);
	}

	/* ---------- commands ---------- */

	const program = $derived(modelPicker?.choice() ?? {});
	const able = $derived(modelPicker?.current());
	const works = $derived(!able || changes(able));
	const taskAction = $derived(arena ? 'Start arena' : 'Save schedule');
	const sends = $derived(task ? taskAction : sharing ? (stopping ? 'Stop' : preparing ? 'They’re still getting ready' : 'Send') : stopping ? 'Stop' : !running ? 'Send' : able?.adds ? 'Add to this reply' : 'Send after this reply');
	const copyOf = $derived(goingOn(chat, chat.turns.length, program.provider));
	const answered = $derived(phase === 'chat' && !leaving && !running && Boolean(chat.turns.at(-1)?.reply));

	// The chat's own. The ones without `when` always work, and `not` says why one doesn't.
	const isPrompt = (id) => id === 'arena' || id === 'autopilot';
	const forAll = ['new', 'projects', 'chats', ...CATEGORIES.map(({ command }) => command.name)];
	const forGuests = ['new', 'model', 'attach', 'copy', 'again', 'look'];
	const commands = $derived(guest ? everything.filter(({ name }) => forGuests.includes(name)) : everything.map((command) => (sharing && !forAll.includes(command.name) ? { ...command, when: false, not: `/${command.name} is for one chat. Open one of these on its own first.` } : command)));
	const everything = $derived([
		{ name: 'new', also: ['clear'], about: 'Start a new chat', when: phase !== 'idle', not: 'This is a new chat already.', run: newChat },
		{ name: 'private', about: chat.private ? 'Save this chat after all' : 'Don’t save this chat', when: phase === 'idle', not: 'Private or not is settled by the first message. Start a new chat with /new.', run: togglePrivate },
		{ name: 'model', about: 'Pick another model', when: !pinnedModel, not: 'A private chat stays with its model.', run: () => modelPicker.show('model') },
		{ name: 'effort', also: ['fast'], about: 'Pick how hard it thinks', when: Boolean(modelPicker?.hasEfforts()), not: 'This model has no effort to pick.', run: () => modelPicker.show('effort') },
		{ name: 'folder', about: 'Pick the folder this chat works in', when: !begun, not: 'The folder is settled by the first message. Start a new chat with /new.', run: () => folderPicker.show() },
		...(able && modesOf(able).length < 2
			? []
			: [
					{ name: 'read-only', about: 'Only let it read files and search the web', when: chat.mode !== 'read', not: 'This chat is read only already.', run: () => allowTo('read') },
					...(able && !modesOf(able).some(({ id }) => id === 'plan')
						? []
						: [{ name: 'plan', about: 'Have it propose a plan first, and change nothing until you agree', when: chat.mode !== 'plan', not: 'This chat plans first already.', run: () => allowTo('plan') }]),
					{ name: 'asks-first', about: 'Let it change files and run commands, asking you each time', when: chat.mode !== 'ask', not: 'This chat asks first already.', run: () => allowTo('ask') },
					{ name: 'full-access', also: ['auto'], about: 'Let it change files and run commands without asking', when: chat.mode !== 'full', not: 'This chat has full access already.', run: () => modePicker.warn() }
				]),
		{ name: 'attach', about: attaches, run: () => picker.click() },
		{ name: 'copy', about: 'Copy the last reply', when: answered, not: 'There’s no finished reply to copy.', run: copyLast },
		{ name: 'again', about: 'Get another answer to your last message', when: answered, not: 'There’s no finished reply yet.', run: () => again(chat.turns.at(-1)) },
		{ name: 'second-opinion', also: ['check'], about: 'Have another model check the last reply', when: answered && canAsk && reviewers.length > 0 && !isReview(chat.turns.at(-1)), not: chat.private ? 'A private chat stays with its model.' : 'There’s no finished reply to check.', run: (words) => (opinion = { turn: chat.turns.at(-1).id, words }) },
		{ name: 'undo', also: ['rewind', 'revert'], about: 'Take what the last reply changed out of the project', when: Boolean(changedLast) && !running, not: running ? 'Stop the reply first.' : 'Nothing that a reply in this chat changed is in the project.', run: undoLast },
		{ name: 'remember', about: 'Write down something every agent should know in this project', run: remember },
		{ name: 'look', also: ['preview', 'point'], about: 'See the page it’s working on, and point at what should change', when: pages.length > 0 && begun, not: 'No web server of this chat’s folder is running. Ask for one first.', run: () => view() },
		{ name: 'projects', also: ['project'], about: 'Chats, instructions and files that belong together', run: showProjects },
		{ name: 'chats', also: ['history', 'search', 'resume'], about: 'Past chats, and a search in them', run: () => toggleMenu('history') },
		...CATEGORIES.map(({ id, command }) => ({ ...command, run: (words) => (isPrompt(id) ? compose(id, words) : toggleMenu(id)) }))
	]);

	// Some are about the program's own copy of the chat. There has to be one, and it has to be complete.
	const complete = $derived(!leaving && Boolean(copyOf.from) && soFar(chat.turns, copyOf.seen).every(({ seen }) => seen));
	const usable = ({ needs }) => needs !== 'copy' || complete;

	function refusal({ name, acts, needs }) {
		if (acts && able && !mayChange(chat.mode)) return { short: `Not in “${modeIn(able, chat.mode).name}”`, full: refuses(name, modeIn(able, chat.mode).id) };
		if (usable({ needs })) return;
		if (chat.private && able?.forgetful) return { short: '', full: `${program.by} keeps no copy of a private chat, so there’s nothing for /${name}.` };
		return { short: '', full: `${program.by} hasn’t seen all of this chat yet. Send it a message first, then use /${name}.` };
	}

	async function perform({ when = true, not, run }, words = '') {
		if (!when) return (notice = not);
		notice = '';
		await put('', 0);
		run(words);
	}

	// Enter and a click use a command, and Tab writes it out, so there can be more words after it.
	function choose(command, key) {
		if (key === 'Tab') return put(`/${command.name} `, command.name.length + 2);
		if (command.run) return perform(command);
		draft = `/${command.name}`;
		typing = null;
		send(draft);
	}

	async function copyLast() {
		if (await copyText(chat.turns.at(-1).reply.trim())) say('Copied the last reply');
		else notice = 'The browser didn’t let the chat copy that.';
	}

	function onkeydown(event) {
		if (typing !== null && !event.isComposing) {
			if (event.key === 'Escape') {
				typing = null;
				event.stopPropagation();
				return;
			}
			if (!event.shiftKey && suggestions?.key(event.key)) return event.preventDefault();
		}
		if (task && !menu && event.key === 'Escape' && !event.isComposing) return cancelTask();
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		if (!hasMouse() && !event.metaKey && !event.ctrlKey) return;
		event.preventDefault();
		send(draft, event.metaKey || event.ctrlKey);
	}

	// A new line in a numbered list begins with the next number. Typed as the person would, so that undo takes it back.
	let numbering = false;
	function onbeforeinput(event) {
		if (numbering || event.isComposing || !/^insert(LineBreak|Paragraph)$/.test(event.inputType)) return;
		const next = nextItem(field.value, field.selectionStart, field.selectionEnd);
		if (!next) return;
		event.preventDefault();
		field.setSelectionRange(next.from, field.selectionEnd);
		numbering = true;
		if (!document.execCommand(next.text ? 'insertText' : 'delete', false, next.text)) {
			field.setRangeText(next.text, field.selectionStart, field.selectionEnd, 'end');
			field.dispatchEvent(new InputEvent('input', { bubbles: true }));
		}
		numbering = false;
	}

	// The greeting says who's here: by name, or incognito. It's centered, so a longer
	// name moves it. It slides over while the new name drops in.
	async function togglePrivate() {
		const greeting = hero.querySelector('h1');
		const before = greeting.getBoundingClientRect().left;
		chat.private = !chat.private;
		focusField();
		await tick();
		if (reduced()) return;
		const timing = { duration: 280, easing: EASE_BACK.word };
		const moved = before - greeting.getBoundingClientRect().left;
		greeting.animate([{ transform: `translateX(${moved}px)` }, { transform: 'none' }], timing);
		for (const word of greeting.querySelectorAll('[data-word]:not(:first-child)'))
			word.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], timing);
	}

	// The task uses the same message field. Its model, access and folder never change the open chat.
	const taskProgram = $derived(task?.here ? modelPicker.programs().find(({ id }) => id === task.provider) : taskModels?.current());
	const taskReady = $derived(task && !task.busy && (task.here || taskModels?.ready()) && (arena || timing?.ready()));
	const taskFolder = $derived(task && !task.here ? task.folder : workplace);

	const placeShown = $derived(!task && around?.folder === none ? none : taskFolder);

	const openChat = $derived(phase === 'chat' && !leaving && !chat.private && !removed.has(chat.id) ? chat.id : null);

	function compose(kind, words = draft, edit = null, timed = null) {
		if (task?.busy) return;
		menu = '';
		if (attached.length) {
			put(words, words.length);
			notice = 'Send or remove the attached files first. These prompts only take text.';
			return;
		}
		notice = '';
		const previous = task?.previous ?? draft;
		if (!edit && task?.id) words = previous;
		const choice = edit?.choice ?? { ...program, fast: false };
		const target = edit?.chat ?? openChat;
		task = {
			kind,
			choice,
			folder: edit?.folder ?? workplace,
			mode: edit?.mode ?? timed?.mode ?? (kind === 'arena' ? 'ask' : 'read'),
			id: edit?.id,
			previous: edit ? previous : null,
			when: (edit && asCron(edit.when, timeZone)) ?? edit?.when ?? timed?.when ?? { kind: 'cron', expression: '0 9 * * 1-5' },
			here: Boolean(edit?.chat) || Boolean(timed?.here && target),
			target,
			provider: edit?.chat ? edit.provider : program.provider
		};
		if (timed) return;
		const text = edit?.text ?? words;
		put(text, text.length);
		focusField();
	}

	function cancelTask() {
		if (task.busy) return;
		const text = task.previous ?? draft;
		task = null;
		notice = '';
		put(text, text.length);
		focusField();
	}

	async function sendTask(text) {
		if (!text || !taskReady) return;
		const mine = task;
		const { kind, id, folder, mode, when, here, target } = mine;
		mine.busy = true;
		notice = '';
		let begunArena = null;
		try {
			if (arena) {
				begunArena = await startArena({ text, folder, mode, contenders: taskModels.contenders() });
			} else {
				const goes = here ? { chat: target } : { folder, mode: modeIn(taskProgram, mode).id, choice: taskModels.picked() };
				await schedule({ id, text, when, ...goes });
			}
			lookAtBackground();
			if (task !== mine) return;
			task = null;
			const back = mine.previous ?? '';
			await put(back, back.length);
			if (begunArena) {
				await openArena(begunArena);
				if (comparing === begunArena) notice = duel?.why ?? '';
			} else await toggleMenu(kind);
		} catch (cause) {
			if (task === mine) notice = cause.message;
		} finally {
			mine.busy = false;
		}
	}

	async function toggleMenu(which, { place = workplace, at = null, from = null } = {}) {
		if (menu === which) return (menu = '');
		if (which === 'history') return ([project, menu] = [at, which]); // the list of chats takes the focus itself
		if (which === 'memory') remembering = place;
		const index = CATEGORIES.findIndex(({ id }) => id === which);
		const { along } = CATEGORIES[index] ?? {};
		const { above, below } = roomBy(composer, frame);
		const was = takeOver();
		const up = !along || (was !== undefined && (was ? above : below) >= ROOMY ? was : above > below);
		beside = { up, room: Math.max(0, up ? above : below) };
		menu = which;
		opened++;
		await tick();
		(panel.querySelector(`[data-entry='${from}']`) ?? panel.querySelector('[role=menuitem]') ?? panel).focus({ preventScroll: true });
		arrive({ box: panel, place: along ? AFTER : index, align: along && 'flex-start', up, loose: true, shut: () => (menu = '') });
	}

	async function showProjects() {
		const its = () => projectAt(duel?.folder ?? workplace)?.id;
		const known = projects.all;
		if (menu === 'history') menu = '';
		await toggleMenu('history', { at: its() });
		if (known) return;
		await lookAtProjects();
		if (menu === 'history') project ??= its();
	}

	function startAt({ folder }) {
		startIn(folder);
		if (phase === 'idle') chat.folder = folder;
		newChat();
	}

	const inProject = ({ id }) => saved.known()?.find((one) => one.id === chat.id)?.project === id;

	function movesTo(target) {
		if (phase !== 'chat' || leaving || chat.private || removed.has(chat.id) || chat.made?.by === 'arena') return null;
		const out = inProject(target);
		const about = changedLast ? 'What its replies changed so far can’t be undone from the chat any more' : `It goes on ${out ? 'without a folder' : 'in another folder'}`;
		if (out) return { name: 'Take the open chat out', about, off: running };
		return target.gone ? null : { name: 'Move the open chat here', about, off: running };
	}

	async function moveInto(target) {
		if (running) return;
		moveTo(chat, inProject(target) ? none : target.folder);
		menu = '';
		keep(chat);
		lookBack();
		say(chat.folder !== none ? `This chat is in “${target.name}” now` : `This chat isn’t in “${target.name}” any more`);
		focusField();
	}

	function move(folder) {
		if (leaving || folder === chat.folder) return; // the next chat starts in it anyway
		moveTo(chat, folder);
	}

	async function lookForPages() {
		const { id } = chat;
		if (document.hidden || phase !== 'chat' || leaving || !begun) return void (pages = []);
		const response = await fetch(guest ? '/api/friend/views' : `/api/views?folder=${encodeURIComponent(workplace)}`).catch(() => null);
		const found = response?.ok ? await response.json().catch(() => null) : null;
		if (id !== chat.id) return;
		if (!found) { if (guest) { pages = []; viewing = null; } return; }
		const next = found.map((one) => ({ ...one, key: `${one.port} ${one.folder}` }));
		if (JSON.stringify(next) !== JSON.stringify(pages)) pages = next;
	}

	function view(place = pages[0]?.key, places = null) {
		const { chat: id } = places?.find(({ key }) => key === place) ?? {};
		const back = phase === 'arena' ? comparing : viewing?.back; // it's there again once the page is closed
		if (id && !isOpen({ id })) openSaved({ id });
		menu = '';
		viewing = { place, places, back };
	}

	const versions = ({ entries }) => entries.filter(({ server, chat }) => server && chat).map(({ id, server, chat, name }) => ({ ...server, key: id, chat, name }));

	function heardFrom({ id, title, made }, what) {
		if (!made || removed.has(id)) return;
		const open = isOpen({ id }) || duel?.entries.some((entry) => entry.chat === id);
		if (what === 'done' && !(open && document.hasFocus())) setUnread([...unread.filter((other) => other !== id), id]);
		notify(what === 'done' ? 'A reply is ready' : 'A chat needs your go-ahead', { body: title, tag: `${id} ${what}`, chat: id });
	}

	async function openHeard(id) {
		if (isOpen({ id })) return;
		await prepareArena();
		const from = holding(id);
		if (from) openArena(from.id);
		else openSaved({ id });
	}

	const follows = () => [...live.keys(), ...[...lately].filter(([, at]) => Date.now() - at < 6000).map(([id]) => id)];
	const busyIn = (made) => ['waiting', 'running'].find((state) => background.chats.some((one) => one.made === made && one.state === state));
	const ROOMY = 260;
	const AFTER = 6; // in the sentence, after the time
	let beside = $state.raw({ up: true, room: 0 });
	$effect(() => {
		void [composerHeight, lift];
		if (!untrack(() => CATEGORIES.find(({ id }) => id === menu)?.along)) return;
		const { above, below } = roomBy(composer, frame);
		const { up } = untrack(() => beside);
		beside = { up, room: Math.max(0, up ? above : below) };
	});
	const BUSY = { waiting: 'It needs your go-ahead', running: 'It’s working' };
	const updating = $derived(
		update.said?.newer
			? { name: 'New version of Carcosa', badge: update.going ? 'running' : 'ready' }
			: { name: update.said?.known && !update.said.problem && !update.going ? 'Carcosa is up to date' : 'Update', badge: update.going && 'running' }
	);
	const entries = $derived(
		CATEGORIES.filter(({ id, along }) => id !== 'update' && !along).map(({ id, name, icon }) => {
			const there = id === 'arena' && background.arenas > 0;
			const badge = there && busyIn(id);
			return { id, name, icon, badge, news: BUSY[badge], popup: !isPrompt(id) || there, active: task?.kind === id };
		})
	);
	const calling = $derived(['waiting', 'running'].map((state) => entries.find(({ badge }) => badge === state)).find(Boolean));
	const inMenu = $derived(menu === MORE.id || entries.some(({ id }) => id === menu));

	function openEntry(id) {
		if (entries.find((entry) => entry.id === id).popup) return toggleMenu(id);
		menu = '';
		if (task?.kind === id) cancelTask();
		else compose(id);
	}

	async function goOnLater() {
		const { id } = chat;
		try {
			if (!(await keep(chat))) throw new Error('This chat couldn’t be saved.');
			await whenFree(id);
			if (menu !== 'autopilot') await toggleMenu('autopilot');
		} catch (cause) {
			notice = cause.message;
		}
		lookAtBackground();
	}
	const spent = $derived(modelPicker?.spent());
	const offering = $derived(!task && spent && other && waved !== spent.resets && phase === 'chat' && !leaving && !running && !chat.private && !notice && chat.turns.at(-1)?.status !== 'failed');
	function emerge(node) {
		const { offsetHeight: height } = node;
		const tucked = -parseFloat(getComputedStyle(node).marginTop);
		return { duration: reduced() ? 0 : 260, easing: cubicOut, css: (t) => `margin-top: ${(height - tucked) * t - height}px` };
	}
	const low = $derived.by(() => {
		if (offering || (phase === 'arena' && !task)) return [];
		if (task && !task.here) return taskModels?.low() ?? [];
		return !task || task.target === chat.id ? (modelPicker?.low() ?? []) : [];
	});

	async function switchNow(turn, mode) {
		const { run } = turn;
		if ((await switchMode(run, mode)) && turn.run === run) turn.now = mode;
	}

	const modeWaits = $derived.by(() => {
		const last = chat.turns.at(-1);
		return Boolean(last?.mode) && !isReview(last) && (last.now ?? last.mode) !== chat.mode;
	});

	function allowTo(mode) {
		if (mode !== 'full') write(MODE, mode);
		if (leaving) return; // this one's over, and the next chat goes by the line above
		chat.mode = mode;
		if (running && !isReview(chat.turns.at(-1))) switchNow(chat.turns.at(-1), mode); // from its next step on
		if (chat.turns.length) keep(chat);
		focusField();
	}

	// Another model or effort for the chat that's open. New chats still start with what was picked for a new one.
	function goOnWith(choice) {
		chat.choice = choice;
		if (!removed.has(chat.id)) keep(chat);
	}

	// How far under the flower's line the first line starts: of the reply (code has some padding),
	// or of the error (in its box). With neither, it's the flower's own line.
	function opening({ reply, error }) {
		if (reply) return /^\s*```/.test(reply) ? 20 : 10;
		if (error) return 22;
		return -20;
	}

	function drop(entry) {
		settleDrop();
		hiding.add(entry.id);
		dropped = { entry, timer: setTimeout(settleDrop, 8000) };
	}

	function settleDrop() {
		if (!dropped) return;
		const { entry, timer } = dropped;
		clearTimeout(timer);
		dropped = null;
		for (const key of [...drafts.keys()]) if (key.startsWith(entry.id)) setDraft(key, '');
		unsaved.delete(entry.id);
		return forget(entry);
	}

	function undrop() {
		clearTimeout(dropped?.timer);
		hiding.delete(dropped?.entry.id);
		dropped = null;
	}

	async function forget({ id, arena }) {
		if (arena) return forgetArena(id, arena.chats);
		const open = isOpen({ id });
		removed.add(id);
		if (open) locate(true);
		else live.get(id)?.stop();
		seen(id);
		await saved.remove(id, open);
	}

	async function forgetArena(id, chats) {
		const back = chats.filter((one) => !removed.has(one));
		for (const one of back) {
			removed.add(one);
			live.get(one)?.stop();
		}
		const gone = removeArena(id);
		if ((phase === 'arena' && comparing === id) || chats.some((one) => isOpen({ id: one }))) await newChat();
		if (await gone) return seen(...chats);
		for (const one of back) removed.delete(one);
		notice = arenas.problem;
	}

	/* ---------- the debugger (F9) ---------- */

	// It moves the open chat itself: its messages, replies, opened steps and scroll position.
	// A reply can keep coming in. The welcome screen has no message yet, so there it shows
	// what's typed, or a sample, as if it had been sent. Nothing is sent or saved.
	const SAMPLE = 'What’s on my calendar this week?';
	let debug = $state(false);
	let tape = $state({ time: 0, playing: false, speed: 1, back: false, preview: false });
	let aside; // what was in the message box

	// Pressed during a transition, it stops on that very frame.
	async function openDebug() {
		++run;
		cancelAnimationFrame(raf);
		menu = '';
		const preview = phase === 'idle';
		const back = leaving || !(moving || preview);
		const time = clock?.currentTime ?? 0;
		aside = { draft, attached, notice, left: leaving };
		if (!leaving) {
			if (!entering) top = thread.scrollTop;
			start = undefined;
			full = 1;
		}
		entering = false;
		if (moving) elapsed = TOTAL - AT.pulse.at;
		if (preview) {
			const typed = draft.trim() || attached.length;
			chat.turns = [typed ? newTurn(draft.trim(), $state.snapshot(attached)) : newTurn(SAMPLE)];
		}
		clearField();
		phase = 'chat';
		tape.preview = preview;
		moving = debug = true;
		held = false;
		await aim(back, time);
	}

	async function closeDebug() {
		teardown();
		const { left, ...typed } = aside;
		const { preview } = tape;
		aside = undefined;
		debug = tape.preview = false;
		({ draft, attached, notice } = typed);
		if (left) return toIdle(); // New chat had already been pressed
		if (preview) {
			chat.turns = [];
			phase = 'idle';
		}
		ghost = '';
		moving = leaving = false;
		await tick();
		resizeField();
		measure();
		thread.scrollTop = pinned ? thread.scrollHeight : top;
		focusField();
	}

	const toggleDebug = () => phase !== 'arena' && (debug ? closeDebug() : openDebug());

	// Gets the chat ready to come in, as after Send, or to leave for a new one.
	async function aim(back, time = 0) {
		teardown();
		leaving = tape.back = back;
		tape.playing = false;
		const [turn] = chat.turns;
		if (tape.preview) turn.status = back ? 'done' : 'running';
		ghost = back ? '' : turn.text;
		// The field is as tall as the text it just held.
		field.value = ghost;
		resizeField();
		field.value = '';
		await tick();
		if (!debug) return;
		build();
		seek(time);
	}

	function turnAround(back) {
		start = undefined;
		full = 1;
		aim(back);
	}

	function seek(time) {
		cancelAnimationFrame(raf);
		tape.playing = false;
		tape.time = Math.max(0, Math.min(ending(), time));
		for (const a of anims) a.pause();
		jump(tape.time);
	}

	function roll() {
		if (tape.playing) return seek(tape.time);
		const end = ending();
		if (tape.time === end) seek(0);
		tape.playing = true;
		for (const a of anims) {
			a.playbackRate = tape.speed;
			a.play();
		}
		const follow = () => {
			tape.time = Math.min(end, clock.currentTime);
			place(tape.time);
			if (tape.time === end) return seek(end);
			raf = requestAnimationFrame(follow);
		};
		raf = requestAnimationFrame(follow);
	}

	function setSpeed(speed) {
		tape.speed = speed;
		if (!tape.playing) return;
		seek(tape.time);
		roll();
	}

	function relayout() {
		if (!anims.length) return measure();
		if (debug) {
			const { time, playing } = tape;
			if (pinned) top = thread.scrollHeight - thread.clientHeight; // the panel takes some of the height
			build();
			seek(time);
			if (playing) roll();
			return;
		}
		// Resized mid-transition: measure again and carry on from the same moment.
		const [at, speed] = [clock.currentTime, clock.playbackRate];
		build();
		jump(at);
		play(speed);
	}

	// The composer grows with its text, which moves the welcome slot it sits in.
	$effect(() => {
		if (!composerHeight || !ready) return;
		untrack(() => {
			relayout();
			if (phase === 'chat' && pinned && resting() && !revealing) thread.scrollTop = thread.scrollHeight;
		});
	});

	onMount(() => (guest ? guest.watch() : watch()));
	$effect(() => guest?.end());
	$effect(() => {
		if (guest?.over) untrack(() => { stop(); pages = []; viewing = null; });
	});
	$effect(() => (phase === 'arena' ? untrack(watchArenas) : undefined));
	$effect(() => {
		if (phase === 'arena' && arenas.all && !duel) untrack(() => newChat().then(() => (notice = NO_ARENA)));
	});
	$effect(() => {
		if (duel && document.hasFocus()) untrack(() => seen(...duel.entries.map((entry) => entry.chat)));
	});
	$effect(() => {
		if (chat.made?.arena && !arenas.all) untrack(prepareArena);
	});
	onMount(() => void (guest || lookAtProjects()));
	onMount(() => (guest ? undefined : watchBackground(follows, heardFrom)));
	onMount(() => (guest ? undefined : startNotifying(openHeard)));
	$effect(() => {
		[chat.id, workplace, running, begun];
		if (ready) untrack(lookForPages);
	});
	$effect(() => {
		[chat.id, workplace, begun, running];
		if (ready) untrack(lookBack);
	});
	$effect(() => {
		if (ready && update.finished && untrack(() => !menu)) untrack(() => toggleMenu('update'));
	});
	onMount(() => {
		if (picker.files.length) {
			attach(picker.files);
			picker.value = '';
		}
		const begin = async () => {
			await saved.bringOver();
			const id = guest ? guest.current() : page.params.id;
			const inArena = page.route.id?.includes('/arena/');
			const [chats, entry] = await Promise.all([saved.list(), id && !inArena ? saved.get(id) : null, inArena && prepareArena()]);
			newcomer = saved.firstVisit(chats);
			unread = saved.unread().filter((id) => chats?.some((other) => other.id === id || other.arena?.chats.includes(id)));
			if (inArena && arenas.all?.some((one) => one.id === id)) enter(id);
			else if (entry) show(entry);
			else {
				chat = nextChat();
				if (id) notice = inArena ? NO_ARENA : NOT_FOUND;
				locate(true);
			}
			const [typed, added] = [draft, attached];
			bringDraft();
			draft = [draft, typed].filter(Boolean).join('\n\n');
			attached = [...attached, ...added];
			await tick();
			resizeField();
			measure();
			ready = true;
			holdDraft();
			whenReady();
			thread.scrollTop = thread.scrollHeight;
			focusField();
			// Replies that have been going on without this page.
			for (const { id } of chats?.filter(({ id, busy, made }) => busy && !made && id !== entry?.id) ?? []) {
				const other = await saved.get(id);
				if (!other) continue;
				const mine = $state(current(other));
				saved.adopt(mine, other.rev);
				resume(mine);
			}
		};
		begin();
		if (!guest) for (const route of ['/(chat)', '/(chat)/arena/[id]', '/(chat)/chat/[id]']) preloadCode(route); // so that changing the address never has to wait, or fail // so that changing the address never has to wait, or fail
		const sizes = new ResizeObserver(relayout);
		sizes.observe(frame);
		const growth = new ResizeObserver(() => {
			if (whole && clock) {
				if (entering) top = thread.scrollHeight - thread.clientHeight;
				near = undefined; // something came in meanwhile, and fades with the rest
				place(clock.currentTime);
			}
			if (pinned && resting() && !revealing) thread.scrollTop = thread.scrollHeight;
		});
		growth.observe(content);
		const tending = setInterval(tend, 5000);
		return () => {
			clearInterval(tending);
			run++;
			closing = true;
			tidy();
			sizes.disconnect();
			growth.disconnect();
			teardown();
		};
	});
</script>

<svelte:head><title>{calls ? `(${calls}) Carcosa` : 'Carcosa'}</title></svelte:head>

<svelte:window
	onpagehide={() => {
		settleDrop();
		closing = true;
		tidy();
	}}
	onpageshow={() => (closing = false)}
	onfocus={() => {
		if (phase === 'chat') seen(chat.id);
		if (duel) seen(...duel.entries.map((entry) => entry.chat));
		tend();
		lookBack();
	}}
	ondragenter={(event) => {
		if (event.dataTransfer?.types.includes('Files') && !debug && !locked && !task && !sharing) dropping = true;
	}}
	onkeydown={(event) => {
		if (event.key === 'F9' && !guest) {
			event.preventDefault();
			if (!event.repeat) toggleDebug();
		}
		if (event.key !== 'Escape' || !menu) return;
		menu = '';
		focusField();
	}}
	onpointerdown={(event) => {
		if (event.target.closest('[data-menu], [data-menu-button]')) return;
		menu = '';
	}}
/>

{#snippet sheet({ id, name, height, width = WIDTH, along })}
	<div
		bind:this={panel}
		data-menu
		role="dialog"
		tabindex="-1"
		aria-label={name}
		class={['menu text-small outline-none', along ? ['along', beside.up ? 'up' : 'down'] : 'right-2']}
		style:--most={along ? `min(620px, ${beside.room}px)` : height}
		style:width={along ? null : width}
		{@attach follow}
		out:leave|global
	>
		<div class="pick-page">
			{#if along || entries.some((entry) => entry.id === id)}
				<div class="flex-none px-1 pt-1">
					<button type="button" class="pick-row back" aria-label="{name}: back" title="Back" disabled={along && !timing} onclick={() => (along ? timing.show() : toggleMenu(MORE.id, { from: id }))}>
						<span class="rotate-180"><Icon name="more" size={13} /></span>
						{name}
					</button>
				</div>
			{/if}
			{#if id === MORE.id}<CornerMenu {entries} onpick={openEntry} />{:else if id === 'remote'}<Remote />{:else if id === 'agents'}<Agents programs={modelPicker.programs()} loading={modelPicker.isLoading()} reload={modelPicker.load} />{:else if id === 'performance'}<Performance programs={modelPicker.programs()} reload={() => Promise.all([modelPicker.load(), modelPicker.checkLimits()])} />{:else if id === 'update'}<Update atRisk={wouldLose} />{:else if id === 'arena'}
				<Arena
					{home}
					onopen={(id) => openSaved({ id })}
					onview={(arena, entry) => view(entry.id, versions(arena))}
					onnew={() => compose('arena')}
					onsplit={openArena}
					onforget={drop}
					ondelete={({ id }) => removeArena(id)}
					current={phase === 'arena' ? comparing : around?.id}
					{states}
					{hiding}
					dropped={dropped?.entry}
					onundo={undrop}
				/>
			{:else if id === 'autopilot'}
				<Autopilot {timeZone} programs={modelPicker.programs()} onopen={(id) => openSaved({ id })} oncompose={(entry) => compose('autopilot', draft, entry)} />
			{:else if id === 'memory'}<Memory folder={remembering ?? workplace} {none} {home} onopen={(id) => openSaved({ id })} />{:else}<Tools folder={workplace} mode={chat.mode} using={modelPicker.programs().filter(({ on, connects }) => on && connects)} />{/if}
		</div>
	</div>
{/snippet}

<div class="flex size-full flex-col">
	<section
		bind:this={frame}
		aria-label="Chat"
		class="@container-size relative min-h-0 w-full flex-1 overflow-clip bg-card text-main text-ink"
	>
		<!-- --dock is the space under the composer, in narrow windows for the buttons in the corners. -->
		<div
			class={[
				'absolute inset-0 transition-opacity duration-200 [--dock:calc(var(--button)+14px)] @min-[1180px]:[--dock:20px]',
				!ready && 'opacity-0'
			]}
		>
			<!-- Welcome layer. Empty slots mark where the flower and composer start from.
			     Hidden by opacity: with visibility, Chrome doesn't repaint the name when it comes back. -->
			<div
				bind:this={hero}
				class={[
					'absolute inset-0 grid grid-rows-[1fr_auto_1fr] px-3.5 @min-[600px]:px-6',
					(phase === 'arena' || (phase === 'chat' && !moving)) && 'opacity-0'
				]}
				inert={phase !== 'idle'}
			>
				<h1
					class="mx-auto flex items-center gap-4 self-end pb-8 text-[clamp(19px,5cqw,25px)] font-medium leading-tight text-balance tracking-[-0.03em]"
				>
					<span bind:this={heroMark} class={['block size-[0.8em] shrink-0', phase === 'chat' && 'opacity-0']}>
						<Flower />
					</span>
					<span>
						{#each words as word, i (i)}<span data-word class={['inline-block', word.soft && 'text-soft']}>{word.text}</span>{' '}{/each}
					</span>
				</h1>

				<div bind:this={slot} class="mx-auto w-full max-w-[640px]" style:height="{composerHeight}px"></div>
			</div>

			<!-- Conversation -->
			<div
				bind:this={thread}
				role="log"
				aria-busy={running}
				class={[
					'absolute inset-0 overflow-y-auto [scrollbar-width:none] px-3.5 pt-[clamp(56px,10cqh,88px)] @min-[600px]:px-6',
					phase !== 'chat' && 'invisible'
				]}
				style:padding-bottom="calc(var(--dock) + {composerHeight + 36}px)"
				{onscroll}
			>
				<div bind:this={content}>
					{#each chat.turns as turn, i (turn.id)}
						{@render exchange(turn, i, i === chat.turns.length - 1)}
					{/each}
				</div>
			</div>

			{#if phase === 'arena' && duel}
				<div bind:this={split} class="absolute inset-0 flex flex-col" style:padding-bottom="calc(var(--dock) + {composerHeight + 10}px)">
					{#key comparing}<ArenaChats arena={duel} {home} onopen={(id) => openSaved({ id })} onview={(arena, entry) => view(entry.id, versions(arena))} />{/key}
				</div>
			{/if}

			{#snippet exchange(turn, i, latest)}
				<!-- The padding lines the text up with what's typed in the message box. -->
				<div data-turn={turn.id} class="mx-auto mt-7 max-w-[640px] px-3.5 first:mt-0">
					{#if turn.files.length}
						<ul data-files class={['flex flex-wrap justify-end gap-1.5', turn.text && 'mb-1.5']} aria-label="Attached files">
							{#each shownOf(turn.files) as file (file.key)}<FileChip {file} src={preview(file)} />{/each}
						</ul>
					{/if}
					{#if turn.text}
						<!-- In a private chat there's no other one for an earlier message to go on in. -->
						<Message
							text={turn.text}
							command={turn.command}
							apart={!latest}
							rewinds={runsOf(chat.turns.slice(i)).some((run) => isIn(past, run)) ? { copies: past.copies && mayChange(chat.mode) && works } : null}
							onedit={!running && !locked && !moving && !debug && (latest || !(chat.private || guest)) ? (text, files) => edit(turn, i, text, files) : null}
						/>
					{/if}

					{#each turn.added ?? [] as { id, text, files } (id)}
						{#if files?.length}
							<ul class="mt-1.5 flex flex-wrap justify-end gap-1.5" aria-label="Attached files">
								{#each shownOf(files) as file (file.key)}<FileChip {file} src={preview(file)} />{/each}
							</ul>
						{/if}
						{#if text}<div class="mt-1.5"><Message {text} /></div>{/if}
					{/each}

					<div data-steps class="relative mt-6">
						{#if latest && turn.versions && !running}
							<div data-reply class="versions" role="group" aria-label="Versions of this reply">
								<button type="button" class="pick-icon" aria-label="Version before" disabled={!turn.shown || debug} onclick={() => flip(turn, turn.shown - 1)}><span class="block rotate-180"><Icon name="more" size={14} /></span></button>
								{turn.shown + 1}/{turn.versions.length}
								<button type="button" class="pick-icon" aria-label="Next version" disabled={turn.shown === turn.versions.length - 1 || debug} onclick={() => flip(turn, turn.shown + 1)}><Icon name="more" size={14} /></button>
							</div>
						{/if}
						<Status {turn} hold={moving && !debug} pulsing={(i > 0 || !moving) && latest && turn.status === 'running'} {elapsed} onfold={(...how) => reveal(turn, ...how)} />
					</div>

					{#if (turn.reply || turn.about?.model || (latest && turn.status === 'stopped')) && turn.status !== 'running' && !held}
						<ReplyInfo
							about={named(turn.about ?? {})}
							reply={turn.reply}
							line={isEdited(turn) ? 22 : opening(turn)}
							within={thread}
							disabled={debug}
							onagain={latest && !locked && turn.status !== 'failed' ? () => (turn.reply ? again(turn) : retry(turn)) : null}
							onafresh={latest && !locked && turn.reply && isIn(past, turn.run) ? () => afresh(turn) : null}
							onopinion={canAsk && turn.reply && !isReview(turn) && reviewers.length ? () => (opinion = { turn: turn.id, words: '' }) : null}
						/>
					{/if}
					{#if turn.reply && !held && !isEdited(turn)}
						<div data-reply class="mt-2.5 leading-[1.55]">
							<Markdown text={turn.reply} live={turn.status === 'running'} />
						</div>
					{/if}
					{#if !held}
						{#each turn.asks ?? [] as question (question.id)}
							<Permission ask={question} by={turn.about?.by ?? 'The model'} folder={loose ? null : workplace} {home} onanswer={(yes) => decide(turn, question, yes)} />
						{/each}
					{/if}
					{#if turn.error && !held}
						<div data-reply class="mt-2.5">
							<Notice
								text={turn.error}
								failed
								action={latest ? { name: 'Try again', off: debug || locked, run: () => retry(turn) } : null}
								other={latest ? waysOn(turn) : null}
							/>
						</div>
					{/if}
					{#if turn.status !== 'running' && !held}
						{#if past.points[turn.run]?.files}
							<Changes
								run={turn.run}
								point={past.points[turn.run]}
								folder={chat.folder}
								later={runsOf(chat.turns.slice(i + 1)).some((run) => isIn(past, run)) ? runsOf(chat.turns.slice(i)) : null}
								instead={runsOf([turn]).filter((run) => run !== turn.run && isIn(past, run))}
								jumped={past.jumped === turn.run}
								disabled={debug || running}
								onmoved={lookBack}
							/>
						{/if}
						{#each turn.learnt ?? [] as note (note.id)}
							<div data-reply class="learnt">
								<span class="mark"><Icon name="bookmark" size={14} /></span>
								<p>Remembered: {note.text}</p>
								<button type="button" disabled={debug} onclick={() => forgetNote(turn, note)}>Forget</button>
							</div>
						{/each}
						{#if latest && isReview(turn) && turn.status === 'done' && mayChange(chat.mode) && works && canAsk && !chat.queue.length}
							<div data-reply class="mt-3"><button type="button" class="pick-choice" onclick={() => letFix(turn)}>Let {program.by} fix it</button></div>
						{/if}
						{#if isPlan(turn)}
							<Plan plan={turn.reply} text={edits.get(planOf(turn))} onedit={(text) => editPlan(turn, text)} ongo={() => goAhead(turn)} />
						{/if}
					{/if}
					{#if opinion?.turn === turn.id && canAsk}
						<Opinion
							programs={reviewers}
							author={{ provider: turn.by, model: chat.choice?.model }}
							fixer={!mayChange(chat.mode) || !works ? null : program.by}
							words={opinion.words}
							effortName={modelPicker.effortName}
							onask={(asked) => askOpinion(turn, asked)}
							onclose={() => ((opinion = null), focusField())}
						/>
					{/if}
				</div>
			{/snippet}

			{#if coming}
				<div class="coming absolute inset-0 grid content-start justify-items-center bg-card pt-[24cqh]"><Loading what={coming} class="" /></div>
			{/if}

			<!-- One composer for both states. It always lives at the bottom and is lifted for the welcome screen. -->
			<div
				bind:this={dock}
				inert={debug || Boolean(coming)}
				class={[
					'dock pointer-events-none absolute inset-x-3.5 bottom-(--dock) @min-[600px]:inset-x-6',
					phase === 'chat' && (whole || !moving) && 'settled'
				]}
			>
				<form
					bind:this={composer}
					bind:offsetHeight={composerHeight}
					class="composer pointer-events-auto relative isolate mx-auto max-w-[640px]"
					style:transform={phase === 'idle' ? `translateY(${-lift}px)` : null}
					onsubmit={(event) => {
						event.preventDefault();
						send(draft);
					}}
				>
					<div class="rounded-[16px] bg-field p-2 shadow-[0_0_0_1px_var(--color-line),0_2px_8px_rgb(0_0_0/0.025)]">
						{#if notice}<div class="mb-2"><Notice text={notice} onclose={() => ((notice = ''), focusField())} /></div>{/if}
						{#if unsaved.has(chat.id) && phase === 'chat' && !leaving}<div class="mb-2"><Notice text="This chat couldn’t be saved. Keep this page open, it tries again by itself." /></div>{/if}
						{#if sharing && arenas.problem}<div class="mb-2"><Notice text={arenas.problem} onclose={() => ((arenas.problem = ''), focusField())} /></div>{/if}
						{#if settled}<div class="mb-2"><Notice text={settled} done /></div>{/if}
						{#if guest?.over}<div class="mb-2"><Notice text={OVER} /></div>{:else if guest?.lost}<div class="mb-2"><Notice text="The computer isn’t answering right now." action={{ name: 'Try again', run: guest.load }} /></div>{/if}
						{#if offering}
							<div class="mb-2">
								<Notice text="Nothing is left of {program.by}’s limit until {atTime(spent.resets)}, {timeLeft(spent.resets, minute())}." action={{ name: `Go on with ${other.name}`, off: debug, run: () => (goOnWith(other.choice), focusField()) }} onclose={() => ((waved = spent.resets), focusField())} />
							</div>
						{/if}
						{#if !task && chat.queue.length && phase === 'chat' && !leaving}
							<Waiting queue={chat.queue} {passing} {running} {locked} onsend={sendNow} onback={takeBack} onremove={dismiss} />
						{/if}
						{#if attached.length}
							<ul class="mb-2 flex flex-wrap gap-1.5" aria-label="Files to send">
								{#each attached as file (file.key)}
									<FileChip {file} src={preview(file)} onremove={() => detach(file)} />
								{/each}
							</ul>
						{/if}
						{#if typing?.kind === 'mention'}
							<Mentions bind:this={suggestions} query={typing.letters} folder={taskFolder} within={frame} onpick={fill} />
						{:else if typing?.kind === 'command'}
							<Commands
								bind:this={suggestions}
								query={typing.letters}
								own={commands.filter(({ when = true }) => when)}
								{...sharing || guest ? {} : program}
								folder={chat.folder}
								{usable}
								{refusal}
								within={frame}
								onpick={choose}
							/>
						{/if}
						{#if task}
							<div class="mb-2 flex items-center gap-1">
								<button type="button" class="pick-choice flex items-center gap-1.5" aria-label="Cancel {arena ? 'arena' : 'autopilot'}" title="Back to chat" onclick={cancelTask} disabled={task.busy}>
									<Icon name={arena ? 'versions' : 'calendar'} size={14} />
									{arena ? 'Arena' : 'Autopilot'}
									<Icon name="close" size={12} />
								</button>
							</div>
							{#if incognito}<p class="mb-2 px-1.5 text-tiny text-soft">This prompt will create saved chats.</p>{/if}
						{/if}
						<div class="relative mx-1.5 mt-0.5">
							<textarea
								bind:this={field}
								bind:value={draft}
								disabled={!task && locked && !unsure}
								readonly={task?.busy}
								id="message"
								rows="3"
								aria-label="Message"
								enterkeyhint="enter"
								class="block min-h-10 w-full resize-none bg-transparent outline-none"
								oninput={() => {
									notice = '';
									holdDraft();
									resizeField();
									look();
								}}
								onclick={look}
								onkeyup={({ key }) => /^(Arrow(Left|Right)|Home|End)$/.test(key) && look()}
								onblur={() => (typing = null)}
								{onkeydown}
								{onbeforeinput}
								{onpaste}
							></textarea>
							{#if !draft && (!ghost || moving)}
								<span bind:this={hintEl} aria-hidden="true" class="sweep pointer-events-none absolute top-0 left-0 whitespace-nowrap text-soft">
									{task ? placeholder : hint}
								</span>
							{/if}
							{#if !task && locked && !unsure && !guest}
								<button data-menu-button type="button" class="unlock" aria-label={hint} onclick={() => toggleMenu('agents')}></button>
							{/if}
							{#if ghost && !draft}
								<span
									bind:this={ghostEl}
									aria-hidden="true"
									class="pointer-events-none absolute inset-x-0 top-0 max-h-full overflow-hidden [overflow-wrap:anywhere] whitespace-pre-wrap"
									>{ghost}</span
								>
							{/if}
						</div>

						<div class="mt-1.5 flex min-h-(--button) flex-wrap items-end gap-1">
							<input
								bind:this={picker}
								type="file"
								multiple
								hidden
								accept={guest && 'image/png,image/jpeg,image/gif,image/webp'}
								onchange={() => {
									attach(picker.files);
									picker.value = ''; // so the same file can be picked again
								}}
							/>
							{#if sharing && duel}
								<p class="min-w-0 truncate px-1.5 text-small leading-(--button) text-soft" title={duel.folder === none ? null : duel.folder}><span class="hidden @min-[760px]:inline">{(rivals.length ? rivals : duel.entries).map(({ name }) => name).join(' and ')},</span> <span class="inline-block first-letter:uppercase @min-[760px]:first-letter:normal-case">{duel.folder === none ? 'with no folder' : duel.kept || !duel.copies ? 'in' : 'in copies of'}</span>{duel.folder === none ? '' : ` ${projectAt(duel.folder)?.name ?? duel.folder.split('/').pop()}`}{duel.mode ? `, ${modeOf(duel.mode).toLowerCase()}` : ''}</p>
							{/if}
							{#if !task && !sharing}
								<button type="button" class="pick-icon attach" aria-label={attaches} title={attaches} disabled={locked} onclick={() => picker.click()}>
									<Icon name="clip" size={16} />
								</button>
							{/if}
							<div class={['say', sharing && 'hidden', !task && !modelPicker?.programs().some(({ on }) => on) && 'invisible']}>
								<span class={task && 'hidden'}>
									<ModelPicker
										bind:this={modelPicker}
										within={frame}
										ondone={focusField}
										source={guest?.source}
										fixed={pinnedModel}
										{incognito}
										own={leaving ? null : chat.choice}
										onpick={chat.turns.length && !leaving && !tape.preview ? goOnWith : null}
									/>
								</span>
								{#if task?.here}
									{task.target === chat.id ? 'This chat’s' : 'Its chat’s'} model, folder and access{:else if task && !reviewers.some((one) => !arena || taskFolder === none || changes(one))}
									<button type="button" class="pick-word" data-menu-button onclick={() => toggleMenu('agents')}>Choose an agent first</button>
								{:else if task}
									{#key task}
										<TaskModels bind:this={taskModels} source={modelPicker} within={frame} ondone={focusField} {arena} talkers={arena && taskFolder === none} bind:choice={task.choice} bind:mode={task.mode} />
									{/key}
								{/if}{#if !task?.here && !guest}
									{placeShown === none ? 'with' : 'in'} <FolderPicker bind:this={folderPicker} path={placeShown} usual={folder} {none} {home} within={frame} fixed={!task && begun} onpick={(path) => (task ? (task.folder = path) : move(path))} ondone={focusField} />,
									<ModePicker
										bind:this={modePicker}
										program={task ? taskProgram : able ?? { works: true, modes: [chat.mode] }}
										task={task?.kind}
										asking={!task && asking && !leaving}
										mode={task?.mode ?? (leaving ? nextMode() : chat.mode)}
										waits={!task && modeWaits && !leaving}
										within={frame}
										onpick={(mode) => (task ? (task.mode = mode) : allowTo(mode))}
										ondone={focusField}
									/>{/if}{#if !arena && !sharing && !guest},
									<Schedule
										bind:this={timing}
										{timeZone}
										bind:when={() => task?.when ?? null, (when) => (task.when = when)}
										bind:here={() => task?.here ?? null, (here) => (task.here = here)}
										target={task ? task.target && (task.target === chat.id ? 'This chat' : 'Its chat') : openChat && 'This chat'}
										program={task ? taskProgram : able}
										within={frame}
										onstart={(timed) => compose('autopilot', draft, null, { ...timed, mode: modeIn(able, leaving ? nextMode() : chat.mode).id })}
										onnow={task?.id ? null : cancelTask}
										badge={busyIn('autopilot')}
										news={BUSY[busyIn('autopilot')]}
										tasks={background.tasks}
										onlist={() => toggleMenu('autopilot')}
										ondone={focusField}
									/>
								{/if}
							</div>
							<div class="ml-auto flex">
								<!-- Send and stop are one button, so a double click on send must not also stop. -->
								{#if !task && running && filled && !locked}
									<button type="button" class="pick-choice quiet" title="Stop this reply and send (⌘ or Ctrl + Enter)" onclick={() => send(draft, true)}>Stop and send</button>
								{/if}
								<button
									type={stopping ? 'button' : 'submit'}
									class="pick-icon round"
									aria-label={sends}
									title={sends}
									disabled={task ? !filled || !taskReady : sharing ? !stopping && (!filled || !rivals.length || !!arenas.busy || preparing) : !running && (!filled || locked)}
									onclick={(event) => stopping && event.detail < 2 && stop()}
								>
									<Icon name={stopping ? 'stop' : 'send'} size={stopping ? 14 : 16} />
								</button>
							</div>
						</div>
					</div>
					{#if low.length}
						<div class="low" role="status" transition:emerge>
							{#each low as limit, i (i)}
								<span>{#if low.some(({ by }) => by !== limit.by)}{limit.by} {/if}<span class="text-danger">{limitText(limit)} left</span>{#if startsOver(limit, minute())}, {startsOver(limit, minute())}{/if}</span>
							{/each}
						</div>
					{/if}
					{#each settings.filter(({ along }) => along) as category (category.key)}
						{@render sheet(category)}
					{/each}
				</form>
			</div>

			<!-- Corners: new chat top left, private chat top right, past chats bottom left, updates and the menu bottom right. -->
			<button type="button" class="pick-icon corner top-2 left-2" aria-label="New chat" title="New chat" inert={debug} onclick={newChat}>
				<Icon name="write" size={16} />
			</button>

			{#if around}
				<button type="button" class="pick-icon corner top-2 left-[calc(var(--button)+12px)]" aria-label="Back to the arena" title="Back to the arena" inert={debug} onclick={() => openArena(around.id)}>
					<Icon name="versions" size={16} />
				</button>
			{/if}

			{#if guest}
				{#if guest.until && !guest.over}<p class={['absolute top-2 px-2 text-small leading-(--button) text-soft', pages.length && begun ? 'right-[calc(var(--button)+12px)]' : 'right-2']} title="Then this link switches itself off">Works until {atTime(guest.until)}</p>{/if}
			{:else}
				<!-- Private or not is settled by the first message, so the toggle leaves with it unless it's on. -->
				<button
					type="button"
					class={['pick-icon corner ghost top-2 right-2', (phase === 'arena' || (phase === 'chat' && !chat.private)) && 'gone']}
					aria-label="Private chat"
					title={incognito ? 'Private chat: not saved' : 'Make this chat private'}
					aria-pressed={incognito}
					disabled={phase !== 'idle'}
					onclick={togglePrivate}
				>
					<Icon name="ghost" size={16} />
				</button>
			{/if}

			{#if pages.length && begun}
				<button type="button" class="pick-icon corner look top-2 right-2" aria-label="Look at the page" title="Look at the page, and point at what should change" inert={debug} onclick={() => view()}>
					<Icon name="window" size={16} />
				</button>
			{/if}

			{#snippet opener(which, icon, place, title, { label = title, popup = 'dialog', badge, open = menu === which } = {})}
				<button
					data-menu-button
					type="button"
					class={['pick-icon corner bottom-2', place]}
					aria-label={label}
					{title}
					aria-haspopup={popup}
					aria-expanded={open}
					inert={debug}
					onclick={() => (open ? (menu = '') : toggleMenu(which))}
				>
					<Icon name={icon} size={16} />
					{#if badge}<span class={['state news', badge]}></span>{/if}
				</button>
			{/snippet}
			{#if !guest}
				{@render opener('history', 'clock', 'left-2', news ? NEWS[news] : 'Past chats', { label: news ? `Past chats. ${NEWS[news]}` : 'Past chats', popup: 'true', badge: news })}
				{@render opener('update', 'update', 'right-[calc(var(--button)+12px)]', updating.name, { badge: updating.badge })}
				{@render opener(MORE.id, 'dots', 'right-2', calling ? `${calling.name}: ${calling.news}` : MORE.name, { label: calling ? `${MORE.name}. ${calling.name}: ${calling.news}` : MORE.name, popup: 'menu', badge: calling?.badge, open: inMenu })}
			{/if}

			{#if menu === 'history'}
				<div class="shade" transition:fade={{ duration: reduced() ? 0 : 200 }}></div>
				<div data-menu role="dialog" aria-label="Chats" class="drawer" transition:fly={{ x: '-100%', opacity: 1, duration: reduced() ? 0 : 260, easing: cubicOut }}>
					<History onnew={newChat} onclose={() => ((menu = ''), focusField())} current={phase === 'arena' ? comparing : phase === 'chat' ? (around?.id ?? chat.id) : null} {states} onopen={openRow} onforget={drop} {hiding} dropped={dropped?.entry} onundo={undrop} {home} usual={folder} {none} {workplace} bind:project moves={movesTo} onstart={startAt} onmove={moveInto} onmemory={({ folder }) => toggleMenu('memory', { place: folder })} />
				</div>
			{/if}
			{#each settings.filter(({ along }) => !along) as category (category.key)}
				{@render sheet(category)}
			{/each}

			{#if viewing}
				{const places = $derived(viewing.places ?? pages)}
				{#if places.length}
					{#key viewing.place}
						<Viewer
							{places}
							guest={Boolean(guest)}
							place={viewing.place}
							turn={chat.turns.at(-1)}
							folder={loose ? null : workplace}
							{home}
							onplace={(place) => view(place, viewing.places)}
							onsend={remark}
							ondecide={(turn, question, yes) => allow(turn.run, question.id, yes)}
							onclose={() => (viewing.back ? openArena(viewing.back) : (viewing = null))}
						/>
					{/key}
				{/if}
			{/if}

			{#if dropping}
				<div
					role="presentation"
					class="absolute inset-0 grid place-items-center bg-card/85 p-3"
					ondragover={(event) => event.preventDefault()}
					ondragleave={() => (dropping = false)}
					{ondrop}
				>
					<p class="pointer-events-none grid size-full place-items-center rounded-[16px] outline-2 outline-ink">Drop {guest ? 'pictures' : 'files'} to attach them</p>
				</div>
			{/if}
		</div>

		<!-- Comes with the page itself, so there's something to see while the scripts load, which takes a while from outside. -->
		{#if !ready}
			<div class="loading pointer-events-none absolute inset-0 grid place-items-center">
				<Loading class="" />
			</div>
		{/if}
	</section>

	{#if debug}
		<DebugPanel {...tape} words={words.length} onseek={seek} onplay={roll} onspeed={setSpeed} ondirection={turnAround} onclose={closeDebug} />
	{/if}
</div>

<style>
	.attach {
		margin-left: calc(14px - var(--button) / 2);
	}
	.corner {
		position: absolute;
		background: var(--color-card); /* text scrolls behind it in a narrow window */
		color: var(--color-soft);
	}
	.corner:hover,
	.corner[aria-expanded='true'],
	.corner[aria-pressed='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.ghost {
		transition:
			opacity 160ms,
			visibility 160ms,
			background 160ms;
	}
	.ghost[aria-pressed='true'] {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.look {
		animation: appear 200ms;
	}
	.ghost.gone {
		opacity: 0;
		visibility: hidden;
	}
	.round {
		transition: opacity 160ms;
	}
	.round:enabled:hover {
		opacity: 0.8;
	}
	.round:disabled {
		opacity: 0.22;
	}

	.low {
		position: relative;
		z-index: -1;
		display: flex;
		flex-wrap: wrap;
		gap: 0 16px;
		margin-top: -16px;
		padding: 22px 14px 6px;
		border-radius: 0 0 16px 16px;
		background: var(--color-line);
		box-shadow: 0 0 0 1px var(--color-line);
		color: var(--color-soft);
		font-size: var(--text-tiny);
	}
	.say {
		min-width: 0;
		flex: 1 1 180px;
		padding: 0 4px calc((var(--button) - 22px) / 2);
		color: var(--color-soft);
		font-size: var(--text-small);
		line-height: 22px;
		overflow-wrap: anywhere;
	}

	.unlock {
		position: absolute;
		inset: 0;
		border-radius: 6px;
		cursor: pointer;
	}
	.unlock:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: 2px;
	}


	.menu {
		--round: 10px;
		position: absolute;
		bottom: calc(var(--button) + 12px);
		display: flex;
		max-height: var(--most);
		flex-direction: column;
		overflow: hidden; /* the list in it scrolls */
		border-radius: 14px;
		background: var(--color-field);
		box-shadow:
			0 0 0 1px var(--color-line),
			0 12px 32px light-dark(rgb(0 0 0 / 0.09), rgb(0 0 0 / 0.55));
		animation: rise 180ms cubic-bezier(0.27, 0.96, 0.4, 1);
	}
	.drawer {
		--round: 10px;
		position: absolute;
		z-index: 3;
		inset: 0 auto 0 0;
		display: flex;
		width: min(340px, calc(100% - 44px));
		flex-direction: column;
		overflow: hidden;
		border-right: 1px solid var(--color-line);
		background: var(--color-field);
		box-shadow: 12px 0 32px light-dark(rgb(0 0 0 / 0.07), rgb(0 0 0 / 0.45));
	}
	.shade {
		position: absolute;
		z-index: 2;
		inset: 0;
		background: light-dark(rgb(0 0 0 / 0.12), rgb(0 0 0 / 0.4));
	}
	.menu.along {
		z-index: 1;
		inset-inline: 0;
	}
	.menu.along.up {
		bottom: calc(100% + 8px);
	}
	.menu.along.down {
		top: calc(100% + 8px);
		bottom: auto;
	}
	.back {
		gap: 8px;
		color: var(--color-soft);
	}
	.back:enabled:hover,
	.back:focus-visible {
		background: var(--color-line);
		color: var(--color-ink);
	}
	.back:disabled {
		cursor: default;
	}
	.back:disabled > span {
		display: none;
	}
	.menu > .pick-page {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}

	/* Not at once, or it would flash by on this computer, where the page is there right away. */
	.loading {
		animation: appear 200ms 300ms backwards;
	}
	.coming {
		animation: appear 120ms 80ms backwards;
	}
	@keyframes appear {
		from {
			opacity: 0;
		}
	}

	.news {
		position: absolute;
		top: calc((var(--button) - 22px) / 2);
		right: calc((var(--button) - 22px) / 2);
		box-shadow: 0 0 0 2px var(--color-card);
	}

	.versions {
		position: absolute;
		top: 0;
		right: calc(7px - var(--button) / 2);
		display: flex;
		height: 1lh;
		align-items: center;
		color: var(--color-soft);
		font-size: var(--text-tiny);
	}

	.learnt {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		margin-top: 8px;
		color: var(--color-soft);
		font-size: var(--text-small);
		line-height: 1.5;
	}
	.learnt .mark {
		display: grid;
		flex: none;
		height: 18px;
		place-items: center;
	}
	.learnt p {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.learnt button {
		position: relative;
		flex: none;
		margin-left: 6px;
		cursor: pointer;
	}
	.learnt button::before {
		content: '';
		position: absolute;
		inset: -8px;
	}
	.learnt button:hover {
		color: var(--color-ink);
	}
	.learnt button:focus-visible {
		outline: 2px solid var(--color-ink);
		outline-offset: 2px;
	}

	/* Text revealed left to right with a soft edge. Position 0 is fully visible, 100% fully hidden. */
	.sweep {
		mask: linear-gradient(90deg, #000 34%, transparent 66%) 0 0 / 300% 100% no-repeat;
	}

	/* Text scrolls behind the message box, and doesn't come out again below it. */
	.dock.settled::before {
		content: '';
		position: absolute;
		inset: 16px -24px calc(-1 * var(--dock));
		background: var(--color-card);
		pointer-events: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.menu {
			animation: none;
		}
		.ghost,
		.round {
			transition: none;
		}
	}
</style>
