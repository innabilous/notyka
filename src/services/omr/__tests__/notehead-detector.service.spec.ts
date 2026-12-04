import { describe, expect, it } from 'vitest';
import {
	assignAccidentals,
	clefAt,
	DetectedAccidental,
	detectNoteheadsInStaff,
	recognizeSheetNotes,
	removeStaffLines,
} from '@/services/omr/notehead-detector.service';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { StaffSystem } from '@/services/omr/omr.types';
import { decodePng } from './png.test-utils';

function createBlankRgba(width: number, height: number): Uint8ClampedArray {
	const pixels = new Uint8ClampedArray(width * height * 4);
	pixels.fill(255);
	return pixels;
}

function drawLine(
	pixels: Uint8ClampedArray,
	width: number,
	y: number,
	xStart = 0,
	xEnd = width,
	thickness = 1,
): void {
	for (let ty = 0; ty < thickness; ty++) {
		const cy = y + ty;
		for (let x = xStart; x < xEnd; x++) {
			const idx = (cy * width + x) * 4;
			pixels[idx] = 0;
			pixels[idx + 1] = 0;
			pixels[idx + 2] = 0;
			pixels[idx + 3] = 255;
		}
	}
}

function drawFilledEllipse(
	pixels: Uint8ClampedArray,
	width: number,
	cx: number,
	cy: number,
	rx: number,
	ry: number,
): void {
	for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
		for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
			const dx = (x - cx) / rx;
			const dy = (y - cy) / ry;
			if (dx * dx + dy * dy <= 1.0) {
				const idx = (y * width + x) * 4;
				pixels[idx] = 0;
				pixels[idx + 1] = 0;
				pixels[idx + 2] = 0;
				pixels[idx + 3] = 255;
			}
		}
	}
}

/** A stem going up from the right edge of a head (rx = half width) */
function drawStemUp(
	pixels: Uint8ClampedArray,
	width: number,
	cx: number,
	cy: number,
	rx: number,
	length = 36,
): void {
	for (let y = cy - length; y <= cy; y++) {
		for (const x of [cx + rx - 1, cx + rx]) {
			const idx = (y * width + x) * 4;
			pixels[idx] = 0;
			pixels[idx + 1] = 0;
			pixels[idx + 2] = 0;
			pixels[idx + 3] = 255;
		}
	}
}

describe('notehead-detector.service', () => {
	const mockStaff: StaffSystem = {
		linesY: [30, 42, 54, 66, 78], // spacing = 12
		lineSpacing: 12,
		lineThickness: 1,
		xStart: 20,
		xEnd: 280,
		topY: 30,
		bottomY: 78,
	};

	describe('removeStaffLines', () => {
		it('removes isolated horizontal lines while keeping intersecting noteheads', () => {
			const width = 100;
			const height = 100;
			const binary = new Uint8Array(width * height);

			// Draw staff line at y = 50 across x = [10..90]
			for (let x = 10; x <= 90; x++) {
				binary[50 * width + x] = 1;
			}

			// Draw a thick vertical blob (notehead) at x = [45..55], y = [45..55]
			for (let y = 45; y <= 55; y++) {
				for (let x = 45; x <= 55; x++) {
					binary[y * width + x] = 1;
				}
			}

			const staves: StaffSystem[] = [
				{
					linesY: [30, 40, 50, 60, 70],
					lineSpacing: 10,
					lineThickness: 1,
					xStart: 10,
					xEnd: 90,
					topY: 30,
					bottomY: 70,
				},
			];

			const cleaned = removeStaffLines(binary, width, height, staves);

			// Isolated part of staff line (e.g. at x = 20) should be erased
			expect(cleaned[50 * width + 20]).toBe(0);

			// The blob at (50, 50) should be preserved
			expect(cleaned[50 * width + 50]).toBe(1);
		});
	});

	describe('detectNoteheadsInStaff', () => {
		it('joins a flat a thin binarization broke into its stem and belly', () => {
			const width = 300;
			const height = 150;
			const cleaned = new Uint8Array(width * height);
			// Stem of the flat (2 px, 29 px tall) and its belly 1 px to the right: the belly ends on B4 (y = 54) + half a spacing
			for (let y = 32; y <= 60; y++) {
				cleaned[y * width + 100] = 1;
				cleaned[y * width + 101] = 1;
			}
			for (let y = 48; y <= 60; y++) {
				for (let x = 103; x <= 108; x++) cleaned[y * width + x] = 1;
			}

			const accidentals: DetectedAccidental[] = [];
			detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0, {
				accidentalsOut: accidentals,
			});

			expect(accidentals).toEqual([expect.objectContaining({ accidental: '♭', staffStep: 4 })]);
		});

		it('detects a quarter notehead with stem on bottom line E4 (y=78)', () => {
			const width = 300;
			const height = 150;
			const cleaned = new Uint8Array(width * height);

			// Notehead at x = 120, y = 78 (bottom line, step 0 = E4 in treble)
			const noteRadiusX = 6;
			const noteRadiusY = 5;
			for (let y = 78 - noteRadiusY; y <= 78 + noteRadiusY; y++) {
				for (let x = 120 - noteRadiusX; x <= 120 + noteRadiusX; x++) {
					cleaned[y * width + x] = 1;
				}
			}
			// Stem pointing up on the right (x = 125, y from 40 to 78)
			for (let y = 40; y <= 78; y++) {
				cleaned[y * width + 125] = 1;
				cleaned[y * width + 126] = 1;
			}

			const noteheads = detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0);

			expect(noteheads).toHaveLength(1);
			expect(noteheads[0]?.x).toBe(120);
			expect(noteheads[0]?.staffStep).toBe(0);
		});

		it('detects beamed 8th notes joined by a horizontal beam', () => {
			const width = 300;
			const height = 150;
			const cleaned = new Uint8Array(width * height);

			// Note 1: at x=120, y=78 (step 0, radius 6x5)
			for (let y = 78 - 5; y <= 78 + 5; y++) {
				for (let x = 120 - 6; x <= 120 + 6; x++) {
					cleaned[y * width + x] = 1;
				}
			}
			// Stem 1: at x=125, from y=40 to y=78, thickness 2px
			for (let y = 40; y <= 78; y++) {
				cleaned[y * width + 125] = 1;
				cleaned[y * width + 126] = 1;
			}

			// Note 2: at x=160, y=66 (step 2, radius 6x5)
			for (let y = 66 - 5; y <= 66 + 5; y++) {
				for (let x = 160 - 6; x <= 160 + 6; x++) {
					cleaned[y * width + x] = 1;
				}
			}
			// Stem 2: at x=165, from y=40 to y=66, thickness 2px
			for (let y = 40; y <= 66; y++) {
				cleaned[y * width + 165] = 1;
				cleaned[y * width + 166] = 1;
			}

			// Beam joining them: from x=125 to x=166 at y=[38..40] (3px thick)
			for (let y = 38; y <= 40; y++) {
				for (let x = 125; x <= 166; x++) {
					cleaned[y * width + x] = 1;
				}
			}

			const noteheads = detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0);

			expect(noteheads).toHaveLength(2);
			expect(noteheads[0]?.staffStep).toBe(0);
			expect(noteheads[1]?.staffStep).toBe(2);
		});

		it('ignores 16th note fractional beam stub without creating a fake note', () => {
			const width = 300;
			const height = 150;
			const cleaned = new Uint8Array(width * height);

			// Note 1 (dotted 8th): at x=120, y=78 (step 0)
			for (let y = 78 - 5; y <= 78 + 5; y++) {
				for (let x = 120 - 6; x <= 120 + 6; x++) {
					cleaned[y * width + x] = 1;
				}
			}
			for (let y = 40; y <= 78; y++) {
				cleaned[y * width + 125] = 1;
			}

			// Note 2 (16th): at x=160, y=78 (step 0)
			for (let y = 78 - 5; y <= 78 + 5; y++) {
				for (let x = 160 - 6; x <= 160 + 6; x++) {
					cleaned[y * width + x] = 1;
				}
			}
			for (let y = 40; y <= 78; y++) {
				cleaned[y * width + 165] = 1;
			}

			// Primary beam (y=38..40) across both notes
			for (let y = 38; y <= 40; y++) {
				for (let x = 125; x <= 165; x++) {
					cleaned[y * width + x] = 1;
				}
			}

			// Fractional beam stub (хвостик) for 16th note: at y=[44..46], x=[155..165]
			for (let y = 44; y <= 46; y++) {
				for (let x = 155; x <= 165; x++) {
					cleaned[y * width + x] = 1;
				}
			}

			const noteheads = detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0);

			// Exactly 2 noteheads detected, NOT 3 (fractional beam must not produce a fake note)
			expect(noteheads).toHaveLength(2);
			expect(noteheads[0]?.staffStep).toBe(0);
			expect(noteheads[1]?.staffStep).toBe(0);
		});

		it('rejects accidental flat symbols with stem up on the left', () => {
			const width = 300;
			const height = 150;
			const cleaned = new Uint8Array(width * height);

			// Flat symbol on line 3 (y=54) at x=120:
			// Belly at bottom: x=[120..126], y=[50..58]
			for (let y = 50; y <= 58; y++) {
				for (let x = 120; x <= 126; x++) {
					if (y === 50 || y === 58 || x === 120 || x === 126) {
						cleaned[y * width + x] = 1;
					}
				}
			}
			// Vertical stem going up on the left: x=120, y=[32..58]
			for (let y = 32; y <= 58; y++) {
				cleaned[y * width + 120] = 1;
			}

			const noteheads = detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0);

			// Flat must be rejected!
			expect(noteheads).toHaveLength(0);
		});

		function blank(): { width: number; height: number; cleaned: Uint8Array } {
			const width = 300;
			const height = 150;
			return { width, height, cleaned: new Uint8Array(width * height) };
		}

		function fillRect(
			m: Uint8Array,
			w: number,
			x0: number,
			y0: number,
			x1: number,
			y1: number,
		): void {
			for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * w + x] = 1;
		}

		it('rejects a solid head-sized block without a stem (rest, digit)', () => {
			const { width, height, cleaned } = blank();
			fillRect(cleaned, width, 114, 50, 126, 58);
			expect(detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0)).toHaveLength(0);
		});

		it('rejects a head with a stem shorter than a real one (sharp, natural, digit 4)', () => {
			const { width, height, cleaned } = blank();
			fillRect(cleaned, width, 114, 50, 126, 58);
			fillRect(cleaned, width, 125, 40, 126, 58);
			expect(detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0)).toHaveLength(0);
		});

		it('accepts a stem going down from the left edge', () => {
			const { width, height, cleaned } = blank();
			fillRect(cleaned, width, 114, 49, 126, 59);
			fillRect(cleaned, width, 114, 54, 115, 95);
			const heads = detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0);
			expect(heads).toHaveLength(1);
			expect(heads[0]?.staffStep).toBe(4);
		});

		it('accepts a hollow whole note without a stem and marks it hollow', () => {
			const { width, height, cleaned } = blank();
			// A ring 21 x 11 around y = 60 (space between lines 54 and 66)
			for (let y = 55; y <= 65; y++) {
				for (let x = 110; x <= 130; x++) {
					const dx = (x - 120) / 10;
					const dy = (y - 60) / 5;
					const r = dx * dx + dy * dy;
					if (r <= 1 && r >= 0.45) cleaned[y * width + x] = 1;
				}
			}
			const heads = detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0);
			expect(heads).toHaveLength(1);
			expect(heads[0]?.isFilled).toBe(false);
			expect(heads[0]?.staffStep).toBe(3);
		});

		it('rejects a hollow ring that is too narrow for a whole note (flat belly)', () => {
			const { width, height, cleaned } = blank();
			for (let y = 55; y <= 65; y++) {
				for (let x = 114; x <= 126; x++) {
					if (y === 55 || y === 65 || x === 114 || x === 126) cleaned[y * width + x] = 1;
				}
			}
			expect(detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0)).toHaveLength(0);
		});

		it('finds a half note whose ring is broken, from its stem', () => {
			const { width, height, cleaned } = blank();
			// Ring around (120, 60) with its lower left quarter missing, and a stem up on the right
			for (let y = 54; y <= 66; y++) {
				for (let x = 111; x <= 129; x++) {
					const dx = (x - 120) / 9;
					const dy = (y - 60) / 6;
					const r = dx * dx + dy * dy;
					const brokenQuarter = x < 118 && y > 61;
					if (r <= 1 && r >= 0.4 && !brokenQuarter) cleaned[y * width + x] = 1;
				}
			}
			fillRect(cleaned, width, 128, 22, 129, 60);
			const heads = detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0);
			expect(heads).toHaveLength(1);
			expect(heads[0]?.staffStep).toBe(3);
			expect(heads[0]?.isFilled).toBe(false);
		});

		it('does not take a barline for a stem', () => {
			const { width, height, cleaned } = blank();
			fillRect(cleaned, width, 150, 30, 151, 78);
			expect(detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0)).toHaveLength(0);
		});

		it('keeps a rhythm dot from widening the head', () => {
			const { width, height, cleaned } = blank();
			fillRect(cleaned, width, 114, 73, 126, 83);
			fillRect(cleaned, width, 125, 40, 126, 78);
			fillRect(cleaned, width, 130, 70, 132, 72);
			const heads = detectNoteheadsInStaff(cleaned, width, height, mockStaff, 0);
			expect(heads).toHaveLength(1);
			expect(heads[0]?.x).toBe(120);
		});
	});

	describe('recognizeSheetNotes end-to-end', () => {
		it('recognizes notes on synthetic sheet music', () => {
			const width = 320;
			const height = 150;
			const pixels = createBlankRgba(width, height);

			// 1. Draw 5 staff lines at Y = [30, 42, 54, 66, 78] (spacing 12)
			for (const y of [30, 42, 54, 66, 78]) {
				drawLine(pixels, width, y, 20, 300, 1);
			}

			// 2. Draw 2 notes:
			// Note 1: E4 at x = 120, y = 78 (bottom line, step 0 -> 'Мі' in treble)
			drawFilledEllipse(pixels, width, 120, 78, 6, 5);
			drawStemUp(pixels, width, 120, 78, 6);

			// Note 2: G4 at x = 170, y = 66 (2nd line, step 2 -> 'Соль' in treble)
			drawFilledEllipse(pixels, width, 170, 66, 6, 5);
			drawStemUp(pixels, width, 170, 66, 6);

			const result = recognizeSheetNotes(
				{ data: pixels, width, height },
				{
					clefMode: 'treble',
					notationSystem: 'solfege-uk',
					placement: 'below-note',
				},
			);

			expect(result.staves).toHaveLength(1);
			expect(result.notes.length).toBeGreaterThanOrEqual(2);

			const note1 = result.notes[0];
			const note2 = result.notes[1];

			expect(note1?.noteName).toBe('Мі');
			expect(note1?.staffStep).toBe(0);

			expect(note2?.noteName).toBe('Соль');
			expect(note2?.staffStep).toBe(2);
		});

		it('creates visual horizontal rulers when placement is below-staff', () => {
			const width = 320;
			const height = 150;
			const pixels = createBlankRgba(width, height);

			for (const y of [30, 42, 54, 66, 78]) {
				drawLine(pixels, width, y, 20, 300, 1);
			}
			drawFilledEllipse(pixels, width, 130, 78, 6, 5);
			drawStemUp(pixels, width, 130, 78, 6);

			const result = recognizeSheetNotes(
				{ data: pixels, width, height },
				{
					clefMode: 'treble',
					notationSystem: 'solfege-uk',
					placement: 'below-staff',
				},
			);

			expect(result.rulers).toBeDefined();
			expect(result.rulers).toHaveLength(1);
			expect(result.rulers?.[0]?.y).toBeGreaterThan(78);
			expect(result.notes[0]?.stampY).toBe(result.rulers?.[0]?.y);
		});
	});
});

function loadFixture(name: string) {
	return decodePng(readFileSync(path.join(__dirname, 'fixtures', name)));
}

function namesByStaff(
	result: { notes: { staffIndex: number; noteName: string }[] },
	staff: number,
): string[] {
	return result.notes.filter((note) => note.staffIndex === staff).map((note) => note.noteName);
}

describe('recognizeSheetNotes on Happy Birthday (trumpet in B flat, 3/4)', () => {
	it('finds no bass staves in a treble-only sheet', () => {
		const result = recognizeSheetNotes(loadFixture('happy-birthday.png'), { clefMode: 'bass' });
		expect(result.clefs).toEqual(['treble', 'treble', 'treble']);
		expect(result.notes).toHaveLength(0);
	});

	//! Половинні ноти й розмір 3/4 раніше залежали від чутливості — тест проходить по всьому діапазону слайдера
	it.each([0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8])(
		'names every note, with the key flat, and nothing else at sensitivity %s',
		(sensitivity) => {
			const result = recognizeSheetNotes(loadFixture('happy-birthday.png'), {
				clefMode: 'treble',
				notationSystem: 'solfege-uk',
				placement: 'below-note',
				sensitivity,
			});

			expect(result.staves).toHaveLength(3);
			expect(namesByStaff(result, 0)).toEqual(['До', 'До', 'Ре', 'До', 'Фа', 'Мі', 'До', 'До']);
			expect(namesByStaff(result, 1)).toEqual([
				'Ре',
				'До',
				'Соль',
				'Фа',
				'До',
				'До',
				'До',
				'Ля',
				'Фа',
			]);
			expect(namesByStaff(result, 2)).toEqual([
				'Мі',
				'Ре',
				'Сі♭',
				'Сі♭',
				'Ля',
				'Фа',
				'Соль',
				'Фа',
			]);
			expect(
				result.keySignatures?.every((key) => key.accidental === '♭' && key.count === 1),
			).toBe(true);
		},
	);
});

describe('recognizeSheetNotes on Nich yaka misiachna (piano, grand staff)', () => {
	const result = recognizeSheetNotes(loadFixture('nich-yaka-misiachna.png'), {
		clefMode: 'both',
		notationSystem: 'solfege-uk',
		placement: 'below-note',
		sensitivity: 0.5,
	});

	it('detects the clef of every staff: treble above, bass below', () => {
		expect(result.clefs).toEqual([
			'treble',
			'bass',
			'treble',
			'bass',
			'treble',
			'bass',
			'treble',
			'bass',
		]);
	});

	//! Кнопки ключа вибирають, які стани підписувати, а не як читати всі стани
	it.each<{ clefMode: 'treble' | 'bass'; staves: number[] }>([
		{ clefMode: 'treble', staves: [0, 2, 4, 6] },
		{ clefMode: 'bass', staves: [1, 3, 5, 7] },
	])('annotates only the $clefMode staves when asked', ({ clefMode, staves }) => {
		const only = recognizeSheetNotes(loadFixture('nich-yaka-misiachna.png'), {
			clefMode,
			notationSystem: 'solfege-uk',
			placement: 'below-note',
			sensitivity: 0.5,
		});
		const annotated = [...new Set(only.notes.map((note) => note.staffIndex))];
		expect(annotated.length).toBeGreaterThan(0);
		expect(annotated.every((staff) => staves.includes(staff))).toBe(true);
	});

	it('writes the notes of a chord in a column on extra rulers below the staff', () => {
		const onRulers = recognizeSheetNotes(loadFixture('nich-yaka-misiachna.png'), {
			clefMode: 'both',
			notationSystem: 'solfege-uk',
			placement: 'below-staff',
			sensitivity: 0.5,
		});
		const columns = new Map<string, number[]>();
		for (const note of onRulers.notes) {
			const key = `${note.staffIndex}:${note.stampX}`;
			columns.set(key, [...(columns.get(key) ?? []), note.stampY]);
		}
		// Every label of a chord stands on its own line, never one on top of another
		for (const ys of columns.values()) expect(new Set(ys).size).toBe(ys.length);
		const rulerYs = new Set(onRulers.rulers?.map((ruler) => ruler.y));
		expect(onRulers.notes.every((note) => rulerYs.has(note.stampY))).toBe(true);
		expect([...columns.values()].some((ys) => ys.length > 1)).toBe(true);
	});

	it('finds the eight staves and no key signature (a sharp before a chord is not one)', () => {
		expect(result.staves).toHaveLength(8);
		expect(result.keySignatures?.every((key) => key.accidental === null)).toBe(true);
	});

	it('names the first treble staff, with a sharp written in the bar', () => {
		expect(namesByStaff(result, 0)).toEqual([
			'Мі',
			'Ре',
			'До',
			'До',
			'Сі',
			'Ля',
			'Сі',
			'Сі',
			'Сі',
			'Сі',
			'Соль♯',
			'Мі',
		]);
	});

	it('names the third treble staff and leaves the 3/4 out', () => {
		expect(namesByStaff(result, 4)).toEqual([
			'До',
			'До',
			'До',
			'До',
			'Сі',
			'Ля',
			'Ре',
			'Ре',
			'Ре',
			'Ре',
			'Мі',
			'Фа',
		]);
	});
});

describe('assignAccidentals', () => {
	const head = (x: number, staffStep: number) => ({
		x,
		y: 0,
		width: 12,
		height: 10,
		staffStep,
		staffIndex: 0,
		isFilled: true,
	});

	it('gives a sign to the nearest head right after it on the same step', () => {
		const near = head(130, 3);
		const far = head(150, 3);
		const result = assignAccidentals(
			[far, near],
			[{ x: 118, staffStep: 3, accidental: '♯' }],
			12,
		);
		expect(result.get(near)).toBe('♯');
		expect(result.has(far)).toBe(false);
	});

	it('accepts a neighbouring step (the sign centre is measured roughly)', () => {
		const note = head(130, 4);
		expect(
			assignAccidentals([note], [{ x: 118, staffStep: 3, accidental: '♭' }], 12).get(note),
		).toBe('♭');
	});

	it('ignores heads to the left, far away or on another step (key signature signs)', () => {
		const left = head(100, 3);
		const farAway = head(160, 3);
		const otherStep = head(125, 7);
		const result = assignAccidentals(
			[left, farAway, otherStep],
			[{ x: 118, staffStep: 3, accidental: '♯' }],
			12,
		);
		expect(result.size).toBe(0);
	});

	it('keeps a natural sign as an empty accidental', () => {
		const note = head(130, 3);
		expect(
			assignAccidentals([note], [{ x: 118, staffStep: 3, accidental: '' }], 12).get(note),
		).toBe('');
	});
});

describe('recognizeSheetNotes on Shchedryk (piano, about 5 px between lines)', () => {
	// A small scan is enlarged inside the recognition; the coordinates come back in the original pixels
	const image = loadFixture('shchedryk.png');
	const result = recognizeSheetNotes(image, {
		clefMode: 'both',
		notationSystem: 'solfege-uk',
		sensitivity: 0.5,
	});

	it('detects every clef, including the second system that starts with two treble clefs', () => {
		expect(result.clefs).toEqual([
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
		]);
	});

	//! Ключ може змінитися посеред рядка: нижній рядок першої системи переходить на скрипковий, другої — на басовий
	it('finds the clef changes inside the staves and nowhere else', () => {
		expect(result.clefChanges?.map((changes) => changes.map((change) => change.clef))).toEqual([
			[],
			['treble'],
			[],
			['bass'],
			[],
			[],
			[],
			[],
			[],
			[],
			[],
			[],
		]);
	});

	it('reads the notes after a clef change in the new clef', () => {
		const lower = result.notes.filter((note) => note.staffIndex === 1);
		expect(lower.map((note) => note.noteName)).toEqual(['Соль', 'Фа', 'Мі♭']);
		expect(lower.every((note) => note.clef === 'treble')).toBe(true);
		const second = result.notes.filter((note) => note.staffIndex === 3);
		expect(second[0]).toMatchObject({ noteName: 'Ре', clef: 'treble' });
		expect(second.slice(1).every((note) => note.clef === 'bass')).toBe(true);
	});

	it('chooses notes by the clef they are read in, not by the staff', () => {
		const trebleOnly = recognizeSheetNotes(image, { clefMode: 'treble', sensitivity: 0.5 });
		const bassOnly = recognizeSheetNotes(image, { clefMode: 'bass', sensitivity: 0.5 });
		expect(trebleOnly.notes.every((note) => note.clef === 'treble')).toBe(true);
		expect(bassOnly.notes.every((note) => note.clef === 'bass')).toBe(true);
		expect(trebleOnly.notes.some((note) => note.staffIndex === 1)).toBe(true);
		expect(bassOnly.notes.some((note) => note.staffIndex === 3)).toBe(true);
	});

	it('finds the two flats of the key', () => {
		expect(result.keySignatures?.every((key) => key.accidental === '♭' && key.count === 2)).toBe(
			true,
		);
	});

	it('returns coordinates inside the original image', () => {
		expect(result.notes.length).toBeGreaterThan(100);
		for (const note of result.notes) {
			expect(note.x).toBeLessThan(image.width);
			expect(note.y).toBeLessThan(image.height);
		}
	});

	//! Сі♭ з акцентом на першій долі такту раніше «ділилась» на акорд До / Ля через штиль, що лишався при голівці.
	//! Сам акцент «>» над нотою поки знаходиться як нота (задача 168), тому тут береться лише висота до До
	it('reads the first bar of the melody as B flat, A, B flat, G', () => {
		const firstBar = result.notes.filter(
			(note) => note.staffIndex === 0 && note.x >= 69 && note.x <= 125 && note.staffStep <= 5,
		);
		expect(firstBar.map((note) => note.noteName)).toEqual(['Сі♭', 'Ля', 'Сі♭', 'Соль']);
	});
});

describe('clefAt', () => {
	const changes = [
		{ xStart: 100, xEnd: 120, clef: 'treble' as const },
		{ xStart: 300, xEnd: 320, clef: 'bass' as const },
	];

	it('keeps the starting clef before the first change', () => {
		expect(clefAt(50, 'bass', changes)).toBe('bass');
	});

	it('switches after each change sign', () => {
		expect(clefAt(200, 'bass', changes)).toBe('treble');
		expect(clefAt(400, 'bass', changes)).toBe('bass');
	});

	it('does not switch inside the sign itself', () => {
		expect(clefAt(110, 'bass', changes)).toBe('bass');
	});
});
