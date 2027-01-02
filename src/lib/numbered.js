const ITEM = /^([ \t]*)(\d{1,3})([.)])(?!\d)([ \t]*)(.*)$/;

/**
 * What a new line becomes in a numbered list: `text` goes where the words from `from` to the end of the selection are.
 * After an item that's still empty the list is over, so its number goes. Null outside of a list.
 */
export function nextItem(text, start, end = start) {
	const from = text.lastIndexOf('\n', start - 1) + 1;
	const [, indent, number, sign, gap, words] = ITEM.exec(text.slice(from).split('\n', 1)[0]) ?? [];
	if (!number || start < from + indent.length + number.length + sign.length + gap.length) return null;
	if (!words.trim()) return start === end ? { from, text: '' } : null;
	return { from: start, text: `\n${indent}${Number(number) + 1}${sign}${gap}` };
}
