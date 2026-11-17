export function buildChordText(
	root: string,
	accidental: string,
	modifier: string,
	hasSlash: boolean,
	bassRoot: string,
	bassAccidental: string,
): string {
	const base = `${root}${accidental}${modifier}`;
	if (!hasSlash || !bassRoot) {
		return base;
	}
	return `${base}/${bassRoot}${bassAccidental}`;
}

export interface ChordParts {
	root: string;
	accidental: string;
	modifier: string;
	hasSlash: boolean;
	bassRoot: string;
	bassAccidental: string;
}

export function buildChordFromParts(parts: ChordParts): string {
	return buildChordText(
		parts.root,
		parts.accidental,
		parts.modifier,
		parts.hasSlash,
		parts.bassRoot,
		parts.bassAccidental,
	);
}

/** Clicking the selected value again clears it */
export function toggleChordPart(current: string, clicked: string): string {
	return current === clicked ? '' : clicked;
}

/**
 * Root note after a click. Clicking the selected root clears it only when a modifier is set,
 * so a bare root note stays selected (a chord needs a root to be meaningful).
 */
export function getNextChordRoot(current: string, clicked: string, modifier: string): string {
	return current === clicked && modifier !== '' ? '' : clicked;
}
