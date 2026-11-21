import { DEFAULT_NOTE_NAMING_SYSTEM } from '@/constants/stamps.constants';
import { getNotesForSystem } from '@/helpers/notation.helpers';
import { NoteNamingSystem } from '@/types/editor.types';
import { KeySignature, OmrClefType, StaffSystem } from '@/services/omr/omr.types';

/**
 * Calculates the diatonic half-step index relative to the bottom line of the staff.
 * - step 0 = bottom line (Line 1: E4 in treble, G2 in bass)
 * - step 1 = space 1 (F4 in treble, A2 in bass)
 * - step 2 = line 2 (G4 in treble, B2 in bass)
 * - step 8 = top line (Line 5: F5 in treble, A3 in bass)
 * - step -2 = first ledger line below staff (C4 / Middle C in treble)
 */
export function resolveStaffStepFromY(y: number, staff: StaffSystem): number {
	const bottomLineY = staff.bottomY;
	const halfSpace = staff.lineSpacing / 2;
	if (halfSpace <= 0) return 0;

	// In canvas space, Y goes down, so a positive delta means a higher pitch.
	//! Звичайне округлення до пів-проміжку: попередні пороги (0,22 / 0,68 / 0,35 / 1,35) були підібрані під один стиснений
	//! знімок і робили з Ре (під станом) «До»
	const dy = bottomLineY - y;
	return Math.round(dy / halfSpace);
}

// Diatonic indices from C: C=0, D=1, E=2, F=3, G=4, A=5, B=6
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3]; // B E A D G C F
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B

/** Diatonic index (C = 0 … B = 6) of a staff step: step 0 is E in the treble clef and G in the bass clef */
export function staffStepToDiatonicIndex(step: number, clef: OmrClefType = 'treble'): number {
	const baseOffset = clef === 'treble' ? 2 : 4;
	return (((step + baseOffset) % 7) + 7) % 7;
}

/** The accidental the key signature puts on a note, or '' when the note is natural in this key */
export function keyAccidentalFor(diatonicIndex: number, key: KeySignature | undefined): string {
	if (!key?.accidental || key.count <= 0) return '';
	const order = key.accidental === '♭' ? FLAT_ORDER : SHARP_ORDER;
	return order.slice(0, key.count).includes(diatonicIndex) ? key.accidental : '';
}

/**
 * Maps a diatonic staff step to the note name in the selected naming system, with the accidental of the
 * key signature (`♭` / `♯` suffix, as the note stamps write it).
 */
export function staffStepToNoteName(
	step: number,
	clef: OmrClefType = 'treble',
	system: NoteNamingSystem = DEFAULT_NOTE_NAMING_SYSTEM,
	key?: KeySignature,
): string {
	const notes = getNotesForSystem(system);
	const diatonicIndex = staffStepToDiatonicIndex(step, clef);
	const base = notes[diatonicIndex] ?? notes[0] ?? 'C';
	//! Знак при ключі: раніше Сі в тональності з бемолем підписувалась як «Сі», а не «Сі♭»
	return base + keyAccidentalFor(diatonicIndex, key);
}

// Staff steps (0 = bottom line) of the key signature accidentals in the treble clef; the bass clef is 2 steps lower
const TREBLE_FLAT_STEPS = [4, 7, 3, 6, 2, 5, 1];
const TREBLE_SHARP_STEPS = [8, 5, 9, 6, 3, 7, 4];

/** Staff step where the n-th (0-based) accidental of a key signature is written */
export function keySignatureStep(
	accidental: '♭' | '♯',
	index: number,
	clef: OmrClefType,
): number | null {
	const steps = accidental === '♭' ? TREBLE_FLAT_STEPS : TREBLE_SHARP_STEPS;
	const step = steps[index];
	if (step === undefined) return null;
	return clef === 'treble' ? step : step - 2;
}

/**
 * One key signature for the whole piece. Thin accidentals break on low-resolution scans, so staves
 * disagree: the type found on most staves wins if enough staves show it (a single accidental found on
 * one staff of many is more likely a note's own accidental), and its count is the largest one that at
 * least two staves agree on (or the only staff that found it).
 */
export function unifyKeySignatures(keys: readonly KeySignature[]): KeySignature[] {
	const none: KeySignature = { accidental: null, count: 0 };
	if (keys.length === 0) return [];

	const byType = new Map<'♭' | '♯', number[]>();
	for (const key of keys) {
		if (!key.accidental || key.count <= 0) continue;
		const counts = byType.get(key.accidental) ?? [];
		counts.push(key.count);
		byType.set(key.accidental, counts);
	}

	let type: '♭' | '♯' | null = null;
	let typeCounts: number[] = [];
	for (const [accidental, counts] of byType) {
		if (counts.length > typeCounts.length) {
			type = accidental;
			typeCounts = counts;
		}
	}
	const minStaves = Math.max(1, Math.ceil(keys.length / 3));
	if (!type || typeCounts.length < minStaves) return keys.map(() => none);

	const confirmed = typeCounts.filter((count) => typeCounts.filter((c) => c >= count).length >= 2);
	const count = confirmed.length > 0 ? Math.max(...confirmed) : Math.max(...typeCounts);
	return keys.map(() => ({ accidental: type, count }));
}
