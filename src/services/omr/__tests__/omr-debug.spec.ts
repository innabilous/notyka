// OMR debug harness (skipped by default). Run: OMR_DEBUG=1 pnpm vitest run src/services/omr/__tests__/omr-debug.spec.ts
// Optional OMR_SAMPLE=<png path>, OMR_ASCII=x0,y0,x1,y1 (dumps the cleaned binary). Writes ._ai/omr-samples/debug-out.png
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { it } from 'vitest';
import { binarizeImageData, detectStaffSystems } from '@/services/omr/staff-detector.service';
import { recognizeSheetNotes, removeStaffLines } from '@/services/omr/notehead-detector.service';
import { decodePng, encodePng, RgbaImage } from '@/services/omr/__tests__/png.test-utils';

const OUT_DIR = path.join(process.cwd(), '._ai', 'omr-samples');
const SAMPLE =
	process.env.OMR_SAMPLE ?? path.join(__dirname, 'fixtures', 'happy-birthday-screenshot.png');

/** The screenshot carries the app overlay (red labels, blue rulers): saturated pixels become paper */
function stripOverlay(image: RgbaImage): RgbaImage {
	const data = new Uint8ClampedArray(image.data);
	for (let i = 0; i < data.length; i += 4) {
		const r = data[i] ?? 0;
		const g = data[i + 1] ?? 0;
		const b = data[i + 2] ?? 0;
		if (Math.max(r, g, b) - Math.min(r, g, b) > 40) {
			data[i] = data[i + 1] = data[i + 2] = 255;
		}
	}
	return { ...image, data };
}

function rect(img: RgbaImage, x0: number, y0: number, x1: number, y1: number, rgb: number[]): void {
	const set = (x: number, y: number) => {
		if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
		const i = (y * img.width + x) * 4;
		img.data[i] = rgb[0] ?? 0;
		img.data[i + 1] = rgb[1] ?? 0;
		img.data[i + 2] = rgb[2] ?? 0;
		img.data[i + 3] = 255;
	};
	for (let x = x0; x <= x1; x++) {
		set(x, y0);
		set(x, y1);
	}
	for (let y = y0; y <= y1; y++) {
		set(x0, y);
		set(x1, y);
	}
}

it.runIf(process.env.OMR_DEBUG)('dumps the recognition of the sample', () => {
	const source = stripOverlay(decodePng(readFileSync(SAMPLE)));
	const sensitivity = Number(process.env.OMR_SENS ?? 0.5);
	const binary = binarizeImageData(source.data, source.width, source.height, sensitivity);
	const staves = detectStaffSystems(binary, source.width, source.height);
	const result = recognizeSheetNotes(source, {
		clefMode: 'treble',
		placement: 'below-note',
		sensitivity,
	});

	const box = process.env.OMR_ASCII?.split(',').map(Number);
	if (box && box.length === 4) {
		const cleaned = removeStaffLines(binary, source.width, source.height, staves);
		const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = box;
		for (let y = y0; y <= y1; y++) {
			let row = String(y).padStart(4) + ' ';
			for (let x = x0; x <= x1; x++) {
				const i = y * source.width + x;
				row += cleaned[i] ? '#' : binary[i] ? '-' : '.';
			}
			console.log(row);
		}
	}

	const out: RgbaImage = { ...source, data: new Uint8ClampedArray(source.data) };
	for (const s of staves) {
		for (const y of s.linesY) rect(out, s.xStart, y, s.xEnd, y, [0, 170, 0]);
	}
	for (const n of result.notes) {
		rect(out, n.x - 7, n.y - 6, n.x + 7, n.y + 6, [230, 0, 0]);
	}
	mkdirSync(OUT_DIR, { recursive: true });
	writeFileSync(path.join(OUT_DIR, 'debug-out.png'), encodePng(out));

	console.log(
		JSON.stringify(
			{
				staves: staves.map((s) => ({
					lines: s.linesY,
					d: s.lineSpacing,
					t: s.lineThickness,
					x: [s.xStart, s.xEnd],
				})),
				keys: result.keySignatures?.map((k) => `${k.count}${k.accidental ?? ''}`),
				notes: result.notes.map(
					(n) => `${n.staffIndex}:${n.x},${n.y} step ${n.staffStep} ${n.noteName}`,
				),
			},
			null,
			1,
		),
	);
});
