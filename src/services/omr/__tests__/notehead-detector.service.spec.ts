import { describe, expect, it } from 'vitest';
import {
	detectNoteheadsInStaff,
	recognizeSheetNotes,
	removeStaffLines,
} from '@/services/omr/notehead-detector.service';
import { StaffSystem } from '@/services/omr/omr.types';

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

			// Note 2: G4 at x = 170, y = 66 (2nd line, step 2 -> 'Соль' in treble)
			drawFilledEllipse(pixels, width, 170, 66, 6, 5);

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
