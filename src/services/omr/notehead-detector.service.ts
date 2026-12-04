import { DEFAULT_NOTE_NAMING_SYSTEM } from '@/constants/stamps.constants';
import { createId } from '@/helpers/id.helpers';
import {
	keySignatureStep,
	resolveStaffStepFromY,
	staffStepToNoteName,
	unifyKeySignatures,
} from '@/helpers/omr-pitch.helpers';
import { resolveBarAccidentals } from '@/helpers/omr-accidentals.helpers';
import { groupChords, labelLineCount, layoutChordLabels } from '@/helpers/omr-layout.helpers';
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
import { normalizeFactorFor, resizeImageData, scaleRecognition } from './image-scale.service';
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

/** How many heads a third apart make a stack of this height (a head is ~0.85 spacing tall) */
function stackedHeadCount(stackHeight: number, s: number): number {
	return Math.min(4, Math.max(2, Math.round((stackHeight - s * 0.85) / s) + 1));
}

/**
 * Centres of `count` heads stacked a third (one spacing) apart inside the box. An ellipse template of a
 * head is slid down the box and the offset that covers the most ink wins, so a tie, a dot or a ledger line
 * that makes the box taller does not shift the heads (splitting the box evenly moved a chord by a step).
 */
function fitStackedHeads(
	isInk: (x: number, y: number) => boolean,
	box: { x0: number; x1: number; y0: number; y1: number },
	count: number,
	s: number,
): number[] {
	const cx = (box.x0 + box.x1) / 2;
	const rx = Math.max(2, (box.x1 - box.x0 + 1) / 2);
	const ry = s * 0.45;
	const inkInHead = (cy: number) => {
		let ink = 0;
		for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) {
			if (y < box.y0 || y > box.y1) continue;
			for (let x = box.x0; x <= box.x1; x++) {
				const dx = (x - cx) / rx;
				const dy = (y - cy) / ry;
				if (dx * dx + dy * dy <= 1 && isInk(x, y)) ink++;
			}
		}
		return ink;
	};

	const first = box.y0 + ry;
	const last = box.y1 - ry - (count - 1) * s;
	let best = first;
	let bestInk = -1;
	for (let top = first; top <= Math.max(first, last); top += 1) {
		let ink = 0;
		for (let i = 0; i < count; i++) ink += inkInHead(top + i * s);
		if (ink > bestInk) {
			bestInk = ink;
			best = top;
		}
	}
	return Array.from({ length: count }, (_, i) => best + i * s);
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

	const count = stackedHeadCount(h, s);
	const centres = fitStackedHeads(
		(x, y) => original[(y - yMin) * rw + (x - xMin)] === 1,
		{ x0: comp.minX + xMin, x1: comp.maxX + xMin, y0: comp.minY + yMin, y1: comp.maxY + yMin },
		count,
		s,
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
			height: Math.round(s * 0.85),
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
 * The components plus the signs a thin binarization broke into pieces: neighbouring pieces (at most 2 px
 * apart) that are each too small to be a sign are joined. A flat at a high threshold fell apart into its
 * stem and its belly, stayed on the image, and the belly turned into a "whole note".
 */
function withRejoinedPieces(
	components: Component[],
	isSignSized: (component: Component) => boolean,
	s: number,
): Component[] {
	//! Лише тонкі шматки (штиль, черевце, уламок): голівка ноти теж «замала для знака», але з уламком сусіднього штиля
	//! могла б скластися в «бемоль» і зникнути
	const pieces = components.filter((c) => {
		const w = c.maxX - c.minX + 1;
		const h = c.maxY - c.minY + 1;
		return !isSignSized(c) && w <= s * 1.25 && h <= s * 3.3 && Math.min(w, h) <= s * 0.65;
	});
	const group = pieces.map((_, i) => i);
	const root = (i: number): number => {
		let r = i;
		while (group[r] !== r) r = group[r] ?? r;
		return r;
	};
	const gap = 2;
	for (let i = 0; i < pieces.length; i++) {
		for (let j = i + 1; j < pieces.length; j++) {
			const a = pieces[i];
			const b = pieces[j];
			if (!a || !b) continue;
			const apart =
				a.minX > b.maxX + gap + 1 ||
				b.minX > a.maxX + gap + 1 ||
				a.minY > b.maxY + gap + 1 ||
				b.minY > a.maxY + gap + 1;
			if (!apart) group[root(j)] = root(i);
		}
	}
	const joined = new Map<number, Component[]>();
	pieces.forEach((piece, i) => {
		const members = joined.get(root(i)) ?? [];
		members.push(piece);
		joined.set(root(i), members);
	});
	const rejoined: Component[] = [];
	for (const members of joined.values()) {
		if (members.length < 2) continue;
		rejoined.push({
			indices: members.flatMap((m) => m.indices),
			minX: Math.min(...members.map((m) => m.minX)),
			maxX: Math.max(...members.map((m) => m.maxX)),
			minY: Math.min(...members.map((m) => m.minY)),
			maxY: Math.max(...members.map((m) => m.maxY)),
			sumX: members.reduce((sum, m) => sum + m.sumX, 0),
			sumY: members.reduce((sum, m) => sum + m.sumY, 0),
		});
	}
	return [...components, ...rejoined];
}

/** Vertical strokes of a symbol: groups of neighbouring columns with a run of at least `minRun`, with their extent */
function verticalStrokes(
	symbol: Component,
	rw: number,
	minRun: number,
): { x0: number; top: number; bottom: number }[] {
	const inSymbol = new Set(symbol.indices);
	const strokes: { x0: number; top: number; bottom: number }[] = [];
	let current: { x0: number; top: number; bottom: number } | null = null;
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
		if (best >= minRun) {
			const extent = { x0: x, top: bestEnd - best + 1, bottom: bestEnd };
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
	return strokes;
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
	const isSignSized = (c: Component) => {
		const w = c.maxX - c.minX + 1;
		const h = c.maxY - c.minY + 1;
		return h >= s * 1.6 && h <= s * 3.3 && w >= s * 0.45 && w <= s * 1.25;
	};

	for (const symbol of withRejoinedPieces(labelComponents(mask, rw, rh), isSignSized, s)) {
		if (!isSignSized(symbol)) continue;

		const strokes = verticalStrokes(symbol, rw, s * 1.2);
		let lower = 0;
		const midY = (symbol.minY + symbol.maxY) / 2;
		for (const index of symbol.indices) if (Math.floor(index / rw) > midY) lower++;
		const bellyBelow = lower > symbol.indices.length / 2;

		let accidental: DetectedAccidental['accidental'] | null = null;
		let centreY = (symbol.minY + symbol.maxY) / 2;
		const [first, second] = strokes;
		//! Штиль бемоля — зліва від черевця. Без цієї умови нота з розірваним штилем угору (штиль справа, голівка внизу)
		//! після зʼєднання шматків могла б стати «бемолем» і зникнути
		const strokeOnLeft = first !== undefined && first.x0 - symbol.minX <= s * 0.3;
		if (strokes.length === 1 && bellyBelow && strokeOnLeft) {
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
		if (!whole && !upper && !lower) continue;

		//! Нота зі штилем (голівка вгорі, штиль донизу) теж займає рівно весь стан — і стиралась як розмір.
		//! Але більшість її рядків — тонкий штиль, а в цифр рядки широкі
		const rowWidth = new Map<number, { min: number; max: number }>();
		for (const index of symbol.indices) {
			const x = index % rw;
			const y = Math.floor(index / rw);
			const row = rowWidth.get(y);
			if (row) {
				row.min = Math.min(row.min, x);
				row.max = Math.max(row.max, x);
			} else {
				rowWidth.set(y, { min: x, max: x });
			}
		}
		let thinRows = 0;
		for (const row of rowWidth.values()) if (row.max - row.min + 1 <= s * 0.35) thinRows++;
		if (thinRows > rowWidth.size * 0.4) continue;

		//! Дієз перед першими нотами рядка (Соль♯ на другій лінії) займає рівно нижню половину стану й стирався як цифра.
		//! У цифри немає двох паралельних вертикалей на всю висоту знака, а в дієза й бекара — є
		const h = symbol.maxY - symbol.minY + 1;
		const fullStrokes = verticalStrokes(symbol, rw, s * 1.2).filter(
			(stroke) => stroke.bottom - stroke.top + 1 >= h * 0.7,
		);
		if (fullStrokes.length >= 2) continue;

		pixels.push(...symbol.indices);
	}
	return pixels;
}

/**
 * A head outside the staff must sit on or between ledger lines: every line position between the staff and
 * the head carries a short line across the head. Dynamics (mf, pp), fingering, bar numbers and the tempo
 * mark have no ledger lines, so they are not notes. A ledger line under the head itself is looked for just
 * left and right of the head, where it sticks out.
 */
export function hasRequiredLedgerLines(
	binary: Uint8Array,
	width: number,
	height: number,
	head: { x: number; y: number; width: number; staffStep: number },
	staff: StaffSystem,
): boolean {
	const step = head.staffStep;
	if (step >= -1 && step <= 9) return true;
	const s = staff.lineSpacing;
	const half = s / 2;
	const band = Math.max(1, Math.round(staff.lineThickness));

	const inkAt = (x: number, yCentre: number) => {
		for (let y = Math.round(yCentre) - band; y <= Math.round(yCentre) + band; y++) {
			if (y >= 0 && y < height && x >= 0 && x < width && binary[y * width + x] === 1)
				return true;
		}
		return false;
	};
	const coverage = (from: number, to: number, y: number) => {
		let ink = 0;
		let total = 0;
		for (let x = Math.round(from); x <= Math.round(to); x++) {
			total++;
			if (inkAt(x, y)) ink++;
		}
		return total > 0 ? ink / total : 0;
	};

	const ledgers: number[] = [];
	if (step < -1) for (let line = -2; line >= step; line -= 2) ledgers.push(line);
	else for (let line = 10; line <= step; line += 2) ledgers.push(line);

	const halfWidth = Math.max(head.width / 2, s * 0.5);
	return ledgers.every((line) => {
		const y = staff.bottomY - line * half;
		if (line === step) {
			// The head covers the middle of its own ledger line: look at the ends sticking out
			const reach = s * 0.35;
			const left = coverage(head.x - halfWidth - reach, head.x - halfWidth - 1, y);
			const right = coverage(head.x + halfWidth + 1, head.x + halfWidth + reach, y);
			return Math.max(left, right) >= 0.5;
		}
		return coverage(head.x - s * 0.6, head.x + s * 0.6, y) >= 0.6;
	});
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
	/** Rightmost column of the line */
	x: number;
	/** Leftmost column: the up stem of one voice and the down stem of another can touch and make one line */
	left: number;
	top: number;
	bottom: number;
}

/** Long thin vertical strokes in the staff area: stems and bar lines (see `findStems`, `findBarlines`) */
function findVerticalLines(
	binary: Uint8Array,
	width: number,
	staff: StaffSystem,
	region: { xMin: number; xMax: number; yMin: number; yMax: number },
): Stem[] {
	const s = staff.lineSpacing;
	const minLength = s * 2.5;
	const candidates: { run: Stem; thickness: number }[] = [];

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
					// Thickness of the ink at the middle of the run
					const mid = Math.round((start + lastInk) / 2);
					let left = x;
					while (left > region.xMin && binary[mid * width + left - 1] === 1) left--;
					let right = x;
					while (right < region.xMax && binary[mid * width + right + 1] === 1) right++;
					candidates.push({
						run: { x, left: x, top: start, bottom: lastInk },
						thickness: right - left + 1,
					});
				}
				start = -1;
			}
		}
	}

	//! Товщина штиля залежить від скану й порогу: на розмитому збільшеному зображенні штиль має 5 px при проміжку 12,
	//! і фіксована межа 0,35 проміжку його відкидала. Межа — типовий штиль цього стану (+1 px), але не ширше
	//! за половину проміжку, щоб паузи й товсті частини знаків не ставали штилями
	const thin = candidates
		.map((candidate) => candidate.thickness)
		.filter((thickness) => thickness <= s * 0.6)
		.sort((a, b) => a - b);
	const typical = thin[Math.floor(thin.length / 2)] ?? 0;
	const maxWidth = Math.min(s * 0.5, Math.max(2, s * 0.35, typical + 1));
	const runs = candidates
		.filter((candidate) => candidate.thickness <= maxWidth)
		.map((candidate) => candidate.run);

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

	return stems;
}

function findStems(
	binary: Uint8Array,
	width: number,
	staff: StaffSystem,
	region: { xMin: number; xMax: number; yMin: number; yMax: number },
): Stem[] {
	//! Тактова риска перекриває весь стан (у фортепіано — обидва стани), штиль коротший за стан.
	//! Раніше риска фортепіанної системи, що виходить за стан, вважалась штилем без голівки
	return findVerticalLines(binary, width, staff, region).filter(
		(stem) => !isBarline(stem, staff, region),
	);
}

/**
 * A bar line starts and ends exactly on the outer staff lines, or runs on out of the search area (the bar
 * line of a piano system joins both staves). A stem of a chord high in the staff can cover the whole staff
 * too, but it ends somewhere else — that chord was lost when every staff-long stroke counted as a bar line.
 */
function isBarline(
	line: Stem,
	staff: StaffSystem,
	region: { yMin: number; yMax: number },
): boolean {
	const exact = staff.lineSpacing * 0.2;
	const topOk = Math.abs(line.top - staff.topY) <= exact || line.top <= region.yMin + 1;
	const bottomOk =
		Math.abs(line.bottom - staff.bottomY) <= exact || line.bottom >= region.yMax - 1;
	return topOk && bottomOk;
}

/** x positions of the bar lines of a staff: thin vertical lines over the whole staff */
export function findBarlines(
	binary: Uint8Array,
	width: number,
	height: number,
	staff: StaffSystem,
): number[] {
	const s = staff.lineSpacing;
	const region = {
		xMin: Math.max(0, staff.xStart),
		xMax: Math.min(width - 1, staff.xEnd),
		yMin: Math.max(0, staff.topY - Math.round(s * 4)),
		yMax: Math.min(height - 1, staff.bottomY + Math.round(s * 4)),
	};
	return findVerticalLines(binary, width, staff, region)
		.filter((line) => isBarline(line, staff, region))
		.map((line) => line.x);
}

/**
 * True when a tie joins two heads: a thin arc spans most of the gap between them, close to their height.
 * Bar lines crossing the gap are cut out first (columns with a long vertical run), so a tie over a bar
 * line still counts; flat pieces that are only a leftover of a staff line are too thin to count.
 */
export function isTiedBetween(
	binary: Uint8Array,
	width: number,
	height: number,
	from: { x: number; y: number },
	to: { x: number; y: number },
	staff: StaffSystem,
): boolean {
	const s = staff.lineSpacing;
	const x0 = Math.max(0, Math.round(from.x + s * 0.4));
	const x1 = Math.min(width - 1, Math.round(to.x - s * 0.4));
	const y0 = Math.max(0, Math.round(Math.min(from.y, to.y) - s * 1.8));
	const y1 = Math.min(height - 1, Math.round(Math.max(from.y, to.y) + s * 1.8));
	if (x1 - x0 < s) return false;

	const rw = x1 - x0 + 1;
	const rh = y1 - y0 + 1;
	const mask = new Uint8Array(rw * rh);
	for (let y = 0; y < rh; y++) {
		for (let x = 0; x < rw; x++) mask[y * rw + x] = binary[(y + y0) * width + x + x0] ?? 0;
	}
	// Cut out vertical lines (bar lines, stems): a tie never runs straight down for more than ~a spacing
	for (let x = 0; x < rw; x++) {
		let run = 0;
		let longest = 0;
		for (let y = 0; y < rh; y++) {
			run = mask[y * rw + x] === 1 ? run + 1 : 0;
			longest = Math.max(longest, run);
		}
		if (longest >= s * 1.2) for (let y = 0; y < rh; y++) mask[y * rw + x] = 0;
	}

	const covered = new Uint8Array(rw);
	const minArcHeight = Math.max(2, Math.round(staff.lineThickness + 2));
	for (const piece of labelComponents(mask, rw, rh)) {
		const pieceHeight = piece.maxY - piece.minY + 1;
		if (
			pieceHeight < minArcHeight ||
			pieceHeight > s * 1.3 ||
			piece.maxX - piece.minX + 1 < s * 0.3
		) {
			continue;
		}
		for (let x = piece.minX; x <= piece.maxX; x++) covered[x] = 1;
	}
	let coveredColumns = 0;
	for (let x = 0; x < rw; x++) coveredColumns += covered[x] ?? 0;
	return coveredColumns >= rw * 0.6;
}

interface StemHeads {
	x: number;
	ys: number[];
	w: number;
	h: number;
	/** Rows of the whole patch */
	top: number;
	bottom: number;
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
	//! Смуга пошуку зліва починається лівіше від усієї вертикалі: у двох голосів штилі стоять впритул, і раніше
	//! штиль верхнього голосу потрапляв у смугу — «голівка» тягнулась по ньому вгору й відкидалась
	const leftEdge = Math.min(stem.x - 3, stem.left - 2);
	const x0 = side === 'left' ? leftEdge - reach : stem.x + 2;
	const x1 = side === 'left' ? leftEdge : stem.x + 2 + reach;
	const direction = side === 'left' ? -1 : 1;
	const start =
		side === 'left' ? Math.round(stem.bottom + s * 0.6) : Math.round(stem.top - s * 0.6);
	const limit = Math.round(s * 5.2);

	//! Перший порожній рядок зупиняє пошук: інакше рештки лінії стану над кільцем приєднувались до голівки
	//! й зсували половинну Мі на Фа
	const inkRows = (fromX: number, toX: number): { top: number; bottom: number } | null => {
		const minRowInk = 2;
		let first = -1;
		let last = -1;
		for (let i = 0; i <= limit; i++) {
			const y = start + direction * i;
			if (y < 0 || y >= height) break;
			let count = 0;
			for (let x = Math.max(0, fromX); x <= Math.min(width - 1, toX); x++)
				count += binary[y * width + x] ?? 0;
			if (count >= minRowInk) {
				if (first < 0) first = y;
				last = y;
			} else if (first >= 0) {
				//! Короткий шматок перед голівкою (кінчик ліги під нею) — ще не голівка: пропускаємо й шукаємо далі.
				//! Раніше пошук зупинявся на ньому, і половинна Ля з лігою губилась
				if (Math.abs(last - first) + 1 < s * 0.45) {
					first = -1;
					last = -1;
					continue;
				}
				break;
			}
		}
		return first < 0 ? null : { top: Math.min(first, last), bottom: Math.max(first, last) };
	};
	const band = inkRows(x0, x1);
	if (!band) return null;

	//! Голівка — суцільний ряд колонок із чорнилом від штиля; ритмічна крапка відділена проміжком і в неї не входить.
	//! Раніше крапка пунктирного акорду «доторкалась» краю смуги, і весь акорд відкидався як ліга.
	//! Колонка з 1–2 px — не голівка, а місток: на розмитому скані крапка тягнеться до голівки однопіксельним «хвостиком»
	const columnInk = (x: number, top: number, bottom: number) => {
		let count = 0;
		for (let y = top; y <= bottom; y++) count += binary[y * width + x] ?? 0;
		return count;
	};
	const minColumnInk = Math.max(2, Math.round((band.bottom - band.top + 1) * 0.15));
	const near = side === 'left' ? Math.min(width - 1, x1) : Math.max(0, x0);
	const far = side === 'left' ? Math.max(0, x0) : Math.min(width - 1, x1);
	const step = side === 'left' ? -1 : 1;
	let headEnd = -1;
	let gap = 0;
	for (let x = near; side === 'left' ? x >= far : x <= far; x += step) {
		if (columnInk(x, band.top, band.bottom) >= minColumnInk) {
			headEnd = x;
			gap = 0;
		} else if (headEnd >= 0 && ++gap > 1) {
			break;
		}
	}
	if (headEnd < 0) return null;
	// The far edge of the head must not touch the edge of the search area (a slur or a beam runs on)
	if (headEnd === far) return null;
	const minX = Math.min(near, headEnd);
	const maxX = Math.max(near, headEnd);
	//! Висоту міряємо лише в колонках голівки: рядки крапки поруч робили голівку вищою, і вона «ділилась» на акорд
	const rows = inkRows(minX, maxX);
	if (!rows) return null;
	const yTop = rows.top;
	const yBottom = rows.bottom;
	const h = yBottom - yTop + 1;
	let ink = 0;
	for (let x = minX; x <= maxX; x++) ink += columnInk(x, yTop, yBottom);
	if (ink === 0) return null;
	const w = maxX - minX + 1;
	if (w < s * 0.75 || w > s * 1.9 || h < s * 0.5 || h > s * 4.6) return null;
	const density = ink / (w * h);
	if (density < 0.15) return null;
	//! Штиль виходить за межі голівок щонайменше на 2 проміжки; у вертикалі цифри «4» біля стосу цифр 3/4 — ні
	const beyond = side === 'left' ? yTop - stem.top : stem.bottom - yBottom;
	if (beyond < s * 2) return null;

	const count = h <= s * 1.4 ? 1 : stackedHeadCount(h, s);
	const ys =
		count === 1
			? [(yTop + yBottom) / 2]
			: fitStackedHeads(
					(x, y) => binary[y * width + x] === 1,
					{ x0: minX, x1: maxX, y0: yTop, y1: yBottom },
					count,
					s,
				);
	return {
		x: (minX + maxX) / 2,
		ys,
		w,
		h: count === 1 ? h : s * 0.85,
		top: yTop,
		bottom: yBottom,
		ink,
		filled: density > 0.6,
	};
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
		//! Два голоси зі спільною вертикаллю: голівка верхнього голосу зліва внизу його штиля, голівка нижнього —
		//! справа вгорі свого, і обидві на одній висоті посередині лінії. Тоді беремо обидві, а не ту, де більше чорнила
		const sideBySide =
			up !== null &&
			down !== null &&
			up.top <= down.bottom + s * 0.3 &&
			down.top <= up.bottom + s * 0.3;
		const chosen = sideBySide
			? [up, down]
			: [up && down ? (up.ink >= down.ink ? up : down) : (up ?? down)];

		for (const heads of chosen) {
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
	}
	return found;
}

/**
 * What a symbol of the key signature area is: one flat, several flats that touch each other, or a sharp.
 * Each sign comes with the height (region pixels) that tells its staff step: the belly of a flat, the
 * middle of a sharp.
 * - flat: a long vertical stroke on the left and most of the ink in the lower half (the belly). On a
 *   blurry scan the right side of the belly shows up as a second, much shorter stroke;
 * - touching flats: as many long strokes as flats, each with its belly to the right;
 * - sharp: two strokes of about the same length and the ink spread evenly.
 */
function classifyKeySymbol(
	symbol: Component,
	rw: number,
	s: number,
): { kind: '♭' | '♯'; centreY: number }[] {
	const w = symbol.maxX - symbol.minX + 1;
	const h = symbol.maxY - symbol.minY + 1;
	if (h > s * 3.2) return [];

	const inSymbol = new Set(symbol.indices);
	const strokes: { x0: number; x1: number; length: number }[] = [];
	let current: { x0: number; x1: number; length: number } | null = null;
	for (let x = symbol.minX; x <= symbol.maxX; x++) {
		//! Розриви до 2 px не переривають штрих: на низькому порозі тонкий штиль бемоля рветься, і другий бемоль (Мі♭)
		//! раніше не мав «довгого» штриха — ключ читався як 1♭
		let run = 0;
		let gap = 0;
		let longest = 0;
		for (let y = symbol.minY; y <= symbol.maxY; y++) {
			if (inSymbol.has(y * rw + x)) {
				run += gap + 1;
				gap = 0;
			} else if (run > 0 && gap < 2) {
				gap++;
			} else {
				run = 0;
				gap = 0;
			}
			longest = Math.max(longest, run);
		}
		if (longest >= s * 1.0) {
			if (current) {
				current.x1 = x;
				current.length = Math.max(current.length, longest);
			} else {
				current = { x0: x, x1: x, length: longest };
				strokes.push(current);
			}
		} else {
			current = null;
		}
	}
	const longest = strokes.reduce((max, stroke) => Math.max(max, stroke.length), 0);
	if (longest < s * 1.4) return [];

	let lower = 0;
	const midY = (symbol.minY + symbol.maxY) / 2;
	const rowMin = new Map<number, number>();
	const rowMax = new Map<number, number>();
	for (const index of symbol.indices) {
		const x = index % rw;
		const y = Math.floor(index / rw);
		if (y > midY) lower++;
		rowMin.set(y, Math.min(rowMin.get(y) ?? x, x));
		rowMax.set(y, Math.max(rowMax.get(y) ?? x, x));
	}
	const bellyBelow = lower > symbol.indices.length * 0.55;
	//! На високому порозі черевце бемоля суцільне, а штиль товстий — у нижній половині лише ~51 % чорнила, і бемоль
	//! не впізнавався (ключ губився). Тоді його видно за профілем: угорі вузький штиль, унизу широке черевце
	const medianWidth = (from: number, to: number) => {
		const widths: number[] = [];
		for (let y = Math.round(from); y <= Math.round(to); y++) {
			const left = rowMin.get(y);
			const right = rowMax.get(y);
			widths.push(left === undefined || right === undefined ? 0 : right - left + 1);
		}
		widths.sort((a, b) => a - b);
		return widths[Math.floor(widths.length / 2)] ?? 0;
	};
	const stemOverBelly =
		medianWidth(symbol.minY, symbol.minY + h * 0.35) <= s * 0.5 &&
		medianWidth(symbol.minY + h * 0.5, symbol.minY + h * 0.9) >= s * 0.7;

	const long = strokes.filter((stroke) => stroke.length >= longest * 0.7);
	if ((bellyBelow || stemOverBelly) && long[0] && long[0].x0 - symbol.minX <= s * 0.3) {
		if (w > s * 1.3 * long.length) return [];
		// The belly of each flat: the lowest row with ink right of its stroke
		//! Рядок рахується від 2 px: однопіксельний «хвостик» під черевцем (рештка лінії) зсував бемоль на крок нижче
		return long.map((stroke) => {
			const inkRight = new Map<number, number>();
			for (const index of symbol.indices) {
				const x = index % rw;
				const y = Math.floor(index / rw);
				if (x >= stroke.x0 && x <= stroke.x0 + s * 0.9)
					inkRight.set(y, (inkRight.get(y) ?? 0) + 1);
			}
			let bottom = symbol.minY;
			for (const [y, count] of inkRight) if (count >= 2) bottom = Math.max(bottom, y);
			return { kind: '♭' as const, centreY: bottom - s * 0.5 };
		});
	}
	if (!bellyBelow && long.length === 2 && w <= s * 1.3) {
		return [{ kind: '♯', centreY: (symbol.minY + symbol.maxY) / 2 }];
	}
	return [];
}

/** The binarization threshold the clef and key signature are also read at, whatever the sensitivity slider says */
const REFERENCE_SENSITIVITY = 0.5;

/**
 * The fullest of the key signatures one staff got at different thresholds: the first one counts, and a
 * reading of the same kind with more signs replaces it (a sign is lost more easily than invented).
 */
function strongerKeySignature(readings: readonly KeySignature[]): KeySignature {
	let best: KeySignature = readings[0] ?? { accidental: null, count: 0 };
	for (const reading of readings.slice(1)) {
		const sameKind = best.accidental === null || reading.accidental === best.accidental;
		if (sameKind && reading.count > best.count) best = reading;
	}
	return best;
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
		const signs = classifyKeySymbol(symbol, rw, s);
		if (signs.length === 0) break;

		let stop = false;
		for (const sign of signs) {
			if (accidental && sign.kind !== accidental) {
				stop = true;
				break;
			}
			//! Знак при ключі стоїть на стандартній висоті (перший бемоль — Сі, перший дієз — Фа). Без цієї перевірки ♯ перед
			//! акордом одразу після ключа вважався знаком при ключі
			const expected = keySignatureStep(sign.kind, count, clef);
			const actual = resolveStaffStepFromY(sign.centreY + yMin, staff);
			if (expected === null || Math.abs(actual - expected) > (count === 0 ? 0 : 1)) {
				stop = true;
				break;
			}
			accidental = sign.kind;
			count++;
		}
		if (stop) break;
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
	//! Без «закриття» щілин: воно заповнювало й кути між штилем, голівкою та лінією, голівка виходила на 70 % вищою
	//! й ставала «акордом». Розірване кільце порожньої голівки знаходить пошук від штиля (findHeadsAtStems)
	const holes = fillSmallHoles(withLines, rw, rh, Math.round(s * s * 0.6));
	const isHole = (i: number) => holes[i] === 1 && withLines[i] !== 1;
	const filled = new Uint8Array(rw * rh);
	for (let i = 0; i < rw * rh; i++) {
		filled[i] = (original[i] ?? 0) | (isHole(i) ? 1 : 0);
	}
	//! Лінія стану крізь порожню голівку ділить її дірку надвоє, і після видалення лінії в голівці лишалась порожня смуга:
	//! нижня половина голівки губилась, акорд «До + Ля» ставав одним «Сі». Піксель лінії між діркою зверху й знизу — голівка
	const lineReach = Math.ceil(staff.lineThickness) + 1;
	for (let y = 1; y < rh - 1; y++) {
		for (let x = 0; x < rw; x++) {
			const i = y * rw + x;
			if (filled[i] === 1 || withLines[i] !== 1) continue;
			let above = false;
			let below = false;
			for (let k = 1; k <= lineReach && y - k >= 0 && !above; k++) above = isHole(i - k * rw);
			for (let k = 1; k <= lineReach && y + k < rh && !below; k++) below = isHole(i + k * rw);
			if (above && below) filled[i] = 1;
		}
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
	//! Вертикалі дієза (≈2,6 проміжку) пошук від штиля брав за штиль і знаходив поруч «акорд» зі зсувом на крок.
	//! Тому знаки й цифри розміру тимчасово стираються з зображення на час цього пошуку
	const hidden = [...timeSignature, ...signs.pixels].map(
		(index) => (Math.floor(index / rw) + yMin) * width + (index % rw) + xMin,
	);
	const saved = hidden.map((index) => cleanedBinary[index] ?? 0);
	for (const index of hidden) cleanedBinary[index] = 0;
	let fromStems: DetectedNotehead[];
	try {
		fromStems = findHeadsAtStems(
			cleanedBinary,
			width,
			height,
			staff,
			staffIndex,
			{ xMin, xMax, yMin, yMax },
			noteheads,
		);
	} finally {
		hidden.forEach((index, i) => {
			cleanedBinary[index] = saved[i] ?? 0;
		});
	}
	return [...noteheads, ...fromStems].sort((a, b) => a.x - b.x);
}

/**
 * The clef at the start of a staff: a treble clef reaches above the top line and below the bottom line,
 * a bass clef stays inside the upper part of the staff. Thin vertical strokes (the system line of a grand
 * staff) and dots are left out. Without any clef ink the staff counts as treble.
 */
export function detectClef(
	binary: Uint8Array,
	width: number,
	height: number,
	staff: StaffSystem,
): OmrClefType {
	return findClefSign(binary, width, height, staff) ?? 'treble';
}

/** The clef at the start of a staff, or null when no clef ink is found there (see `detectClef`) */
function findClefSign(
	binary: Uint8Array,
	width: number,
	height: number,
	staff: StaffSystem,
): OmrClefType | null {
	const s = staff.lineSpacing;
	const xMin = Math.max(0, staff.xStart);
	const xMax = Math.min(width - 1, staff.xStart + Math.round(s * HEADER_CLEF_SPACINGS));
	const yMin = Math.max(0, staff.topY - Math.round(s * 3));
	const yMax = Math.min(height - 1, staff.bottomY + Math.round(s * 3));
	if (xMax <= xMin || yMax <= yMin) return null;

	const rw = xMax - xMin + 1;
	const rh = yMax - yMin + 1;
	const mask = new Uint8Array(rw * rh);
	for (let y = 0; y < rh; y++) {
		for (let x = 0; x < rw; x++) mask[y * rw + x] = binary[(y + yMin) * width + x + xMin] ?? 0;
	}

	let top = Infinity;
	let bottom = -Infinity;
	for (const part of labelComponents(mask, rw, rh)) {
		if (part.maxX - part.minX + 1 <= s * 0.4 || part.indices.length < s * s * 0.3) continue;
		//! Фігурна дужка системи охоплює обидва стани: вона вища за ключ і впирається в межі зони пошуку,
		//! а скрипковий ключ (~7 проміжків) уміщується в зону повністю
		const partHeight = part.maxY - part.minY + 1;
		const isBrace = partHeight > s * 5 && part.maxX - part.minX + 1 < s * 1.5;
		if (partHeight > s * 9 || isBrace || part.minY === 0 || part.maxY === rh - 1) continue;
		top = Math.min(top, part.minY + yMin);
		bottom = Math.max(bottom, part.maxY + yMin);
	}
	if (!Number.isFinite(top)) return null;
	const reachesOut = top < staff.topY - s * 0.5 || bottom > staff.bottomY + s * 0.5;
	return reachesOut ? 'treble' : 'bass';
}

export interface ClefChange {
	/** Left and right edge of the clef sign; notes right of `xEnd` are read in the new clef */
	xStart: number;
	xEnd: number;
	clef: OmrClefType;
}

/**
 * Clef changes inside a staff (piano music often switches the lower staff between clefs). A treble clef
 * is a tall sign reaching above the top line and below the bottom line; a bass clef sits in the upper
 * part of the staff with its two dots to the right. Removing the staff lines cuts clefs into pieces, so
 * the pieces are joined by a small vertical dilation first; the dots are looked up on the original mask.
 */
export function findClefChanges(
	binary: Uint8Array,
	width: number,
	height: number,
	staff: StaffSystem,
	heads: readonly DetectedNotehead[] = [],
	keyCount = 0,
): ClefChange[] {
	const s = staff.lineSpacing;
	//! Знаки при ключі (≈1 проміжок кожен) йдуть одразу за ключем — зміни ключа серед них не буває. На низькому порозі
	//! бемоль при ключі з уламками сусіднього бемоля поруч («крапки») виглядав як басовий ключ, і весь рядок читався в басовому
	const xMin = Math.max(0, staff.xStart + Math.round(s * (HEADER_CLEF_SPACINGS + keyCount * 1.1)));
	const xMax = Math.min(width - 1, staff.xEnd);
	const yMin = Math.max(0, staff.topY - Math.round(s * 3));
	const yMax = Math.min(height - 1, staff.bottomY + Math.round(s * 3));
	if (xMax <= xMin || yMax <= yMin) return [];

	const rw = xMax - xMin + 1;
	const rh = yMax - yMin + 1;
	const mask = new Uint8Array(rw * rh);
	for (let y = 0; y < rh; y++) {
		for (let x = 0; x < rw; x++) mask[y * rw + x] = binary[(y + yMin) * width + x + xMin] ?? 0;
	}
	const joinHeight = Math.max(3, Math.round(staff.lineThickness * 2) + 1);
	const joined = dilate(mask, rw, rh, 1, joinHeight);
	const dots = labelComponents(mask, rw, rh).filter(
		(c) =>
			c.indices.length <= s * s * 0.5 &&
			c.maxX - c.minX + 1 <= s * 0.7 &&
			c.maxY - c.minY + 1 <= s * 0.7,
	);

	const changes: ClefChange[] = [];
	for (const sign of labelComponents(joined, rw, rh)) {
		const w = sign.maxX - sign.minX + 1;
		const h = sign.maxY - sign.minY + 1;
		const top = sign.minY + yMin;
		const bottom = sign.maxY + yMin;

		//! Скрипковий ключ помітно виходить за стан і вгору, і вниз та щільно залитий; групи нот зі штилями й акорди —
		//! розріджені (≈0,4) або ледь торкаються однієї з меж
		const fill = sign.indices.length / (w * h);
		const isTreble =
			h >= s * 4.2 &&
			h <= s * 8 &&
			w >= s * 1 &&
			w <= s * 3 &&
			top <= staff.topY - s * 0.7 &&
			bottom >= staff.bottomY + s * 0.8 &&
			fill >= 0.5;

		//! Басовий ключ — близько 3 проміжків заввишки; пунктирний акорд у верхній частині стану (теж «з крапками») — нижчий.
		//! Тіло ключа ширше за 1,3 проміжку, а бемоль (≈1 проміжок) з уламками поруч — ні
		const looksLikeBassBody =
			h >= s * 2.4 &&
			h <= s * 3.6 &&
			w >= s * 1.3 &&
			w <= s * 2.8 &&
			Math.abs(top - staff.topY) <= s * 0.5 &&
			bottom <= staff.bottomY + s * 0.3;
		const dotsRight = looksLikeBassBody
			? dots.filter((dot) => {
					const dx = dot.minX - sign.maxX;
					const dotY = (dot.minY + dot.maxY) / 2 + yMin;
					return (
						dx >= 0 && dx <= s * 1.2 && dotY >= staff.topY && dotY <= staff.topY + s * 2.2
					);
				}).length
			: 0;
		const isBass = looksLikeBassBody && dotsRight >= 2;

		if (!isTreble && !isBass) continue;
		//! Нота зі штилем, акцентом і вʼязкою після склеювання теж виходить за стан; але в знаку ключа немає голівки ноти
		const containsHead = heads.some(
			(head) =>
				head.x >= sign.minX + xMin &&
				head.x <= sign.maxX + xMin &&
				head.y >= top &&
				head.y <= bottom,
		);
		if (containsHead) continue;
		changes.push({
			xStart: sign.minX + xMin,
			xEnd: sign.maxX + xMin + (isBass ? Math.round(s * 1.2) : 0),
			clef: isTreble ? 'treble' : 'bass',
		});
	}
	return changes.sort((a, b) => a.xStart - b.xStart);
}

/** The clef a note at `x` is read in: the last change left of it, or the clef at the start of the staff */
export function clefAt(
	x: number,
	startClef: OmrClefType,
	changes: readonly ClefChange[],
): OmrClefType {
	let clef = startClef;
	for (const change of changes) {
		if (change.xEnd < x) clef = change.clef;
	}
	return clef;
}

function isStaffIncluded(mode: OmrClefMode, clef: OmrClefType): boolean {
	return mode === 'both' || mode === clef;
}

/**
 * End-to-end sheet music recognition pipeline.
 */
export function recognizeSheetNotes(
	imageData: { data: Uint8ClampedArray; width: number; height: number },
	options: OmrRecognizeOptions = {},
): RecognizedSheetResult {
	//! Дрібний скан (≈5 px між лініями) збільшуємо перед розпізнаванням: на ньому вікно, що прибирає тонкі штрихи, не тонше
	//! за штиль, тож штиль лишався при голівці, пляма виходила вдвічі вищою й «ділилась» на акорд (Сі♭ → «До / Ля»)
	const { width, height, data } = imageData;
	const probe = detectStaffSystems(
		binarizeImageData(data, width, height, options.sensitivity ?? 0.5),
		width,
		height,
	);
	const spacings = probe.map((staff) => staff.lineSpacing).sort((a, b) => a - b);
	const factor = normalizeFactorFor(spacings[Math.floor(spacings.length / 2)] ?? 0);
	if (factor === 1) return recognizeAtNativeScale(imageData, options);
	const resized = resizeImageData(
		imageData,
		Math.round(width * factor),
		Math.round(height * factor),
	);
	return scaleRecognition(recognizeAtNativeScale(resized, options), factor);
}

function recognizeAtNativeScale(
	imageData: { data: Uint8ClampedArray; width: number; height: number },
	options: OmrRecognizeOptions,
): RecognizedSheetResult {
	const { width, height, data } = imageData;
	const sensitivity = options.sensitivity ?? 0.5;
	const clefMode = options.clefMode ?? 'both';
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
	//! Голівка належить найближчому стану (акорди нижнього стану на додаткових лінійках потрапляли в зону верхнього),
	//! а голівка за межами стану мусить мати додаткові лінійки (динаміка, аплікатура, номери тактів їх не мають)
	const centres = staves.map((staff) => (staff.topY + staff.bottomY) / 2);
	const nearestStaff = (y: number) =>
		centres.reduce(
			(best, centre, index) =>
				Math.abs(y - centre) < Math.abs(y - (centres[best] ?? Infinity)) ? index : best,
			0,
		);
	const headsPerStaff = staves.map((staff, staffIndex) =>
		detectNoteheadsInStaff(cleaned, width, height, staff, staffIndex, {
			sensitivity: options.sensitivity,
			withStaffLines: binary,
			accidentalsOut: accidentalsPerStaff[staffIndex],
		}).filter(
			(head) =>
				nearestStaff(head.y) === staffIndex &&
				hasRequiredLedgerLines(cleaned, width, height, head, staff),
		),
	);
	//! Повзунок чутливості підбирають під голівки, а на крайніх значеннях знаки ключа зливаються (0,7+) або рвуться (0,3−).
	//! Тому ключ і знаки при ключі читаються ще й на опорному порозі 0,5
	const reference =
		sensitivity === REFERENCE_SENSITIVITY
			? cleaned
			: removeStaffLines(
					binarizeImageData(data, width, height, REFERENCE_SENSITIVITY),
					width,
					height,
					staves,
				);

	//! Ключ кожного стану визначається за зображенням; кнопки ключа лише вибирають, які стани підписувати.
	//! Раніше режим «обидва» чергував ключі за номером стану, і один пропущений стан перевертав усі наступні.
	//! Якщо на вибраному порозі ключа не видно (злився з дужкою системи), береться опорний поріг, а не «скрипковий» навмання
	const clefs = staves.map(
		(staff) =>
			findClefSign(cleaned, width, height, staff) ??
			findClefSign(reference, width, height, staff) ??
			'treble',
	);

	//! Знаки при ключі однакові для всієї партитури: тонкі бемолі на низькій роздільності знаходяться не в кожному рядку.
	//! Для кожного стану беремо повніше з прочитань на вибраному й опорному порогах
	const keyBinaries = reference === cleaned ? [cleaned] : [cleaned, reference];
	const keySignatures = unifyKeySignatures(
		staves.map((staff, staffIndex) =>
			strongerKeySignature(
				keyBinaries.map((keyBinary) =>
					detectKeySignature(
						keyBinary,
						width,
						height,
						staff,
						headsPerStaff[staffIndex]?.[0]?.x ?? staff.xEnd,
						clefs[staffIndex] ?? 'treble',
					),
				),
			),
		),
	);

	//! Ключ може змінитися посеред рядка (нижній стан фортепіано): ноти після знака ключа читаються новим ключем
	const clefChanges = staves.map((staff, staffIndex) =>
		findClefChanges(
			cleaned,
			width,
			height,
			staff,
			headsPerStaff[staffIndex] ?? [],
			keySignatures[staffIndex]?.count ?? 0,
		),
	);

	staves.forEach((staff, staffIndex) => {
		const startClef = clefs[staffIndex] ?? 'treble';
		const changes = clefChanges[staffIndex] ?? [];
		const clefOf = (x: number) => clefAt(x, startClef, changes);

		// Parts of a clef sign are not notes; the clef buttons choose notes by the clef they are read in
		const noteheads = (headsPerStaff[staffIndex] ?? []).filter(
			(head) =>
				!changes.some((change) => head.x >= change.xStart && head.x <= change.xEnd) &&
				isStaffIncluded(clefMode, clefOf(head.x)),
		);
		if (noteheads.length === 0) return;
		const key = keySignatures[staffIndex];
		const s = staff.lineSpacing;
		const rulerY = Math.round(staff.bottomY + Math.max(28, s * 2.8));
		// Size in image pixels as if U = 1 (the converter divides by the canvas U). A stamp font is size * 2 * U,
		//! so 0,75 × проміжок дає шрифт ~1,5 проміжку: читабельно під нотою (0,38 давало дрібний текст ~0,7 проміжку)
		const suggestedSize = Math.max(4, Math.round(s * 0.75));

		//! Знак діє до кінця такту, а через лігу — і на ту саму ноту на початку наступного (раніше лише на ноту одразу після знака)
		const written = resolveBarAccidentals(
			noteheads,
			assignAccidentals(noteheads, accidentalsPerStaff[staffIndex] ?? [], s),
			findBarlines(cleaned, width, height, staff),
			(from, to) => isTiedBetween(cleaned, width, height, from, to, staff),
			s * 0.9,
		);
		//! Ноти акорду підписуються стовпчиком (верхня нота — на першій лінійці), а не одна поверх одної
		const chords = groupChords(noteheads, s * 0.9);
		const placements = layoutChordLabels(chords, {
			placement,
			firstLineY: rulerY,
			lineGap: Math.round(s * 2),
			noteGap: Math.round(s * 2.2),
		});

		placements.forEach(({ head: nh, x, y }, i) => {
			const clef = clefOf(nh.x);
			//! Випадковий знак перед нотою (♯, ♭, ♮) важливіший за знак при ключі
			const ownAccidental = written.get(nh);
			const noteName =
				ownAccidental === undefined
					? staffStepToNoteName(nh.staffStep, clef, notationSystem, key)
					: staffStepToNoteName(nh.staffStep, clef, notationSystem) + ownAccidental;

			recognizedNotes.push({
				id: `note_${staffIndex}_${i}_${nh.x}`,
				x: nh.x,
				y: nh.y,
				stampX: x,
				stampY: y,
				noteName,
				staffStep: nh.staffStep,
				clef,
				staffIndex,
				suggestedSize,
			});
		});

		// One ruler per label line: chords add lines below the first one
		if (placement === 'below-staff') {
			for (let row = 0; row < labelLineCount(chords); row++) {
				rulers.push({ id: createId('ruler_omr'), y: rulerY + row * Math.round(s * 2) });
			}
		}
	});

	return {
		staves,
		notes: recognizedNotes,
		rulers: rulers.length > 0 ? rulers : undefined,
		keySignatures,
		clefs,
		clefChanges,
	};
}
