/**
 * Helpers for color luminance and contrast calculations.
 */

export interface RgbColor {
	r: number;
	g: number;
	b: number;
}

/**
 * Parses hex color (3, 4, 6 or 8 digits) into RGB components.
 */
export function parseHexColor(color: string): RgbColor | null {
	const trimmed = color.trim().replace(/^#/, '');

	if (trimmed.length === 3 || trimmed.length === 4) {
		const c0 = trimmed[0] ?? '0';
		const c1 = trimmed[1] ?? '0';
		const c2 = trimmed[2] ?? '0';
		const r = parseInt(c0 + c0, 16);
		const g = parseInt(c1 + c1, 16);
		const b = parseInt(c2 + c2, 16);
		if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
		return { r, g, b };
	}

	if (trimmed.length === 6 || trimmed.length === 8) {
		const r = parseInt(trimmed.substring(0, 2), 16);
		const g = parseInt(trimmed.substring(2, 4), 16);
		const b = parseInt(trimmed.substring(4, 6), 16);
		if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
		return { r, g, b };
	}

	return null;
}

/**
 * Computes perceived luminance (0 - 255) using standard Rec. 601 coefficients.
 */
export function getPerceivedLuminance(color: string): number {
	const rgb = parseHexColor(color);
	if (!rgb) return 0;
	return 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
}

/**
 * Determines whether a color is perceptually light (e.g. for dark text/icon contrast).
 */
export function isLightColor(color: string): boolean {
	return getPerceivedLuminance(color) >= 140;
}
