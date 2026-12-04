/**
 * Below this many pixels of real detail between the staff lines the recognition gets unreliable: a head is
 * then ~5 px tall and a stem thinner than a pixel. Measured on the fixture sheets shrunk step by step
 * (`OMR_EVAL_DOWNSCALE` in omr-eval.spec.ts): ~7 px still reads almost every note, ~4.5 px loses most of them.
 */
export const OMR_MIN_LINE_SPACING = 6;

/**
 * Pixels of real detail between the staff lines of the recognized sheet. `staves` are measured on the canvas;
 * `sourceScale` is the canvas size relative to the loaded photo. A small photo is enlarged for the canvas,
 * which adds pixels but no detail, so its own spacing counts; a big photo is shrunk, and then the canvas is
 * what the recognizer sees. Null when no staff was found.
 */
export function effectiveLineSpacing(
	staves: readonly { lineSpacing: number }[],
	sourceScale: number,
): number | null {
	if (staves.length === 0) return null;
	const spacings = staves.map((staff) => staff.lineSpacing).sort((a, b) => a - b);
	const median = spacings[Math.floor(spacings.length / 2)] ?? 0;
	return median / Math.max(1, sourceScale > 0 ? sourceScale : 1);
}

/** True when the sheet has too few pixels between the staff lines for a reliable recognition */
export function isLowResolutionSheet(lineSpacing: number | null): boolean {
	return lineSpacing !== null && lineSpacing < OMR_MIN_LINE_SPACING;
}
