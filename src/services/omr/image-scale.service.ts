import { RecognizedSheetResult } from './omr.types';

export interface RgbaImageData {
	data: Uint8ClampedArray;
	width: number;
	height: number;
}

/**
 * Every sheet is recognized at this line spacing. The thresholds depend on it in ways pixels round off
 * differently at each scale, and the app itself resizes photos (shorter side at least 1000 px), so the
 * same sheet came in at different scales and gave different notes
 */
export const TARGET_SPACING = 12;
const MIN_FACTOR = 0.5;
const MAX_FACTOR = 3;
// Close enough to the target: resampling would only blur the image
const SCALE_TOLERANCE = 0.08;

/**
 * The resize factor for a sheet with the given line spacing; 1 to keep it. Small scans are enlarged to the
 * target spacing; only huge photos (more than twice the target) are shrunk. Shrinking a normal sheet a
 * little lost notes, so sheets between the two are recognized as they are.
 */
export function normalizeFactorFor(lineSpacing: number): number {
	if (!(lineSpacing > 0)) return 1;
	if (lineSpacing >= TARGET_SPACING * (1 - SCALE_TOLERANCE) && lineSpacing <= TARGET_SPACING * 2)
		return 1;
	return Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, TARGET_SPACING / lineSpacing));
}

/** Bilinear enlargement of RGBA pixels by an integer factor */
export function upscaleImageData(image: RgbaImageData, factor: number): RgbaImageData {
	if (factor <= 1) return image;
	return resizeImageData(image, image.width * factor, image.height * factor);
}

/** Bilinear resampling of RGBA pixels to any size (what a canvas `drawImage` with smoothing does) */
export function resizeImageData(
	image: RgbaImageData,
	outWidth: number,
	outHeight: number,
): RgbaImageData {
	const { width, height, data } = image;
	if (outWidth === width && outHeight === height) return image;
	const out = new Uint8ClampedArray(outWidth * outHeight * 4);
	const scaleX = outWidth / width;
	const scaleY = outHeight / height;

	for (let y = 0; y < outHeight; y++) {
		// Sample at pixel centres so the resized image is not shifted by half a pixel
		const sy = Math.min(height - 1, Math.max(0, (y + 0.5) / scaleY - 0.5));
		const y0 = Math.floor(sy);
		const y1 = Math.min(height - 1, y0 + 1);
		const fy = sy - y0;
		for (let x = 0; x < outWidth; x++) {
			const sx = Math.min(width - 1, Math.max(0, (x + 0.5) / scaleX - 0.5));
			const x0 = Math.floor(sx);
			const x1 = Math.min(width - 1, x0 + 1);
			const fx = sx - x0;
			for (let c = 0; c < 4; c++) {
				const a = data[(y0 * width + x0) * 4 + c] ?? 0;
				const b = data[(y0 * width + x1) * 4 + c] ?? 0;
				const d = data[(y1 * width + x0) * 4 + c] ?? 0;
				const e = data[(y1 * width + x1) * 4 + c] ?? 0;
				const top = a + (b - a) * fx;
				const bottom = d + (e - d) * fx;
				out[(y * outWidth + x) * 4 + c] = top + (bottom - top) * fy;
			}
		}
	}
	return { data: out, width: outWidth, height: outHeight };
}

/** Brings a recognition made on an enlarged sheet back to the coordinates of the original */
export function scaleRecognition(
	result: RecognizedSheetResult,
	factor: number,
): RecognizedSheetResult {
	if (factor === 1) return result;
	const back = (value: number) => Math.round(value / factor);
	return {
		...result,
		staves: result.staves.map((staff) => ({
			...staff,
			linesY: staff.linesY.map(back),
			lineSpacing: Math.round((staff.lineSpacing / factor) * 10) / 10,
			lineThickness: Math.round((staff.lineThickness / factor) * 10) / 10,
			xStart: back(staff.xStart),
			xEnd: back(staff.xEnd),
			topY: back(staff.topY),
			bottomY: back(staff.bottomY),
		})),
		notes: result.notes.map((note) => ({
			...note,
			x: back(note.x),
			y: back(note.y),
			stampX: back(note.stampX),
			stampY: back(note.stampY),
			suggestedSize: Math.max(1, back(note.suggestedSize)),
		})),
		rulers: result.rulers?.map((ruler) => ({ ...ruler, y: back(ruler.y) })),
		clefChanges: result.clefChanges?.map((changes) =>
			changes.map((change) => ({
				...change,
				xStart: back(change.xStart),
				xEnd: back(change.xEnd),
			})),
		),
	};
}
