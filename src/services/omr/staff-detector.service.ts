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
 * The line spacing of the sheet: the most common distance between neighbouring strong line peaks
 * (strong = at least half as dense as the densest one, so beams and hairpins do not vote).
 */
function dominantSpacing(peaks: readonly DetectedPeak[]): number | null {
	const strongest = peaks.reduce((max, peak) => Math.max(max, peak.density), 0);
	const strong = peaks.filter((peak) => peak.density >= strongest * 0.5);
	const votes = new Map<number, number>();
	for (let i = 1; i < strong.length; i++) {
		const distance = (strong[i]?.y ?? 0) - (strong[i - 1]?.y ?? 0);
		if (distance < 4 || distance > 60) continue;
		// Neighbouring distances vote together, so 11 and 12 px count as one spacing
		for (const d of [distance - 1, distance, distance + 1]) votes.set(d, (votes.get(d) ?? 0) + 1);
	}
	let best: number | null = null;
	let bestVotes = 0;
	for (const [distance, count] of votes) {
		if (count > bestVotes || (count === bestVotes && best !== null && distance < best)) {
			best = distance;
			bestVotes = count;
		}
	}
	if (best === null) return null;
	// Refine: the mean of the strong distances close to the winner
	const close: number[] = [];
	for (let i = 1; i < strong.length; i++) {
		const distance = (strong[i]?.y ?? 0) - (strong[i - 1]?.y ?? 0);
		if (Math.abs(distance - best) <= 1.5) close.push(distance);
	}
	return close.length > 0 ? close.reduce((sum, d) => sum + d, 0) / close.length : best;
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

	//! Відстань між лініями однакова для всіх станів аркуша: її беремо найчастішою серед сусідніх сильних піків.
	//! Далі кожну наступну лінію шукаємо саме на цій відстані й пропускаємо зайві піки (жирні вʼязки, «вилки» гучності).
	//! Раніше лінії групувались підряд, і один зайвий пік між лініями давав «стан» із кроком 7 px замість 12
	const spacing = dominantSpacing(peaks);
	const used = new Set<number>();
	const foundSystems: StaffSystem[] = [];

	for (let i = 0; i < peaks.length; i++) {
		const start = peaks[i];
		if (!start || used.has(i) || spacing === null) continue;

		const chain = [i];
		while (chain.length < 5) {
			const last = peaks[chain[chain.length - 1] ?? i];
			if (!last) break;
			const target = last.y + spacing;
			const tolerance = Math.max(2, spacing * 0.22);
			let best = -1;
			for (let j = (chain[chain.length - 1] ?? i) + 1; j < peaks.length; j++) {
				const candidate = peaks[j];
				if (!candidate || used.has(j)) continue;
				if (candidate.y > target + tolerance) break;
				if (Math.abs(candidate.y - target) <= tolerance) {
					const bestPeak = peaks[best];
					if (
						best < 0 ||
						!bestPeak ||
						Math.abs(candidate.y - target) < Math.abs(bestPeak.y - target)
					) {
						best = j;
					}
				}
			}
			if (best < 0) break;
			chain.push(best);
		}
		if (chain.length < 3) continue;

		const lines = chain.map((index) => peaks[index]).filter((peak) => peak !== undefined);
		const linesY = lines.map((peak) => peak.y);
		const firstY = linesY[0] ?? 0;
		const lastY = linesY[linesY.length - 1] ?? 0;
		const lineSpacing = (lastY - firstY) / (linesY.length - 1);
		const { xStart, xEnd } = findStaffHorizontalSpan(binary, width, linesY);

		// Minimum staff horizontal length: at least 5 * spacing
		if (xEnd - xStart < lineSpacing * 5) continue;
		for (const index of chain) used.add(index);
		foundSystems.push({
			linesY,
			lineSpacing: Math.round(lineSpacing * 10) / 10,
			lineThickness:
				Math.round((lines.reduce((sum, peak) => sum + peak.thickness, 0) / lines.length) * 10) /
				10,
			xStart,
			xEnd,
			topY: firstY,
			bottomY: lastY,
		});
	}

	return foundSystems;
}
