import { StaffSystem } from './omr.types';

/**
 * Converts RGBA pixels to a binary mask where 1 represents dark ink and 0 represents light background.
 * Uses Otsu's optimal thresholding with sensitivity scaling.
 */
export function binarizeImageData(
	pixels: Uint8ClampedArray,
	width: number,
	height: number,
	sensitivity = 0.5,
): Uint8Array {
	const totalPixels = width * height;
	const binary = new Uint8Array(totalPixels);
	const grayscale = new Uint8Array(totalPixels);
	const histogram = new Uint32Array(256);

	// 1. Convert to grayscale and build histogram
	for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
		const r = pixels[p] ?? 255;
		const g = pixels[p + 1] ?? 255;
		const b = pixels[p + 2] ?? 255;
		const a = pixels[p + 3] ?? 255;

		// Alpha blending with white background if semi-transparent
		const alpha = a / 255;
		const blendedR = Math.round(r * alpha + 255 * (1 - alpha));
		const blendedG = Math.round(g * alpha + 255 * (1 - alpha));
		const blendedB = Math.round(b * alpha + 255 * (1 - alpha));

		const gray = Math.round(0.299 * blendedR + 0.587 * blendedG + 0.114 * blendedB);
		grayscale[i] = gray;
		histogram[gray] = (histogram[gray] ?? 0) + 1;
	}

	// 2. Otsu's thresholding to find optimal separation between background and foreground
	let sum = 0;
	for (let t = 0; t < 256; t++) {
		sum += t * (histogram[t] ?? 0);
	}

	let sumB = 0;
	let weightB = 0;
	let maxVariance = 0;
	let otsuThreshold = 128;

	for (let t = 0; t < 256; t++) {
		const count = histogram[t] ?? 0;
		weightB += count;
		if (weightB === 0) continue;

		const weightF = totalPixels - weightB;
		if (weightF === 0) break;

		sumB += t * count;
		const meanB = sumB / weightB;
		const meanF = (sum - sumB) / weightF;

		const betweenVariance = weightB * weightF * (meanB - meanF) * (meanB - meanF);
		if (betweenVariance > maxVariance) {
			maxVariance = betweenVariance;
			otsuThreshold = t;
		}
	}

	// Adjust threshold with sensitivity (0 = more selective/darker, 1 = accepts lighter gray)
	const thresholdFactor = 0.75 + sensitivity * 0.5; // [0.75 .. 1.25]
	const finalThreshold = Math.min(245, Math.max(10, Math.round(otsuThreshold * thresholdFactor)));

	for (let i = 0; i < totalPixels; i++) {
		const g = grayscale[i] ?? 255;
		binary[i] = g < finalThreshold ? 1 : 0;
	}

	return binary;
}

/**
 * Computes horizontal projection profile (fraction of dark pixels per row).
 */
export function computeHorizontalProjection(
	binary: Uint8Array,
	width: number,
	height: number,
	xStart = 0,
	xEnd = width,
): Float32Array {
	const clampedStart = Math.max(0, Math.min(width - 1, xStart));
	const clampedEnd = Math.max(clampedStart + 1, Math.min(width, xEnd));
	const span = clampedEnd - clampedStart;
	const projection = new Float32Array(height);

	for (let y = 0; y < height; y++) {
		let count = 0;
		const rowOffset = y * width;
		for (let x = clampedStart; x < clampedEnd; x++) {
			count += binary[rowOffset + x] ?? 0;
		}
		projection[y] = count / span;
	}

	return projection;
}

interface DetectedPeak {
	y: number;
	density: number;
	thickness: number;
}

/**
 * Finds local horizontal line peaks in the projection profile.
 */
function findLinePeaks(projection: Float32Array, height: number): DetectedPeak[] {
	let mean = 0;
	let max = 0;
	for (let i = 0; i < height; i++) {
		const val = projection[i] ?? 0;
		mean += val;
		if (val > max) max = val;
	}
	mean /= height || 1;

	// Line threshold must be significantly higher than background average density
	const threshold = Math.max(0.15, mean * 1.5, max * 0.3);
	const peaks: DetectedPeak[] = [];
	let inPeak = false;
	let peakStart = 0;
	let peakSum = 0;
	let peakWeightSum = 0;
	let peakMax = 0;

	for (let y = 0; y < height; y++) {
		const val = projection[y] ?? 0;
		if (val >= threshold) {
			if (!inPeak) {
				inPeak = true;
				peakStart = y;
				peakSum = 0;
				peakWeightSum = 0;
				peakMax = 0;
			}
			peakSum += val;
			peakWeightSum += y * val;
			if (val > peakMax) peakMax = val;
		} else if (inPeak) {
			inPeak = false;
			const thickness = Math.max(1, y - peakStart);
			const centroidY = peakSum > 0 ? peakWeightSum / peakSum : (peakStart + y) / 2;
			peaks.push({
				y: Math.round(centroidY),
				density: peakMax,
				thickness,
			});
		}
	}

	if (inPeak) {
		const thickness = Math.max(1, height - peakStart);
		const centroidY = peakSum > 0 ? peakWeightSum / peakSum : (peakStart + height) / 2;
		peaks.push({
			y: Math.round(centroidY),
			density: peakMax,
			thickness,
		});
	}

	return peaks;
}

/**
 * Determines horizontal boundary [xStart, xEnd] where staff lines are active.
 */
function findStaffHorizontalSpan(
	binary: Uint8Array,
	width: number,
	linesY: number[],
): { xStart: number; xEnd: number } {
	const colDensity = new Float32Array(width);
	const lineCount = linesY.length || 1;

	for (let x = 0; x < width; x++) {
		let darkCount = 0;
		for (const y of linesY) {
			// Check pixel at line center and +/- 1px
			const idx = y * width + x;
			const p = (binary[idx] ?? 0) | (binary[idx - width] ?? 0) | (binary[idx + width] ?? 0);
			if (p === 1) darkCount++;
		}
		colDensity[x] = darkCount / lineCount;
	}

	let xStart = 0;
	let xEnd = width - 1;

	// Require a continuous run to avoid triggering on image borders or isolated noise
	const requiredRun = Math.max(4, Math.min(10, Math.round(width * 0.02)));
	let runStart = 0;
	for (let x = 0; x < width; x++) {
		if ((colDensity[x] ?? 0) >= 0.5) {
			runStart++;
			if (runStart >= requiredRun) {
				xStart = x - requiredRun + 1;
				break;
			}
		} else {
			runStart = 0;
		}
	}

	let runEnd = 0;
	for (let x = width - 1; x >= xStart; x--) {
		if ((colDensity[x] ?? 0) >= 0.5) {
			runEnd++;
			if (runEnd >= requiredRun) {
				xEnd = x + requiredRun - 1;
				break;
			}
		} else {
			runEnd = 0;
		}
	}

	return {
		xStart: Math.max(0, xStart),
		xEnd: Math.min(width - 1, xEnd),
	};
}

/**
 * Detects musical staff systems (supporting standard 5-line and beginner 3/4-line staves).
 */
export function detectStaffSystems(
	binary: Uint8Array,
	width: number,
	height: number,
): StaffSystem[] {
	if (width < 30 || height < 30) return [];

	const projection = computeHorizontalProjection(binary, width, height);
	const peaks = findLinePeaks(projection, height);

	if (peaks.length < 3) return [];

	const foundSystems: StaffSystem[] = [];
	let i = 0;

	while (i < peaks.length) {
		const pStart = peaks[i];
		if (!pStart) {
			i++;
			continue;
		}

		const currentLines = [pStart.y];
		const currentThicknesses = [pStart.thickness];
		let j = i + 1;
		let avgD = 0;

		while (j < peaks.length) {
			const prevY = currentLines[currentLines.length - 1] ?? 0;
			const curPeak = peaks[j];
			if (!curPeak) break;
			const dist = curPeak.y - prevY;

			if (currentLines.length === 1) {
				if (dist >= 4 && dist <= 40) {
					currentLines.push(curPeak.y);
					currentThicknesses.push(curPeak.thickness);
					avgD = dist;
					j++;
				} else {
					break;
				}
			} else {
				if (Math.abs(dist - avgD) <= Math.max(2, avgD * 0.28)) {
					currentLines.push(curPeak.y);
					currentThicknesses.push(curPeak.thickness);
					const firstY = currentLines[0] ?? 0;
					const lastY = currentLines[currentLines.length - 1] ?? 0;
					avgD = (lastY - firstY) / (currentLines.length - 1);
					j++;
					if (currentLines.length === 5) break; // Standard staff maximum is 5 lines
				} else {
					break;
				}
			}
		}

		if (currentLines.length >= 3) {
			const linesY = currentLines;
			const avgThickness =
				currentThicknesses.reduce((a, b) => a + b, 0) / currentThicknesses.length;
			const { xStart, xEnd } = findStaffHorizontalSpan(binary, width, linesY);

			// Minimum staff horizontal length: at least 5 * spacing
			if (xEnd - xStart >= avgD * 5) {
				foundSystems.push({
					linesY,
					lineSpacing: Math.round(avgD * 10) / 10,
					lineThickness: Math.round(avgThickness * 10) / 10,
					xStart,
					xEnd,
					topY: linesY[0] ?? 0,
					bottomY: linesY[linesY.length - 1] ?? 0,
				});
				i = j;
				continue;
			}
		}

		i++;
	}

	return foundSystems;
}
