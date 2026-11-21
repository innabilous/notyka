import { DEFAULT_NOTE_NAMING_SYSTEM } from '@/constants/stamps.constants';
import { createId } from '@/helpers/id.helpers';
import {
	keySignatureStep,
	resolveStaffStepFromY,
	staffStepToNoteName,
	unifyKeySignatures,
} from '@/helpers/omr-pitch.helpers';
import { RulerItem } from '@/types/editor.types';
import {
	DetectedNotehead,
	KeySignature,
	OmrClefMode,
	OmrClefType,
	OmrRecognizeOptions,
	RecognizedNote,
	RecognizedSheetResult,
	StaffSystem,
} from './omr.types';
import { binarizeImageData, detectStaffSystems } from './staff-detector.service';

/**
 * Removes thin horizontal staff lines while preserving intersecting noteheads and stems.
 */
export function removeStaffLines(
	binary: Uint8Array,
	width: number,
	height: number,
	staves: readonly StaffSystem[],
): Uint8Array {
	const cleaned = new Uint8Array(binary);

	for (const staff of staves) {
		const maxRun = Math.max(1, Math.round(staff.lineThickness + 0.8));
		const xStart = Math.max(0, staff.xStart - 5);
		const xEnd = Math.min(width - 1, staff.xEnd + 5);

		for (const lineY of staff.linesY) {
			for (let x = xStart; x <= xEnd; x++) {
				const idx = lineY * width + x;
				if (binary[idx] !== 1) continue;

				// Count vertical run of dark pixels through this line point
				let up = 0;
				while (lineY - up - 1 >= 0 && binary[(lineY - up - 1) * width + x] === 1) {
					up++;
				}
				let down = 0;
				while (lineY + down + 1 < height && binary[(lineY + down + 1) * width + x] === 1) {
					down++;
				}

				const runLength = 1 + up + down;

				// If run length is small, it's just the staff line -> erase it
				if (runLength <= maxRun) {
					for (let y = lineY - up; y <= lineY + down; y++) {
						cleaned[y * width + x] = 0;
					}
				}
			}
		}
	}

	return cleaned;
}

// Skip only the clef at the staff start (about 3.5 spacings wide); key and time signatures are rejected by the stem check
const HEADER_CLEF_SPACINGS = 3.9;
// A stem reaches at least this far from the head centre (a real one is about 3 spacings)
const MIN_STEM_SPACINGS = 1.8;

/** Fills enclosed background areas up to `maxArea` pixels, so hollow heads become solid */
function fillSmallHoles(mask: Uint8Array, w: number, h: number, maxArea: number): Uint8Array {
	const out = new Uint8Array(mask);
	const seen = new Uint8Array(w * h);
	const queue = new Int32Array(w * h);

	for (let start = 0; start < w * h; start++) {
		if (mask[start] === 1 || seen[start] === 1) continue;
		let head = 0;
		let tail = 0;
		queue[tail++] = start;
		seen[start] = 1;
		let touchesBorder = false;

		while (head < tail) {
			const index = queue[head++] ?? 0;
			const x = index % w;
			const y = (index - x) / w;
			if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesBorder = true;
			const neighbours = [
				x > 0 ? index - 1 : -1,
				x < w - 1 ? index + 1 : -1,
				y > 0 ? index - w : -1,
				y < h - 1 ? index + w : -1,
			];
			for (const n of neighbours) {
				if (n < 0 || mask[n] === 1 || seen[n] === 1) continue;
				seen[n] = 1;
				queue[tail++] = n;
			}
		}

		if (!touchesBorder && tail <= maxArea) {
			for (let i = 0; i < tail; i++) out[queue[i] ?? 0] = 1;
		}
	}
	return out;
}

/** Summed-area table with one row and column of padding */
function integral(mask: Uint8Array, w: number, h: number): Int32Array {
	const table = new Int32Array((w + 1) * (h + 1));
	for (let y = 0; y < h; y++) {
		let row = 0;
		for (let x = 0; x < w; x++) {
			row += mask[y * w + x] ?? 0;
			table[(y + 1) * (w + 1) + x + 1] = (table[y * (w + 1) + x + 1] ?? 0) + row;
		}
	}
	return table;
}

function windowSum(
	table: Int32Array,
	w: number,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
): number {
	const stride = w + 1;
	return (
		(table[(y1 + 1) * stride + x1 + 1] ?? 0) -
		(table[y0 * stride + x1 + 1] ?? 0) -
		(table[(y1 + 1) * stride + x0] ?? 0) +
		(table[y0 * stride + x0] ?? 0)
	);
}

/** A pixel survives when the whole `ww × wh` window around it is ink */
function erode(mask: Uint8Array, w: number, h: number, ww: number, wh: number): Uint8Array {
	const out = new Uint8Array(w * h);
	const table = integral(mask, w, h);
	const left = Math.floor((ww - 1) / 2);
	const top = Math.floor((wh - 1) / 2);
	const area = ww * wh;
	for (let y = top; y + (wh - 1 - top) < h; y++) {
		for (let x = left; x + (ww - 1 - left) < w; x++) {
			if (windowSum(table, w, x - left, y - top, x + ww - 1 - left, y + wh - 1 - top) === area) {
				out[y * w + x] = 1;
			}
		}
	}
	return out;
}

/** The inverse of `erode` with the same window: grows every surviving pixel back to the window */
function dilate(mask: Uint8Array, w: number, h: number, ww: number, wh: number): Uint8Array {
	const out = new Uint8Array(w * h);
	const table = integral(mask, w, h);
	const left = Math.floor((ww - 1) / 2);
	const top = Math.floor((wh - 1) / 2);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			// Mirror of the erosion window, so opening restores the original shape
			const x0 = Math.max(0, x - (ww - 1 - left));
			const y0 = Math.max(0, y - (wh - 1 - top));
			const x1 = Math.min(w - 1, x + left);
			const y1 = Math.min(h - 1, y + top);
			if (windowSum(table, w, x0, y0, x1, y1) > 0) out[y * w + x] = 1;
		}
	}
	return out;
}

interface Component {
	indices: number[];
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
	sumX: number;
	sumY: number;
}

function labelComponents(mask: Uint8Array, w: number, h: number): Component[] {
	const seen = new Uint8Array(w * h);
	const queue = new Int32Array(w * h);
	const components: Component[] = [];

	for (let start = 0; start < w * h; start++) {
		if (mask[start] !== 1 || seen[start] === 1) continue;
		let head = 0;
		let tail = 0;
		queue[tail++] = start;
		seen[start] = 1;
		const comp: Component = { indices: [], minX: w, maxX: 0, minY: h, maxY: 0, sumX: 0, sumY: 0 };

		while (head < tail) {
			const index = queue[head++] ?? 0;
			const x = index % w;
			const y = (index - x) / w;
			comp.indices.push(index);
			comp.sumX += x;
			comp.sumY += y;
			if (x < comp.minX) comp.minX = x;
			if (x > comp.maxX) comp.maxX = x;
			if (y < comp.minY) comp.minY = y;
			if (y > comp.maxY) comp.maxY = y;
			const neighbours = [
				x > 0 ? index - 1 : -1,
				x < w - 1 ? index + 1 : -1,
				y > 0 ? index - w : -1,
				y < h - 1 ? index + w : -1,
			];
			for (const n of neighbours) {
				if (n < 0 || mask[n] !== 1 || seen[n] === 1) continue;
				seen[n] = 1;
				queue[tail++] = n;
			}
		}
		components.push(comp);
	}
	return components;
}

/**
 * A tall head-wide shape is a chord: heads a third apart are one line spacing apart, so the shape is split
 * into round(height / spacing) heads. It needs a stem like a single head (up from the lowest head on the
 * right, or down from the highest on the left), unless the heads are hollow whole notes.
 */
function splitChord(
	comp: Component,
	original: Uint8Array,
	symbolHeight: Float32Array,
	binary: Uint8Array,
	width: number,
	height: number,
	rw: number,
	xMin: number,
	yMin: number,
	staff: StaffSystem,
	staffIndex: number,
): DetectedNotehead[] {
	const s = staff.lineSpacing;
	const w = comp.maxX - comp.minX + 1;
	const h = comp.maxY - comp.minY + 1;

	let inkCount = 0;
	let inkX = 0;
	let tallestSymbol = 0;
	for (const index of comp.indices) {
		if (original[index] !== 1) continue;
		inkCount++;
		inkX += index % rw;
		tallestSymbol = Math.max(tallestSymbol, symbolHeight[index] ?? 0);
	}
	if (inkCount === 0 || tallestSymbol > s * 5.5) return [];
	const isFilled = inkCount / comp.indices.length > 0.75;

	const count = Math.max(2, Math.round(h / s));
	const headHeight = Math.max(s * 0.6, h - (count - 1) * s);
	const centres = Array.from(
		{ length: count },
		(_, i) => comp.minY + yMin + headHeight / 2 + i * ((h - headHeight) / (count - 1)),
	);
	const lowest = centres[centres.length - 1] ?? comp.maxY + yMin;
	const highest = centres[0] ?? comp.minY + yMin;
	//! Штиль акорду виходить за межі акорду щонайменше на 2 проміжки; у розміру 3/4 (дві цифри одна над одною) — ні
	const beyond = s * 2;
	const hasStem =
		stemLength(binary, width, height, comp.maxX + xMin, lowest, -1, s) >=
			lowest - (comp.minY + yMin) + beyond ||
		stemLength(binary, width, height, comp.minX + xMin, highest, 1, s) >=
			comp.maxY + yMin - highest + beyond;
	//! Акорд без штиля (з цілих нот) не приймаємо: так само виглядають цифри розміру 3/4, а такі акорди рідкісні
	if (!hasStem) return [];
	if (
		continuesSideways(
			original,
			rw,
			comp.minX,
			comp.minY,
			comp.maxY,
			-1,
			s,
			staff.lineThickness,
		) ||
		continuesSideways(original, rw, comp.maxX, comp.minY, comp.maxY, 1, s, staff.lineThickness)
	) {
		return [];
	}

	const x = Math.round(inkX / inkCount + xMin);
	return centres
		.map((cy) => ({ cy, step: resolveStaffStepFromY(cy, staff) }))
		.filter(({ step }) => step >= -8 && step <= 16)
		.map(({ cy, step }) => ({
			x,
			y: Math.round(cy),
			width: w,
			height: Math.round(headHeight),
			staffStep: step,
			staffIndex,
			isFilled,
		}));
}

/** An accidental written before a note inside a bar */
export interface DetectedAccidental {
	/** Right edge on the image: the note it belongs to stands just to the right */
	x: number;
	staffStep: number;
	/** '' is a natural sign: it cancels the key signature for its note */
	accidental: '♭' | '♯' | '';
}

/**
 * Accidental signs in the staff area, as region pixel indices plus what they are: a flat is one vertical
 * stroke with a belly below, a sharp two strokes of about the same height, a natural two strokes shifted
 * (the left one higher). They are removed before the head search: a sharp right before a head merged with
 * it and moved its centre.
 */
function findAccidentals(
	mask: Uint8Array,
	rw: number,
	rh: number,
	xMin: number,
	yMin: number,
	staff: StaffSystem,
): { pixels: number[]; accidentals: DetectedAccidental[] } {
	const s = staff.lineSpacing;
	const pixels: number[] = [];
	const accidentals: DetectedAccidental[] = [];

	for (const symbol of labelComponents(mask, rw, rh)) {
		const w = symbol.maxX - symbol.minX + 1;
		const h = symbol.maxY - symbol.minY + 1;
		if (h < s * 1.6 || h > s * 3.3 || w < s * 0.45 || w > s * 1.25) continue;

		const inSymbol = new Set(symbol.indices);
		// Vertical strokes: column groups with a run of at least 1.2 spacings, with their vertical extent
		const strokes: { top: number; bottom: number }[] = [];
		let current: { top: number; bottom: number } | null = null;
		for (let x = symbol.minX; x <= symbol.maxX; x++) {
			let run = 0;
			let best = 0;
			let bestEnd = 0;
			for (let y = symbol.minY; y <= symbol.maxY; y++) {
				run = inSymbol.has(y * rw + x) ? run + 1 : 0;
				if (run > best) {
					best = run;
					bestEnd = y;
				}
			}
			if (best >= s * 1.2) {
				const extent = { top: bestEnd - best + 1, bottom: bestEnd };
				if (current) {
					current.top = Math.min(current.top, extent.top);
					current.bottom = Math.max(current.bottom, extent.bottom);
				} else {
					current = extent;
					strokes.push(current);
				}
			} else {
				current = null;
			}
		}

		let lower = 0;
		const midY = (symbol.minY + symbol.maxY) / 2;
		for (const index of symbol.indices) if (Math.floor(index / rw) > midY) lower++;
		const bellyBelow = lower > symbol.indices.length / 2;

		let accidental: DetectedAccidental['accidental'] | null = null;
		let centreY = (symbol.minY + symbol.maxY) / 2;
		const [first, second] = strokes;
		if (strokes.length === 1 && bellyBelow) {
			accidental = '♭';
			centreY = symbol.maxY - s * 0.5;
		} else if (strokes.length === 2 && first && second) {
			const shifted = first.top < second.top - s * 0.5 && first.bottom < second.bottom - s * 0.5;
			accidental = shifted ? '' : '♯';
		}
		if (accidental === null) continue;

		pixels.push(...symbol.indices);
		accidentals.push({
			x: symbol.maxX + xMin,
			staffStep: resolveStaffStepFromY(centreY + yMin, staff),
			accidental,
		});
	}
	return { pixels, accidentals };
}

/**
 * Accidentals written in the bars: each one belongs to the nearest head right after it (within 2.5
 * spacings) on the same or a neighbouring step. Signs of the key signature have no head right after them.
 */
export function assignAccidentals(
	heads: readonly DetectedNotehead[],
	accidentals: readonly DetectedAccidental[],
	spacing: number,
): Map<DetectedNotehead, DetectedAccidental['accidental']> {
	const result = new Map<DetectedNotehead, DetectedAccidental['accidental']>();
	for (const sign of accidentals) {
		let best: DetectedNotehead | null = null;
		let bestScore = Infinity;
		for (const head of heads) {
			const dx = head.x - sign.x;
			const dStep = Math.abs(head.staffStep - sign.staffStep);
			if (dx <= 0 || dx > spacing * 2.5 || dStep > 1) continue;
			const score = dx + dStep * spacing;
			if (score < bestScore) {
				bestScore = score;
				best = head;
			}
		}
		if (best && !result.has(best)) result.set(best, sign.accidental);
	}
	return result;
}

/**
 * Pixels (region indices) of time signature digits near the start of the staff: a symbol 0.8-2.4 spacings
 * wide that spans exactly the whole staff (digits touching) or its upper or lower half (one digit).
 */
function findTimeSignature(
	mask: Uint8Array,
	rw: number,
	rh: number,
	xMin: number,
	yMin: number,
	staff: StaffSystem,
): number[] {
	const s = staff.lineSpacing;
	const middle = (staff.topY + staff.bottomY) / 2;
	const near = (a: number, b: number) => Math.abs(a - b) <= s * 0.45;
	const pixels: number[] = [];

	for (const symbol of labelComponents(mask, rw, rh)) {
		if (symbol.minX > s * 10) continue;
		const w = symbol.maxX - symbol.minX + 1;
		if (w < s * 0.8 || w > s * 2.4) continue;
		const top = symbol.minY + yMin;
		const bottom = symbol.maxY + yMin;
		const whole = near(top, staff.topY) && near(bottom, staff.bottomY);
		const upper = near(top, staff.topY) && near(bottom, middle);
		const lower = near(top, middle) && near(bottom, staff.bottomY);
		if (whole || upper || lower) pixels.push(...symbol.indices);
	}
	return pixels;
}

/** Mean position of the ink inside a box: the centre of a head even when its ring is broken on one side */
function inkCentre(
	mask: Uint8Array,
	w: number,
	h: number,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
): { x: number; y: number } | null {
	let count = 0;
	let sumX = 0;
	let sumY = 0;
	for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
		for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
			if (mask[y * w + x] !== 1) continue;
			count++;
			sumX += x;
			sumY += y;
		}
	}
	return count > 0 ? { x: sumX / count, y: sumY / count } : null;
}

/**
 * True when ink keeps going sideways from the head edge as a band at least ~0.4 spacing thick in most
 * columns (a beam). Ledger lines and stems are thinner or narrower, so a real head passes.
 */
function continuesSideways(
	mask: Uint8Array,
	w: number,
	edgeX: number,
	minY: number,
	maxY: number,
	direction: -1 | 1,
	spacing: number,
	lineThickness: number,
): boolean {
	// Thicker than a leftover piece of a staff or ledger line
	const minThickness = Math.max(3, Math.round(spacing * 0.4), Math.round(lineThickness * 2) + 1);
	const columns = Math.max(3, Math.round(spacing * 0.5));
	let thick = 0;
	let checked = 0;
	for (let i = 2; i < 2 + columns; i++) {
		const x = edgeX + direction * i;
		if (x < 0 || x >= w) break;
		checked++;
		let run = 0;
		let best = 0;
		for (let y = minY; y <= maxY; y++) {
			run = mask[y * w + x] === 1 ? run + 1 : 0;
			if (run > best) best = run;
		}
		if (best >= minThickness) thick++;
	}
	return checked > 0 && thick >= checked * 0.6;
}

/**
 * Length of the longest vertical stroke that starts at the head centre height next to `edgeX` and goes
 * in `direction` (-1 = up, 1 = down). Gaps of up to 2 px (anti-aliasing, removed lines) are bridged.
 */
function stemLength(
	binary: Uint8Array,
	width: number,
	height: number,
	edgeX: number,
	centerY: number,
	direction: -1 | 1,
	spacing: number,
): number {
	const reach = Math.max(2, Math.round(spacing * 0.25));
	const startY = Math.round(centerY);
	let best = 0;
	for (let x = Math.max(0, edgeX - reach); x <= Math.min(width - 1, edgeX + reach); x++) {
		let y = startY;
		let lastInk = startY;
		let gap = 0;
		while (y >= 0 && y < height && gap <= 2) {
			if (binary[y * width + x] === 1) {
				lastInk = y;
				gap = 0;
			} else {
				gap++;
			}
			y += direction;
		}
		best = Math.max(best, Math.abs(lastInk - startY));
	}
	return best;
}

interface Stem {
	x: number;
	top: number;
	bottom: number;
}

/**
 * Long thin vertical strokes in the staff area: stems, and barlines, which are dropped (they run
 * exactly from the top to the bottom staff line).
 */
function findStems(
	binary: Uint8Array,
	width: number,
	staff: StaffSystem,
	region: { xMin: number; xMax: number; yMin: number; yMax: number },
): Stem[] {
	const s = staff.lineSpacing;
	const minLength = s * 2.5;
	const maxWidth = Math.max(2, s * 0.35);
	const runs: Stem[] = [];

	for (let x = region.xMin; x <= region.xMax; x++) {
		let start = -1;
		let lastInk = -1;
		for (let y = region.yMin; y <= region.yMax + 2; y++) {
			const ink = y <= region.yMax && binary[y * width + x] === 1;
			if (ink) {
				if (start < 0) start = y;
				lastInk = y;
			} else if (start >= 0 && y - lastInk > 1) {
				if (lastInk - start + 1 >= minLength) {
					// Thin: at the middle of the run the ink is no wider than a stem
					const mid = Math.round((start + lastInk) / 2);
					let left = x;
					while (left > region.xMin && binary[mid * width + left - 1] === 1) left--;
					let right = x;
					while (right < region.xMax && binary[mid * width + right + 1] === 1) right++;
					if (right - left + 1 <= maxWidth) runs.push({ x, top: start, bottom: lastInk });
				}
				start = -1;
			}
		}
	}

	// Neighbouring columns of one 2-3 px stem become one stem
	const stems: Stem[] = [];
	for (const run of runs) {
		const last = stems[stems.length - 1];
		if (last && run.x - last.x <= 2 && run.top <= last.bottom && run.bottom >= last.top) {
			last.top = Math.min(last.top, run.top);
			last.bottom = Math.max(last.bottom, run.bottom);
			last.x = run.x;
			continue;
		}
		stems.push({ ...run });
	}

	const tolerance = s * 0.25;
	return stems.filter(
		(stem) =>
			!(
				Math.abs(stem.top - staff.topY) <= tolerance &&
				Math.abs(stem.bottom - staff.bottomY) <= tolerance
			),
	);
}

interface StemHeads {
	x: number;
	ys: number[];
	w: number;
	h: number;
	ink: number;
	filled: boolean;
}

/**
 * The head (or the stack of chord heads) beside one end of a stem. `side` is where the heads are: left of
 * an up stem growing up from its bottom, right of a down stem growing down from its top. Rows are taken
 * while they hold ink; the patch must not run into the edge of the search area (a slur or a beam does).
 */
function headsAtStemEnd(
	binary: Uint8Array,
	width: number,
	height: number,
	stem: Stem,
	side: 'left' | 'right',
	s: number,
): StemHeads | null {
	const reach = Math.round(s * 1.9);
	const x0 = side === 'left' ? stem.x - 3 - reach : stem.x + 2;
	const x1 = side === 'left' ? stem.x - 3 : stem.x + 2 + reach;
	const direction = side === 'left' ? -1 : 1;
	const start =
		side === 'left' ? Math.round(stem.bottom + s * 0.6) : Math.round(stem.top - s * 0.6);
	const limit = Math.round(s * 5.2);

	const inkInRow = (y: number) => {
		let count = 0;
		for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x++)
			count += binary[y * width + x] ?? 0;
		return count;
	};

	//! Перший порожній рядок зупиняє пошук: інакше рештки лінії стану над кільцем приєднувались до голівки
	//! й зсували половинну Мі на Фа
	const minRowInk = 2;
	let first = -1;
	let last = -1;
	for (let i = 0; i <= limit; i++) {
		const y = start + direction * i;
		if (y < 0 || y >= height) break;
		if (inkInRow(y) >= minRowInk) {
			if (first < 0) first = y;
			last = y;
		} else if (first >= 0) {
			break;
		}
	}
	if (first < 0) return null;
	const yTop = Math.min(first, last);
	const yBottom = Math.max(first, last);
	const h = yBottom - yTop + 1;

	let minX = Infinity;
	let maxX = -Infinity;
	let ink = 0;
	for (let y = yTop; y <= yBottom; y++) {
		for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x++) {
			if (binary[y * width + x] !== 1) continue;
			ink++;
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
		}
	}
	// The far edge of the patch must not touch the edge of the search area
	if (ink === 0 || (side === 'left' ? minX <= x0 : maxX >= x1)) return null;
	const w = maxX - minX + 1;
	if (w < s * 0.75 || w > s * 1.9 || h < s * 0.5 || h > s * 4.6) return null;
	const density = ink / (w * h);
	if (density < 0.15) return null;
	//! Штиль виходить за межі голівок щонайменше на 2 проміжки; у вертикалі цифри «4» біля стосу цифр 3/4 — ні
	const beyond = side === 'left' ? yTop - stem.top : stem.bottom - yBottom;
	if (beyond < s * 2) return null;

	const count = h <= s * 1.4 ? 1 : Math.max(2, Math.round(h / s));
	const headHeight = count === 1 ? h : Math.max(s * 0.6, h - (count - 1) * s);
	const ys = Array.from({ length: count }, (_, i) =>
		count === 1
			? (yTop + yBottom) / 2
			: yTop + headHeight / 2 + (i * (h - headHeight)) / (count - 1),
	);
	return { x: (minX + maxX) / 2, ys, w, h: headHeight, ink, filled: density > 0.6 };
}

/**
 * Heads the opening missed, found from their stems: a hollow head whose ring the binarization broke
 * is still a head-sized patch of ink at the stem end (left of an up stem, right of a down stem).
 */
function findHeadsAtStems(
	binary: Uint8Array,
	width: number,
	height: number,
	staff: StaffSystem,
	staffIndex: number,
	region: { xMin: number; xMax: number; yMin: number; yMax: number },
	known: readonly DetectedNotehead[],
): DetectedNotehead[] {
	const s = staff.lineSpacing;
	const found: DetectedNotehead[] = [];

	for (const stem of findStems(binary, width, staff, region)) {
		const hasHead = [...known, ...found].some(
			(head) =>
				Math.abs(head.x - stem.x) <= head.width / 2 + s * 0.5 &&
				(Math.abs(head.y - stem.bottom) <= s * 0.9 || Math.abs(head.y - stem.top) <= s * 0.9),
		);
		if (hasHead) continue;

		// The stem itself is left out of the search area, so it does not count as head ink
		const up = headsAtStemEnd(binary, width, height, stem, 'left', s);
		const down = headsAtStemEnd(binary, width, height, stem, 'right', s);
		const heads = up && down ? (up.ink >= down.ink ? up : down) : (up ?? down);
		if (!heads) continue;

		for (const y of heads.ys) {
			const step = resolveStaffStepFromY(y, staff);
			if (step < -8 || step > 16) continue;
			found.push({
				x: Math.round(heads.x),
				y: Math.round(y),
				width: heads.w,
				height: Math.round(heads.h),
				staffStep: step,
				staffIndex,
				isFilled: heads.filled,
			});
		}
	}
	return found;
}

/**
 * The key signature right after the clef: flats (one vertical stroke, belly below) or sharps (two
 * vertical strokes) up to the first other symbol. Only the type and the count matter, the order of
 * the accidentals is standard.
 */
export function detectKeySignature(
	binary: Uint8Array,
	width: number,
	height: number,
	staff: StaffSystem,
	firstNoteX: number,
	clef: OmrClefType = 'treble',
): KeySignature {
	const s = staff.lineSpacing;
	const xMin = Math.max(0, staff.xStart + Math.round(s * HEADER_CLEF_SPACINGS));
	const xMax = Math.min(width - 1, Math.round(firstNoteX - s * 0.6), staff.xEnd);
	const yMin = Math.max(0, staff.topY - Math.round(s * 1.5));
	const yMax = Math.min(height - 1, staff.bottomY + Math.round(s * 1));
	if (xMax <= xMin || yMax <= yMin) return { accidental: null, count: 0 };

	const rw = xMax - xMin + 1;
	const rh = yMax - yMin + 1;
	const mask = new Uint8Array(rw * rh);
	for (let y = 0; y < rh; y++) {
		for (let x = 0; x < rw; x++) mask[y * rw + x] = binary[(y + yMin) * width + x + xMin] ?? 0;
	}

	const symbols = labelComponents(mask, rw, rh)
		.filter((c) => c.minX > 0 && c.maxY - c.minY + 1 >= s * 1.4)
		.sort((a, b) => a.minX - b.minX);

	let accidental: KeySignature['accidental'] = null;
	let count = 0;
	for (const symbol of symbols) {
		const w = symbol.maxX - symbol.minX + 1;
		const h = symbol.maxY - symbol.minY + 1;
		if (h > s * 3.2 || w > s * 1.2) break;

		// Vertical strokes: columns with a run of at least 1.2 spacings, grouped when adjacent
		const columnRun = new Int32Array(w);
		const inSymbol = new Uint8Array(rw * rh);
		for (const index of symbol.indices) inSymbol[index] = 1;
		for (let x = 0; x < w; x++) {
			let run = 0;
			for (let y = symbol.minY; y <= symbol.maxY; y++) {
				run = inSymbol[y * rw + x + symbol.minX] === 1 ? run + 1 : 0;
				if (run > (columnRun[x] ?? 0)) columnRun[x] = run;
			}
		}
		let strokes = 0;
		let inStroke = false;
		for (let x = 0; x < w; x++) {
			const isStroke = (columnRun[x] ?? 0) >= s * 1.2;
			if (isStroke && !inStroke) strokes++;
			inStroke = isStroke;
		}

		let lower = 0;
		const midY = (symbol.minY + symbol.maxY) / 2;
		for (const index of symbol.indices) if (Math.floor(index / rw) > midY) lower++;
		const bellyBelow = lower > symbol.indices.length / 2;

		const kind = strokes === 1 && bellyBelow ? '♭' : strokes === 2 ? '♯' : null;
		if (!kind || (accidental && kind !== accidental)) break;

		//! Знак при ключі стоїть на стандартній висоті (перший бемоль — Сі, перший дієз — Фа). Без цієї перевірки ♯ перед
		//! акордом одразу після ключа вважався знаком при ключі. Позиція бемоля — по черевцю, дієза — по центру
		const centreY =
			kind === '♭' ? symbol.maxY + yMin - s * 0.5 : (symbol.minY + symbol.maxY) / 2 + yMin;
		const expected = keySignatureStep(kind, count, clef);
		const actual = resolveStaffStepFromY(centreY, staff);
		if (expected === null || Math.abs(actual - expected) > (count === 0 ? 0 : 1)) break;
		accidental = kind;
		count++;
	}
	return { accidental, count: Math.min(count, 7) };
}

/**
 * Finds noteheads in a single staff with a morphological opening:
 * 1. small enclosed holes are filled, so hollow (half / whole) heads become solid
 * 2. an erosion + dilation with a window of about half a line spacing removes every thin shape
 *    (stems, beams, ledger lines, dots, digits, accidentals) and keeps solid heads
 * 3. a remaining shape is a head only if it has a head's size and either a stem
 *    (up on the right or down on the left) or is a hollow whole note
 */
export function detectNoteheadsInStaff(
	cleanedBinary: Uint8Array,
	width: number,
	height: number,
	staff: StaffSystem,
	staffIndex: number,
	options?: {
		sensitivity?: number;
		withStaffLines?: Uint8Array;
		/** Receives the accidentals written in the bars of this staff */
		accidentalsOut?: DetectedAccidental[];
	},
): DetectedNotehead[] {
	const s = staff.lineSpacing;
	if (!(s > 0)) return [];

	//! Ключ пропускаємо фіксованим відступом лише на його ширину; ключові знаки й розмір відсікає перевірка штиля
	const xMin = Math.max(0, staff.xStart + Math.round(s * HEADER_CLEF_SPACINGS));
	const xMax = Math.min(width - 1, staff.xEnd);
	const yMin = Math.max(0, staff.topY - Math.round(s * 4));
	const yMax = Math.min(height - 1, staff.bottomY + Math.round(s * 4));
	if (xMax <= xMin || yMax <= yMin) return [];

	const rw = xMax - xMin + 1;
	const rh = yMax - yMin + 1;
	const original = new Uint8Array(rw * rh);
	for (let y = 0; y < rh; y++) {
		const row = (y + yMin) * width + xMin;
		for (let x = 0; x < rw; x++) original[y * rw + x] = cleanedBinary[row + x] ?? 0;
	}

	//! Розмір такту (3/4) прибираємо до пошуку голівок: цифри стоять на початку стану й займають рівно весь стан
	//! або його половину. Інакше на деяких порогах «4» з вертикаллю й «3» над нею виглядали як нота зі штилем
	const timeSignature = findTimeSignature(original, rw, rh, xMin, yMin, staff);
	for (const index of timeSignature) original[index] = 0;
	const signs = findAccidentals(original, rw, rh, xMin, yMin, staff);
	for (const index of signs.pixels) original[index] = 0;
	options?.accidentalsOut?.push(...signs.accidentals);

	//! Дірки шукаємо на зображенні ще з лініями стану: у половинної ноти між лініями верхня й нижня дуги лежать на лініях,
	//! і після їх видалення кільце розірване — заповнити його вже не можна
	const holeSource = options?.withStaffLines ?? cleanedBinary;
	const withLines = new Uint8Array(rw * rh);
	for (let y = 0; y < rh; y++) {
		const row = (y + yMin) * width + xMin;
		for (let x = 0; x < rw; x++) withLines[y * rw + x] = holeSource[row + x] ?? 0;
	}
	for (const index of [...timeSignature, ...signs.pixels]) withLines[index] = 0;
	//! Дрібні плями (ритмічні крапки) прибираємо до «закриття», інакше воно приклеює крапку до голівки
	for (const dot of labelComponents(original, rw, rh)) {
		if (dot.indices.length < s * s * 0.3) for (const index of dot.indices) withLines[index] = 0;
	}
	//! Кільце скану буває розірване (щілина ~0,4 проміжку): «закриття» затягує щілину перед пошуком дірок
	const closeSize = Math.max(3, Math.round(s * 0.45));
	const closed = erode(
		dilate(withLines, rw, rh, closeSize, closeSize),
		rw,
		rh,
		closeSize,
		closeSize,
	);
	const holes = fillSmallHoles(closed, rw, rh, Math.round(s * s * 0.6));
	const filled = new Uint8Array(rw * rh);
	for (let i = 0; i < rw * rh; i++) {
		filled[i] = (original[i] ?? 0) | ((holes[i] ?? 0) & ((withLines[i] ?? 0) ^ 1));
	}
	const windowW = Math.max(3, Math.round(s * 0.55));
	const windowH = Math.max(3, Math.round(s * 0.5));
	const opened = dilate(erode(filled, rw, rh, windowW, windowH), rw, rh, windowW, windowH);

	// Height of the ink symbol every pixel belongs to: a clef is ~7 spacings tall, a note with a stem at most ~4.5.
	//! Лише для вузьких символів: ліга, що торкається штиля, теж висока, але широка — раніше через неї губилась нота
	const symbolHeight = new Float32Array(rw * rh);
	for (const symbol of labelComponents(original, rw, rh)) {
		if (symbol.maxX - symbol.minX + 1 > s * 3) continue;
		const symbolH = symbol.maxY - symbol.minY + 1;
		for (const index of symbol.indices) symbolHeight[index] = symbolH;
	}

	const noteheads: DetectedNotehead[] = [];
	for (const comp of labelComponents(opened, rw, rh)) {
		const w = comp.maxX - comp.minX + 1;
		const h = comp.maxY - comp.minY + 1;
		//! Акорд (голівки одна над одною) після «відкриття» — одна висока пляма; раніше її відкидав фільтр розміру
		if (w >= s * 0.8 && w <= s * 2.2 && h > s * 1.6 && h <= s * 4.6) {
			noteheads.push(
				...splitChord(
					comp,
					original,
					symbolHeight,
					cleanedBinary,
					width,
					height,
					rw,
					xMin,
					yMin,
					staff,
					staffIndex,
				),
			);
			continue;
		}
		//! Голівка: ширша за висоту, але не вдвічі (злиті в'язка й хвостик — 18×7), не нижча за ~0,6 проміжку
		if (w < s * 0.8 || w > s * 2.2 || h < s * 0.6 || h > s * 1.6 || w < h * 0.85 || w > h * 2)
			continue;

		let inkCount = 0;
		let inkX = 0;
		let inkY = 0;
		let tallestSymbol = 0;
		for (const index of comp.indices) {
			if (original[index] !== 1) continue;
			inkCount++;
			inkX += index % rw;
			inkY += Math.floor(index / rw);
			tallestSymbol = Math.max(tallestSymbol, symbolHeight[index] ?? 0);
		}
		if (inkCount === 0) continue;
		//! Петлі скрипкового ключа після заповнення проходять як голівка зі «штилем»-хребтом
		if (tallestSymbol > s * 5.5) continue;
		const isFilled = inkCount / comp.indices.length > 0.75;

		//! Центр — по чорнилу голівки, а не по заповненій плямі: заповнення щілини між голівкою й лінією зсувало До в Ре
		const pad = Math.max(1, Math.round(s * 0.25));
		const centre = inkCentre(
			original,
			rw,
			rh,
			comp.minX - pad,
			comp.minY - pad,
			comp.maxX + pad,
			comp.maxY + pad,
		);
		const cx = (centre?.x ?? inkX / inkCount) + xMin;
		const cy = (centre?.y ?? inkY / inkCount) + yMin;
		const hasStem =
			stemLength(cleanedBinary, width, height, comp.maxX + xMin, cy, -1, s) >=
				s * MIN_STEM_SPACINGS ||
			stemLength(cleanedBinary, width, height, comp.minX + xMin, cy, 1, s) >=
				s * MIN_STEM_SPACINGS;
		//! Ціла нота помітно ширша за висоту; черевце бемоля (13×10) раніше проходило як ціла нота
		const isWholeNote = !isFilled && w >= s * 1.3 && w >= h * 1.35;
		if (!hasStem && !isWholeNote) continue;
		//! Порожню голівку зі штилем точніше вимірює пошук від штиля: «відкриття» розірваного кільця дає лише його частину
		//! і зсунутий центр (половинна Мі ставала Фа на низькій чутливості)
		if (!isFilled && hasStem) continue;
		//! Злиті в'язка й хвостик шістнадцятої проходять фільтр розміру й мають штиль — але в'язка тягнеться вбік товстою смугою
		if (
			continuesSideways(
				original,
				rw,
				comp.minX,
				comp.minY,
				comp.maxY,
				-1,
				s,
				staff.lineThickness,
			) ||
			continuesSideways(original, rw, comp.maxX, comp.minY, comp.maxY, 1, s, staff.lineThickness)
		) {
			continue;
		}

		const step = resolveStaffStepFromY(cy, staff);
		if (step < -8 || step > 16) continue;

		noteheads.push({
			x: Math.round(cx),
			y: Math.round(cy),
			width: w,
			height: h,
			staffStep: step,
			staffIndex,
			isFilled,
		});
	}

	//! Порожні голівки, які бінаризація розірвала (залежало від чутливості), знаходимо від їхніх штилів
	const fromStems = findHeadsAtStems(
		cleanedBinary,
		width,
		height,
		staff,
		staffIndex,
		{ xMin, xMax, yMin, yMax },
		noteheads,
	);
	return [...noteheads, ...fromStems].sort((a, b) => a.x - b.x);
}

function clefForStaff(mode: OmrClefMode, staffIndex: number): OmrClefType {
	if (mode === 'bass') return 'bass';
	if (mode === 'grand-staff') return staffIndex % 2 === 0 ? 'treble' : 'bass';
	return 'treble';
}

/**
 * End-to-end sheet music recognition pipeline.
 */
export function recognizeSheetNotes(
	imageData: { data: Uint8ClampedArray; width: number; height: number },
	options: OmrRecognizeOptions = {},
): RecognizedSheetResult {
	const { width, height, data } = imageData;
	const sensitivity = options.sensitivity ?? 0.5;
	const clefMode = options.clefMode ?? 'treble';
	const notationSystem = options.notationSystem ?? DEFAULT_NOTE_NAMING_SYSTEM;
	const placement = options.placement ?? 'below-staff';

	// 1. Binarize
	const binary = binarizeImageData(data, width, height, sensitivity);

	// 2. Detect 5-line staff systems
	const staves = detectStaffSystems(binary, width, height);
	if (staves.length === 0) {
		return { staves: [], notes: [] };
	}

	// 3. Remove horizontal staff lines
	const cleaned = removeStaffLines(binary, width, height, staves);

	// 4. Detect noteheads in each staff
	const recognizedNotes: RecognizedNote[] = [];
	const rulers: RulerItem[] = [];
	const accidentalsPerStaff: DetectedAccidental[][] = staves.map(() => []);
	const headsPerStaff = staves.map((staff, staffIndex) =>
		detectNoteheadsInStaff(cleaned, width, height, staff, staffIndex, {
			sensitivity: options.sensitivity,
			withStaffLines: binary,
			accidentalsOut: accidentalsPerStaff[staffIndex],
		}),
	);
	//! Знаки при ключі однакові для всієї партитури: тонкі бемолі на низькій роздільності знаходяться не в кожному рядку
	const keySignatures = unifyKeySignatures(
		staves.map((staff, staffIndex) =>
			detectKeySignature(
				cleaned,
				width,
				height,
				staff,
				headsPerStaff[staffIndex]?.[0]?.x ?? staff.xEnd,
				clefForStaff(clefMode, staffIndex),
			),
		),
	);

	staves.forEach((staff, staffIndex) => {
		const clef = clefForStaff(clefMode, staffIndex);

		const noteheads = headsPerStaff[staffIndex] ?? [];
		const staffNotes: RecognizedNote[] = [];
		const key = keySignatures[staffIndex];

		const rulerY = Math.round(staff.bottomY + Math.max(28, staff.lineSpacing * 2.8));

		const written = assignAccidentals(
			noteheads,
			accidentalsPerStaff[staffIndex] ?? [],
			staff.lineSpacing,
		);
		for (let i = 0; i < noteheads.length; i++) {
			const nh = noteheads[i];
			if (!nh) continue;

			//! Випадковий знак перед нотою (♯, ♭, ♮) важливіший за знак при ключі
			const ownAccidental = written.get(nh);
			const noteName =
				ownAccidental === undefined
					? staffStepToNoteName(nh.staffStep, clef, notationSystem, key)
					: staffStepToNoteName(nh.staffStep, clef, notationSystem) + ownAccidental;
			// Size in image pixels as if U = 1 (the converter divides by the canvas U). A stamp font is size * 2 * U,
			//! so 0,75 × проміжок дає шрифт ~1,5 проміжку: читабельно під нотою (0,38 давало дрібний текст ~0,7 проміжку)
			const suggestedSize = Math.max(4, Math.round(staff.lineSpacing * 0.75));

			let stampX = nh.x;
			let stampY = nh.y;

			if (placement === 'below-staff') {
				stampX = nh.x;
				stampY = rulerY;
			} else {
				// below-note: placed cleanly beneath the notehead without touching it
				stampX = nh.x;
				stampY = Math.round(nh.y + staff.lineSpacing * 2.2);
			}

			staffNotes.push({
				id: `note_${staffIndex}_${i}_${nh.x}`,
				x: nh.x,
				y: nh.y,
				stampX,
				stampY,
				noteName,
				staffStep: nh.staffStep,
				clef,
				staffIndex,
				suggestedSize,
			});
		}

		recognizedNotes.push(...staffNotes);

		if (placement === 'below-staff' && staffNotes.length > 0) {
			rulers.push({
				id: createId('ruler_omr'),
				y: rulerY,
			});
		}
	});

	return {
		staves,
		notes: recognizedNotes,
		rulers: rulers.length > 0 ? rulers : undefined,
		keySignatures,
	};
}
