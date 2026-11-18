import {
	CHORD_ACCIDENTALS,
	CHORD_EXTENSIONS,
	CHORD_QUALITIES,
	CHORD_ROOTS,
} from '@/constants/stamps.constants';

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

const CHORD_MODIFIERS: readonly string[] = ['', ...CHORD_QUALITIES, ...CHORD_EXTENSIONS];

function splitNote(text: string): { root: string; accidental: string } | null {
	const root = CHORD_ROOTS.find((candidate) => text.startsWith(candidate));
	if (!root) return null;
	const rest = text.slice(root.length);
	const accidental = CHORD_ACCIDENTALS.find((candidate) => rest.startsWith(candidate)) ?? '';
	return { root, accidental };
}

/**
 * Inverse of `buildChordText`: splits stamp text such as `Dm/F#` into the parts the chord panel
 * shows. Returns null when the text is not a chord the panel can produce (e.g. a custom word).
 */
export function parseChordText(text: string): ChordParts | null {
	const [chord, bass, ...extra] = text.split('/');
	if (extra.length > 0) return null;

	const note = splitNote(chord);
	if (!note) return null;
	const modifier = chord.slice(note.root.length + note.accidental.length);
	if (!CHORD_MODIFIERS.includes(modifier)) return null;

	if (bass === undefined) {
		return { ...note, modifier, hasSlash: false, bassRoot: '', bassAccidental: '' };
	}

	const bassNote = splitNote(bass);
	if (!bassNote || bass.length !== bassNote.root.length + bassNote.accidental.length) return null;
	return {
		...note,
		modifier,
		hasSlash: true,
		bassRoot: bassNote.root,
		bassAccidental: bassNote.accidental,
	};
}
