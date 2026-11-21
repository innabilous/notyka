import { DEFAULT_NOTE_NAMING_SYSTEM } from '@/constants/stamps.constants';
import { createId } from '@/helpers/id.helpers';
import { resolveStaffStepFromY, staffStepToNoteName } from '@/helpers/omr-pitch.helpers';
import { RulerItem } from '@/types/editor.types';
import {
	DetectedNotehead,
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

interface ComponentBlob {
	pixels: { x: number; y: number }[];
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
}

/**
 * Finds connected dark pixel components in a bounding region using breadth-first search.
 */
function findConnectedComponents(
	binary: Uint8Array,
	width: number,
	height: number,
	region: { xMin: number; xMax: number; yMin: number; yMax: number },
): ComponentBlob[] {
	const blobs: ComponentBlob[] = [];

	const xMin = Math.max(0, region.xMin);
	const xMax = Math.min(width - 1, region.xMax);
	const yMin = Math.max(0, region.yMin);
	const yMax = Math.min(height - 1, region.yMax);
	if (xMax < xMin || yMax < yMin) return blobs;

	//! Буфери розміром з область стану, а не з усе зображення: раніше на кожен стан виділялось ~9 байтів × усі пікселі
	const regionWidth = xMax - xMin + 1;
	const regionSize = regionWidth * (yMax - yMin + 1);
	const visited = new Uint8Array(regionSize);
	const queueX = new Int32Array(regionSize);
	const queueY = new Int32Array(regionSize);
	const localIndex = (x: number, y: number) => (y - yMin) * regionWidth + (x - xMin);

	for (let startY = yMin; startY <= yMax; startY++) {
		for (let startX = xMin; startX <= xMax; startX++) {
			const startIdx = startY * width + startX;
			const startLocal = localIndex(startX, startY);
			if (binary[startIdx] !== 1 || visited[startLocal] === 1) continue;

			visited[startLocal] = 1;
			let qHead = 0;
			let qTail = 0;
			queueX[qTail] = startX;
			queueY[qTail] = startY;
			qTail++;

			const pixels: { x: number; y: number }[] = [];
			let cMinX = startX;
			let cMaxX = startX;
			let cMinY = startY;
			let cMaxY = startY;

			while (qHead < qTail) {
				const cx = queueX[qHead] ?? 0;
				const cy = queueY[qHead] ?? 0;
				qHead++;

				pixels.push({ x: cx, y: cy });
				if (cx < cMinX) cMinX = cx;
				if (cx > cMaxX) cMaxX = cx;
				if (cy < cMinY) cMinY = cy;
				if (cy > cMaxY) cMaxY = cy;

				// Check 4-connected neighbors
				const neighbors = [
					[cx + 1, cy],
					[cx - 1, cy],
					[cx, cy + 1],
					[cx, cy - 1],
				];

				for (const [nx, ny] of neighbors) {
					if (nx === undefined || ny === undefined) continue;
					if (nx < xMin || nx > xMax || ny < yMin || ny > yMax) continue;
					const nIdx = ny * width + nx;
					const nLocal = localIndex(nx, ny);
					if (binary[nIdx] === 1 && visited[nLocal] === 0) {
						visited[nLocal] = 1;
						queueX[qTail] = nx;
						queueY[qTail] = ny;
						qTail++;
					}
				}
			}

			if (pixels.length >= 6) {
				blobs.push({
					pixels,
					minX: cMinX,
					maxX: cMaxX,
					minY: cMinY,
					maxY: cMaxY,
				});
			}
		}
	}

	return blobs;
}

/**
 * Distinguishes accidental flat symbols (b) from musical notes.
 * In a flat, the vertical stem points UP on the LEFT of the loop.
 * In standard notes, a stem pointing UP is strictly on the RIGHT of the notehead.
 */
function isAccidentalFlat(blob: ComponentBlob, spacing: number): boolean {
	const bWidth = blob.maxX - blob.minX + 1;
	const bHeight = blob.maxY - blob.minY + 1;

	if (bHeight < spacing * 1.4 || bWidth > spacing * 1.5) {
		return false;
	}

	const bottomThirdY = blob.maxY - Math.round(spacing * 0.9);
	let bellySumX = 0;
	let bellyCount = 0;
	let stemSumX = 0;
	let stemCount = 0;

	for (const p of blob.pixels) {
		if (p.y >= bottomThirdY) {
			bellySumX += p.x;
			bellyCount++;
		} else if (p.y <= blob.minY + Math.round(spacing * 0.8)) {
			stemSumX += p.x;
			stemCount++;
		}
	}

	if (bellyCount === 0 || stemCount === 0) return false;

	const bellyCenterX = bellySumX / bellyCount;
	const stemCenterX = stemSumX / stemCount;

	return stemCenterX < bellyCenterX - Math.max(1.2, spacing * 0.1);
}

/**
 * Detects noteheads in a single staff system, supporting quarter, 8th, 16th, beamed groups, and half/whole notes.
 */
export function detectNoteheadsInStaff(
	cleanedBinary: Uint8Array,
	width: number,
	height: number,
	staff: StaffSystem,
	staffIndex: number,
	_options?: { sensitivity?: number },
): DetectedNotehead[] {
	const spacing = staff.lineSpacing;
	// Header margin: Clef (+ time signature on staff 0)
	const headerMargin =
		staffIndex === 0
			? Math.max(40, Math.round(spacing * 4.2))
			: Math.max(28, Math.round(spacing * 3.1));

	const region = {
		xMin: Math.max(0, staff.xStart + headerMargin),
		xMax: Math.min(width - 1, staff.xEnd - Math.round(spacing * 0.4)),
		yMin: Math.max(0, staff.topY - Math.round(spacing * 3.2)),
		yMax: Math.min(height - 1, staff.bottomY + Math.round(spacing * 3.2)),
	};

	const blobs = findConnectedComponents(cleanedBinary, width, height, region);
	const noteheads: DetectedNotehead[] = [];

	const minNoteWidth = Math.max(4, Math.round(spacing * 0.52));
	const maxSingleNoteWidth = Math.round(spacing * 2.0);
	const minNoteArea = Math.max(5, Math.round(spacing * spacing * 0.08));

	for (const blob of blobs) {
		const bWidth = blob.maxX - blob.minX + 1;
		const bHeight = blob.maxY - blob.minY + 1;

		if (blob.pixels.length < minNoteArea) continue;

		// 1. Rejection filters
		if (bWidth <= 2) continue; // Thin vertical barlines
		if (bHeight < spacing * 0.45 && bWidth < spacing * 0.9) continue; // Rhythm dots, secondary beam stubs, noise
		if (bHeight > spacing * 4.5) continue; // Large clef/system brackets
		if (isAccidentalFlat(blob, spacing)) continue;

		// 2. Beamed groups (multiple 8th/16th notes joined by beams)
		if (bWidth > maxSingleNoteWidth) {
			if (bHeight > spacing * 5.5) continue;

			// Find whether beam is at top or bottom (row with most dark pixels)
			const rowCounts = new Map<number, number>();
			for (const p of blob.pixels) {
				rowCounts.set(p.y, (rowCounts.get(p.y) ?? 0) + 1);
			}
			let maxRowCount = 0;
			let beamRowY = blob.minY;
			for (const [y, cnt] of rowCounts.entries()) {
				if (cnt > maxRowCount) {
					maxRowCount = cnt;
					beamRowY = y;
				}
			}
			const isBeamAtTop = beamRowY < blob.minY + bHeight / 2;

			// Find note stem columns via column projection profile
			const colCounts = new Int32Array(bWidth);
			for (const p of blob.pixels) {
				colCounts[p.x - blob.minX]++;
			}

			const noteSliceH = Math.max(3, Math.round(spacing * 0.65));
			const minColPeak = Math.max(5, Math.round(spacing * 0.9));

			for (let lx = 1; lx < bWidth - 1; lx++) {
				if (
					colCounts[lx] >= minColPeak &&
					colCounts[lx] >= colCounts[lx - 1] &&
					colCounts[lx] >= colCounts[lx + 1]
				) {
					const noteX = blob.minX + lx;
					const colPixels = blob.pixels.filter(
						(p) => Math.abs(p.x - noteX) <= Math.max(2, Math.round(spacing * 0.35)),
					);

					let colMinY = height;
					let colMaxY = 0;
					for (const p of colPixels) {
						if (p.y < colMinY) colMinY = p.y;
						if (p.y > colMaxY) colMaxY = p.y;
					}

					const targetPixels = colPixels.filter((p) =>
						isBeamAtTop ? p.y >= colMaxY - noteSliceH : p.y <= colMinY + noteSliceH,
					);

					if (targetPixels.length >= 4) {
						const avgX = targetPixels.reduce((a, b) => a + b.x, 0) / targetPixels.length;
						const avgY = targetPixels.reduce((a, b) => a + b.y, 0) / targetPixels.length;
						const step = resolveStaffStepFromY(avgY, staff);
						if (step >= -6 && step <= 14) {
							noteheads.push({
								x: Math.round(avgX),
								y: Math.round(avgY),
								width: Math.max(minNoteWidth, Math.round(spacing * 0.9)),
								height: Math.max(minNoteWidth, Math.round(spacing * 0.8)),
								staffStep: step,
								staffIndex,
								isFilled: true,
							});
							// Skip past this notehead horizontally
							lx += Math.max(2, Math.round(spacing * 0.65));
						}
					}
				}
			}
			continue;
		}

		// 3. Single notes (quarter, single 8th with flag, half, whole)
		if (bWidth < minNoteWidth) continue;

		let centerX = 0;
		let centerY = 0;
		let isFilled = true;

		if (bHeight > spacing * 1.3) {
			const rowWidths = new Map<number, number>();
			const rowMinXs = new Map<number, number>();
			const rowMaxXs = new Map<number, number>();
			let maxRowWidth = 0;

			for (const p of blob.pixels) {
				const minX = Math.min(rowMinXs.get(p.y) ?? p.x, p.x);
				const maxX = Math.max(rowMaxXs.get(p.y) ?? p.x, p.x);
				rowMinXs.set(p.y, minX);
				rowMaxXs.set(p.y, maxX);
				const w = maxX - minX + 1;
				rowWidths.set(p.y, w);
				if (w > maxRowWidth) maxRowWidth = w;
			}

			let bottomCount = 0;
			let topCount = 0;
			const midY = (blob.minY + blob.maxY) / 2;
			for (const p of blob.pixels) {
				if (p.y > midY) bottomCount++;
				else topCount++;
			}

			const noteAtBottom = bottomCount >= topCount;
			const minHeadRowWidth = Math.max(2, Math.round(maxRowWidth * 0.45));
			let headYMin = blob.minY;
			let headYMax = blob.maxY;

			if (noteAtBottom) {
				headYMax = blob.maxY;
				headYMin = blob.maxY;
				let thinCount = 0;
				for (let y = blob.maxY; y >= blob.minY; y--) {
					const w = rowWidths.get(y) ?? 0;
					if (w >= minHeadRowWidth) {
						headYMin = y;
						thinCount = 0;
					} else {
						thinCount++;
						if (thinCount >= 2 && headYMax - y >= Math.round(spacing * 0.45)) {
							break;
						}
					}
				}
			} else {
				headYMin = blob.minY;
				headYMax = blob.minY;
				let thinCount = 0;
				for (let y = blob.minY; y <= blob.maxY; y++) {
					const w = rowWidths.get(y) ?? 0;
					if (w >= minHeadRowWidth) {
						headYMax = y;
						thinCount = 0;
					} else {
						thinCount++;
						if (thinCount >= 2 && y - headYMin >= Math.round(spacing * 0.45)) {
							break;
						}
					}
				}
			}

			centerY = (headYMin + headYMax) / 2;

			let headMinX = blob.maxX;
			let headMaxX = blob.minX;
			for (const p of blob.pixels) {
				if (p.y >= headYMin && p.y <= headYMax) {
					if (p.x < headMinX) headMinX = p.x;
					if (p.x > headMaxX) headMaxX = p.x;
				}
			}
			centerX = headMaxX >= headMinX ? (headMinX + headMaxX) / 2 : (blob.minX + blob.maxX) / 2;
		} else {
			// Note without tall stem (whole note, half note without stem)
			let sumX = 0;
			let sumY = 0;
			for (const p of blob.pixels) {
				sumX += p.x;
				sumY += p.y;
			}
			centerX = sumX / blob.pixels.length;
			centerY = sumY / blob.pixels.length;

			const approxArea = bWidth * bHeight;
			isFilled = approxArea > 0 ? blob.pixels.length / approxArea > 0.45 : true;
		}

		const step = resolveStaffStepFromY(centerY, staff);
		if (step < -6 || step > 14) continue;

		noteheads.push({
			x: Math.round(centerX),
			y: Math.round(centerY),
			width: bWidth,
			height: Math.min(bHeight, Math.round(spacing * 1.2)),
			staffStep: step,
			staffIndex,
			isFilled,
		});
	}

	// Sort left to right
	noteheads.sort((a, b) => a.x - b.x);

	// Deduplicate items very close together
	const deduplicated: DetectedNotehead[] = [];
	for (const note of noteheads) {
		const prev = deduplicated[deduplicated.length - 1];
		if (prev && Math.abs(prev.x - note.x) < spacing * 0.8) {
			continue;
		}
		deduplicated.push(note);
	}

	return deduplicated;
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

	staves.forEach((staff, staffIndex) => {
		let clef: OmrClefType = 'treble';
		if (clefMode === 'bass') {
			clef = 'bass';
		} else if (clefMode === 'grand-staff') {
			clef = staffIndex % 2 === 0 ? 'treble' : 'bass';
		}

		const noteheads = detectNoteheadsInStaff(cleaned, width, height, staff, staffIndex, options);
		const staffNotes: RecognizedNote[] = [];

		const rulerY = Math.round(staff.bottomY + Math.max(28, staff.lineSpacing * 2.8));

		for (let i = 0; i < noteheads.length; i++) {
			const nh = noteheads[i];
			if (!nh) continue;

			const noteName = staffStepToNoteName(nh.staffStep, clef, notationSystem);
			// Stamp font is rendered with font-size = stamp.size * 2, so 0.38 * lineSpacing yields
			// font size equal to ~0.76 * lineSpacing (matching the visual notehead dimensions)
			const suggestedSize = Math.max(4, Math.round(staff.lineSpacing * 0.38));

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
	};
}
