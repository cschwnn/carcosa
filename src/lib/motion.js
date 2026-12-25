// Every number for the "welcome → chat" transition lives here.
// Times are milliseconds after send. The curves were fitted to frame-by-frame
// positions in the reference video, not eyeballed. Press F9 in the chat to see
// them on a timeline.

export const EASE = {
	// Composer and message bubble share this one. The negative y1 is the small
	// lift the composer makes before it drops.
	travel: 'cubic-bezier(0.61, -0.14, 0.27, 0.96)',
	// The flower uses a different curve and start per axis, so it moves in an arc.
	markX: 'cubic-bezier(0.71, 0.09, 0.49, 1)',
	markY: 'cubic-bezier(0.4, -0.01, 0.14, 1.04)',
	markScale: 'cubic-bezier(0.45, 0, 0.4, 1)',
	// Each word dips slightly, then lifts away.
	word: 'cubic-bezier(0.42, -0.42, 0.8, 0.9)',
	fold: 'cubic-bezier(0.4, 0, 0.6, 1)',
	bloom: 'cubic-bezier(0.34, 1.3, 0.64, 1)'
};

export const TOTAL = 2000;

export const AT = {
	fold: { at: 0, for: 130 },
	bloom: { at: 230, for: 140 },
	word: { at: 133, for: 367, each: 67, rise: 15 },
	markX: { at: 213, for: 687 },
	markY: { at: 453, for: 915 },
	markScale: { at: 467, for: 567 },
	travel: { at: 331, for: 960 },
	bubble: { at: 610, for: 85 },
	draft: { at: 100, for: 400 }, // gone before the message comes out from behind the box
	chevron: { at: 1190, for: 120 },
	status: { at: 1230, for: 400 },
	placeholder: { at: 1350, for: 400 },
	// Everything after the first message. Only the F9 timeline has that on the way in.
	rest: { at: TOTAL - 250, for: 250 },
	// While waiting, the flower pulses: `for` is one half, in or out.
	pulse: { at: 1370, for: 360 }
};

// "New chat" goes back on its own clock, in milliseconds after the click. Played
// backwards, the curves above would start softly and stop hard, so these brake for longer.
const SOFT = 'cubic-bezier(0.4, 0, 0.2, 1)';
export const EASE_BACK = { ...EASE, travel: SOFT, markX: SOFT, markY: SOFT, markScale: SOFT, word: 'cubic-bezier(0.2, 0.7, 0.3, 1)' };

export const AT_BACK = {
	rest: { at: 0, for: 260 },
	status: { at: 0, for: 260 },
	fold: { at: 0, for: 130 },
	bloom: { at: 230, for: 140 },
	markY: { at: 40, for: 960 },
	travel: { at: 60, for: 1120 },
	chevron: { at: 120, for: 140 },
	markX: { at: 200, for: 960 },
	markScale: { at: 200, for: 800 },
	bubble: { at: 560, for: 160 }, // gone before the greeting comes in where it passes
	word: { at: 660, for: 440, each: 70, rise: 15 },
	// Only when it's pressed before the message has arrived.
	draft: { at: 0, for: 300 },
	placeholder: { at: 150, for: 350 }
};

export const TOTAL_BACK = 1300;

// Petal positions in the flower's own 100-unit box.
export const PETAL = {
	open: 'translateY(-27px) scale(1)',
	folded: 'translateY(-12px) scale(0.64)',
	pulse: 'translateY(4px) scale(0.92)'
};
