import {
	DEFAULT_NOTE_NAMING_SYSTEM,
	NOTE_NAMING_SYSTEM_CONFIGS,
} from '@/constants/stamps.constants';
import { NoteNamingSystem } from '@/types/editor.types';

// Map of canonical note tokens to diatonic step index (0 = C/До .. 6 = B/H/Сі)
const NOTE_BASE_TO_STEP_INDEX: Readonly<Record<string, number>> = {
	// Solfege Ukrainian
	до: 0,
	ре: 1,
	мі: 2,
	фа: 3,
	соль: 4,
	ля: 5,
	сі: 6,
	// Solfege Italian / International
	do: 0,
	re: 1,
	mi: 2,
	fa: 3,
	sol: 4,
	la: 5,
	si: 6,
	// English / Latin
	c: 0,
	d: 1,
	e: 2,
	f: 3,
	g: 4,
	a: 5,
	b: 6,
	// German (H is B natural)
	h: 6,
	// Scale degrees (Arabic numerals 1..7)
	'1': 0,
	'2': 1,
	'3': 2,
	'4': 3,
	'5': 4,
	'6': 5,
	'7': 6,
	// Scale degrees (Roman numerals I..VII)
	i: 0,
	ii: 1,
	iii: 2,
	iv: 3,
	v: 4,
	vi: 5,
	vii: 6,
};

export interface ParsedNoteToken {
	base: string;
	accidental: string;
	stepIndex: number;
}

/**
 * Returns the 7 diatonic note names for the given naming system.
 */
export function getNotesForSystem(
	system: NoteNamingSystem = DEFAULT_NOTE_NAMING_SYSTEM,
): readonly string[] {
	const config =
		NOTE_NAMING_SYSTEM_CONFIGS[system] ?? NOTE_NAMING_SYSTEM_CONFIGS[DEFAULT_NOTE_NAMING_SYSTEM];
	return config.notes;
}

/**
 * Parses any note token into its base note, accidental affix, and diatonic step index (0..6).
 * Handles Unicode (♯, ♭) and ASCII (#, b) accidentals across all supported systems.
 */
export function parseNoteToken(rawToken: string): ParsedNoteToken | null {
	if (!rawToken) return null;
	const trimmed = rawToken.trim();
	if (!trimmed) return null;

	// Case 1: Token ends with Unicode or ASCII sharp/flat (♯, ♭, #)
	const standardAccidentalMatch = trimmed.match(/^(.*?)([♯♭#]+)$/);
	if (standardAccidentalMatch) {
		const baseCandidate = standardAccidentalMatch[1];
		const accidental = standardAccidentalMatch[2];
		const step = NOTE_BASE_TO_STEP_INDEX[baseCandidate.toLowerCase()];
		if (step !== undefined) {
			return { base: baseCandidate, accidental, stepIndex: step };
		}
	}

	// Case 2: Token ends with lowercase/uppercase 'b' as flat (e.g. "Bb", "Eb", "Db"),
	// but single letter "b"/"B" is note B (step 6).
	if (trimmed.length > 1 && (trimmed.endsWith('b') || trimmed.endsWith('B'))) {
		const baseCandidate = trimmed.slice(0, -1);
		const step = NOTE_BASE_TO_STEP_INDEX[baseCandidate.toLowerCase()];
		if (step !== undefined) {
			return { base: baseCandidate, accidental: trimmed.slice(-1), stepIndex: step };
		}
	}

	// Case 3: Token is a plain note base without accidental (e.g. "До", "C", "H", "B", "1")
	const step = NOTE_BASE_TO_STEP_INDEX[trimmed.toLowerCase()];
	if (step !== undefined) {
		return { base: trimmed, accidental: '', stepIndex: step };
	}

	return null;
}

/**
 * Resolves any note representation (across all systems and accidentals) to its diatonic step index 0..6.
 * Returns null if the token is not a recognized musical note.
 */
export function resolvePitchStepIndex(noteToken: string): number | null {
	const parsed = parseNoteToken(noteToken);
	return parsed ? parsed.stepIndex : null;
}

/**
 * Checks whether the given string represents a valid note in any known system.
 */
export function isRecognizedNote(noteToken: string): boolean {
	return parseNoteToken(noteToken) !== null;
}

/**
 * Converts a note string (with optional accidental) from its current naming system
 * to the target naming system, preserving any accidental.
 * If the string is not a recognized note, it is returned unchanged.
 */
export function convertNoteToSystem(
	noteWithAccidental: string,
	targetSystem: NoteNamingSystem,
): string {
	const parsed = parseNoteToken(noteWithAccidental);
	if (!parsed) return noteWithAccidental;

	const targetNotes = getNotesForSystem(targetSystem);
	const targetBase = targetNotes[parsed.stepIndex];
	if (!targetBase) return noteWithAccidental;

	return `${targetBase}${parsed.accidental}`;
}
