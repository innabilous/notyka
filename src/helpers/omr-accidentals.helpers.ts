/** The part of a detected head the accidental rules need */
export interface AccidentalHead {
	x: number;
	staffStep: number;
}

/**
 * The accidental every head is read with, by the rules of notation:
 * - a sign written before a note holds for that step until the end of the bar;
 * - a tie carries it over the bar line to the same note at the start of the next bar (only to that note).
 * Heads without an entry are read with the key signature. A natural sign is ''.
 *
 * `written` holds the signs found right before heads; `barlines` are x positions; `isTied` tells whether a
 * tie joins two heads; heads closer than `chordTolerance` in x are one chord.
 */
export function resolveBarAccidentals<T extends AccidentalHead>(
	heads: readonly T[],
	written: ReadonlyMap<T, string>,
	barlines: readonly number[],
	isTied: (from: T, to: T) => boolean,
	chordTolerance: number,
): Map<T, string> {
	const sorted = [...heads].sort((a, b) => a.x - b.x);
	const bars = [...barlines].sort((a, b) => a - b);
	const barOf = (x: number) => bars.filter((line) => line < x).length;

	const result = new Map<T, string>();
	// Accidental in force for a step inside a bar: `${bar}:${step}`
	const inForce = new Map<string, string>();
	for (const head of sorted) {
		const key = `${barOf(head.x)}:${head.staffStep}`;
		const own = written.get(head);
		if (own !== undefined) {
			inForce.set(key, own);
			result.set(head, own);
		} else {
			const held = inForce.get(key);
			if (held !== undefined) result.set(head, held);
		}
	}

	// Ties over a bar line: the first chord of a bar takes the accidental of the same step in the last chord
	// of the previous bar when a tie joins them
	for (let bar = 1; bar <= bars.length; bar++) {
		const inBar = sorted.filter((head) => barOf(head.x) === bar);
		const inPrevious = sorted.filter((head) => barOf(head.x) === bar - 1);
		const firstX = inBar[0]?.x;
		const lastX = inPrevious[inPrevious.length - 1]?.x;
		if (firstX === undefined || lastX === undefined) continue;
		const first = inBar.filter((head) => head.x - firstX <= chordTolerance);
		const last = inPrevious.filter((head) => lastX - head.x <= chordTolerance);
		for (const head of first) {
			if (written.has(head)) continue;
			const from = last.find((candidate) => candidate.staffStep === head.staffStep);
			const carried = from ? result.get(from) : undefined;
			if (from && carried !== undefined && isTied(from, head)) result.set(head, carried);
		}
	}
	return result;
}
