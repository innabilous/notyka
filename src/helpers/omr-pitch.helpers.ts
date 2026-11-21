import { DEFAULT_NOTE_NAMING_SYSTEM } from '@/constants/stamps.constants';
import { getNotesForSystem } from '@/helpers/notation.helpers';
import { NoteNamingSystem } from '@/types/editor.types';
import { OmrClefType, StaffSystem } from '@/services/omr/omr.types';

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

	// In canvas space, Y goes down, so negative delta means higher pitch
	const dy = bottomLineY - y;

	// Below the bottom line (Line 1: E4), in compressed/low-res staves:
	// - D4 (step -1) sits immediately below Line 1 (dy ~ -2px)
	// - C4 (step -2) sits on a ledger line below D4 (dy <= -3.2px)
	if (dy < 0) {
		if (dy <= -halfSpace * 0.68) {
			//! Раніше тут завжди було -2: усі ноти нижче До першої октави ставали «До»
			return Math.min(-2, Math.round(dy / halfSpace));
		}
		if (dy <= -halfSpace * 0.22) {
			return -1;
		}
		return 0;
	}

	// Space 1 notes (F4, dy ~ 2..3.5px) resting on Line 1 have lower dy than halfSpace
	if (dy < halfSpace * 0.35) {
		return 0;
	}
	if (dy < halfSpace * 1.35) {
		return 1;
	}

	return Math.round(dy / halfSpace);
}

/**
 * Maps a diatonic staff step to the exact note name in the selected naming system.
 */
export function staffStepToNoteName(
	step: number,
	clef: OmrClefType = 'treble',
	system: NoteNamingSystem = DEFAULT_NOTE_NAMING_SYSTEM,
): string {
	const notes = getNotesForSystem(system);

	// Diatonic indices from C=0: C=0, D=1, E=2, F=3, G=4, A=5, B=6
	// In Treble clef, step 0 is E (index 2).
	// In Bass clef, step 0 is G (index 4).
	const baseOffset = clef === 'treble' ? 2 : 4;

	const diatonicIndex = (((step + baseOffset) % 7) + 7) % 7;
	return notes[diatonicIndex] ?? notes[0] ?? 'C';
}
