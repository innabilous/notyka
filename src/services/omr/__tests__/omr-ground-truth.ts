import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fitImageToCanvas } from '@/helpers/viewport.helpers';
import { resizeImageData } from '@/services/omr/image-scale.service';
import { recognizeSheetNotes } from '@/services/omr/notehead-detector.service';
import { OmrClefType } from '@/services/omr/omr.types';
import { decodePng, RgbaImage } from './png.test-utils';

/**
 * What a musician reads on a staff (or on a part of it), left to right. A chord is listed from the
 * highest note down, the way the labels are stacked. `xMax` limits the check to the part of the staff
 * left of it (in the original image pixels) where the notes could be read with confidence.
 */
export interface StaffTruth {
	staff: number;
	notes: string[];
	xMax?: number;
}

export interface SheetTruth {
	file: string;
	clefs: OmrClefType[];
	staves: StaffTruth[];
}

const repeat = <T>(items: T[], times: number): T[] =>
	Array.from({ length: times }, () => items).flat();

export const HAPPY_BIRTHDAY: SheetTruth = {
	file: 'happy-birthday.png',
	clefs: ['treble', 'treble', 'treble'],
	staves: [
		{ staff: 0, notes: ['До', 'До', 'Ре', 'До', 'Фа', 'Мі', 'До', 'До'] },
		{ staff: 1, notes: ['Ре', 'До', 'Соль', 'Фа', 'До', 'До', 'До', 'Ля', 'Фа'] },
		{ staff: 2, notes: ['Мі', 'Ре', 'Сі♭', 'Сі♭', 'Ля', 'Фа', 'Соль', 'Фа'] },
	],
};

// No key signature; the bass chords are tied over the bar line, so the sharp of a tied note carries on
export const NICH_YAKA_MISIACHNA: SheetTruth = {
	file: 'nich-yaka-misiachna.png',
	clefs: ['treble', 'bass', 'treble', 'bass', 'treble', 'bass', 'treble', 'bass'],
	staves: [
		{
			staff: 0,
			notes: ['Мі', 'Ре', 'До', 'До', 'Сі', 'Ля', 'Сі', 'Сі', 'Сі', 'Сі', 'Соль♯', 'Мі'],
		},
		{ staff: 1, notes: ['До', 'Ля', 'До', 'Ля', 'Соль♯', 'Мі', 'Соль♯', 'Мі'] },
		{ staff: 2, notes: ['Мі', 'Соль♯', 'Сі', 'Ре', 'До', 'Сі', 'Ля', 'Ля'] },
		{ staff: 3, notes: ['Соль♯', 'Мі', 'Соль♯', 'Мі', 'До', 'Ля', 'До', 'Сі', 'Ля'] },
		{ staff: 4, notes: ['До', 'До', 'До', 'До', 'Сі', 'Ля', 'Ре', 'Ре', 'Ре', 'Ре', 'Мі', 'Фа'] },
		{ staff: 5, notes: ['До', 'Ля', 'Ля', 'Сі', 'До', 'Ля', 'Фа', 'Фа', 'Мі', 'Ре'] },
		{ staff: 6, notes: ['Мі', 'Мі', 'Мі', 'Мі', 'Сі', 'До', 'Ля', 'Ля'] },
		{ staff: 7, notes: ['Соль♯', 'Мі', 'Соль♯', 'Мі', 'До', 'Ля', 'До', 'Ля'] },
	],
};

// Two flats in the key. The low-resolution bass chords on ledger lines are left out
const MELODY_BAR = ['Сі♭', 'Ля', 'Сі♭', 'Соль'];
// Bars 17-20: a second voice adds a dotted half D (on the 4th line) right of the B flat; the up stem of
// the B flat and the down stem of the D form one vertical line
const TWO_VOICE_BAR = ['Сі♭', 'Ре', 'Ля', 'Сі♭', 'Соль'];
export const SHCHEDRYK: SheetTruth = {
	file: 'shchedryk.png',
	clefs: [
		'treble',
		'bass',
		'treble',
		'treble',
		'treble',
		'bass',
		'treble',
		'bass',
		'treble',
		'bass',
		'treble',
		'bass',
	],
	staves: [
		{ staff: 0, notes: repeat(MELODY_BAR, 7) },
		// Rests, then the clef changes to treble
		{ staff: 1, notes: ['Соль', 'Фа', 'Мі♭'] },
		{ staff: 2, notes: repeat(MELODY_BAR, 7) },
		// Only the first bar, in the treble clef, before the change to the bass clef
		{ staff: 3, notes: ['Ре'], xMax: 100 },
		{
			staff: 4,
			notes: [
				...repeat(MELODY_BAR, 2),
				...repeat(TWO_VOICE_BAR, 4),
				'Соль',
				'Соль',
				'Фа',
				'Мі♭',
			],
		},
	],
};

export const ALL_SHEETS = [HAPPY_BIRTHDAY, NICH_YAKA_MISIACHNA, SHCHEDRYK];

export interface StaffScore {
	correct: number;
	wrong: number;
	missing: number;
	extra: number;
}

/**
 * Aligns the recognized names with the expected ones (edit distance), so one missing note does not shift
 * every following note into an error.
 */
export function scoreStaff(expected: readonly string[], actual: readonly string[]): StaffScore {
	const n = expected.length;
	const m = actual.length;
	const cost: number[][] = Array.from({ length: n + 1 }, (_, i) =>
		Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
	);
	for (let i = 1; i <= n; i++) {
		for (let j = 1; j <= m; j++) {
			const row = cost[i] ?? [];
			const prevRow = cost[i - 1] ?? [];
			const same = expected[i - 1] === actual[j - 1] ? 0 : 1;
			row[j] = Math.min(
				(prevRow[j - 1] ?? 0) + same,
				(prevRow[j] ?? 0) + 1,
				(row[j - 1] ?? 0) + 1,
			);
		}
	}

	const score: StaffScore = { correct: 0, wrong: 0, missing: 0, extra: 0 };
	let i = n;
	let j = m;
	while (i > 0 || j > 0) {
		const here = cost[i]?.[j] ?? 0;
		if (i > 0 && j > 0) {
			const same = expected[i - 1] === actual[j - 1] ? 0 : 1;
			if (here === (cost[i - 1]?.[j - 1] ?? 0) + same) {
				if (same === 0) score.correct++;
				else score.wrong++;
				i--;
				j--;
				continue;
			}
		}
		if (i > 0 && here === (cost[i - 1]?.[j] ?? 0) + 1) {
			score.missing++;
			i--;
		} else {
			score.extra++;
			j--;
		}
	}
	return score;
}

export type SheetScale = 'file' | 'app';

/**
 * The fixture of a sheet as the recognizer gets it: the file itself, or the canvas the app puts it on
 * (shorter side at least 1000 px). `downscale` < 1 shrinks the file first, like a photo with fewer pixels.
 * `factor` maps image x back to the original file.
 */
export function loadSheet(
	sheet: SheetTruth,
	scale: SheetScale,
	downscale = 1,
): { image: RgbaImage; factor: number } {
	const original = decodePng(readFileSync(path.join(__dirname, 'fixtures', sheet.file)));
	const image =
		downscale < 1
			? resizeImageData(
					original,
					Math.round(original.width * downscale),
					Math.round(original.height * downscale),
				)
			: original;
	if (scale === 'file') return { image, factor: image.width / original.width };
	const size = fitImageToCanvas({ width: image.width, height: image.height });
	return {
		image: resizeImageData(image, size.width, size.height),
		factor: size.width / original.width,
	};
}

const loadedSheets = new Map<string, { image: RgbaImage; factor: number }>();

/** `loadSheet` at the full size, decoded once per test file */
export function loadSheetOnce(
	sheet: SheetTruth,
	scale: SheetScale,
): { image: RgbaImage; factor: number } {
	const key = `${sheet.file}:${scale}`;
	const cached = loadedSheets.get(key);
	if (cached) return cached;
	const fresh = loadSheet(sheet, scale);
	loadedSheets.set(key, fresh);
	return fresh;
}

/** Every sheet at both scales and the given sensitivities, for `it.each` */
export function qualityCases(sensitivities: readonly number[]) {
	return ALL_SHEETS.flatMap((sheet) =>
		(['file', 'app'] as const).flatMap((scale) =>
			sensitivities.map((sensitivity) => ({ name: sheet.file, sheet, scale, sensitivity })),
		),
	);
}

export interface SheetScore {
	total: StaffScore;
	expected: number;
	clefsOk: boolean;
	/** Expected and recognized names of every staff that is not read perfectly */
	details: string[];
}

/** Recognizes a loaded sheet and scores every staff of its ground truth */
export function scoreSheet(
	sheet: SheetTruth,
	loaded: { image: RgbaImage; factor: number },
	sensitivity: number,
): SheetScore {
	const result = recognizeSheetNotes(loaded.image, { clefMode: 'both', sensitivity });
	const total: StaffScore = { correct: 0, wrong: 0, missing: 0, extra: 0 };
	const details: string[] = [];
	for (const truth of sheet.staves) {
		const names = result.notes
			.filter(
				(note) =>
					note.staffIndex === truth.staff &&
					(truth.xMax === undefined || note.x / loaded.factor <= truth.xMax),
			)
			.map((note) => note.noteName);
		const score = scoreStaff(truth.notes, names);
		total.correct += score.correct;
		total.wrong += score.wrong;
		total.missing += score.missing;
		total.extra += score.extra;
		if (score.correct !== truth.notes.length || score.extra > 0) {
			details.push(`    staff ${truth.staff} expected: ${truth.notes.join(' ')}`);
			details.push(`    staff ${truth.staff} got:      ${names.join(' ')}`);
		}
	}
	return {
		total,
		expected: sheet.staves.reduce((sum, staff) => sum + staff.notes.length, 0),
		clefsOk: JSON.stringify(result.clefs) === JSON.stringify(sheet.clefs),
		details,
	};
}
