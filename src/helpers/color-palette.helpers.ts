/**
 * Helpers for color palette popover logic (shape transparency, arrow colors).
 */

export interface ShapeTransparencyState {
	isFillTransparent: boolean;
	isStrokeTransparent: boolean;
	isFillTransparentDisabled: boolean;
	isStrokeTransparentDisabled: boolean;
	fillTransparentTooltip: string;
	strokeTransparentTooltip: string;
}

export const TRANSPARENT_COLOR = 'transparent';
export const DEFAULT_ARROW_FALLBACK_COLOR = '#ef4444';

export function getShapeTransparencyState(
	mainColor: string,
	strokeColor: string,
): ShapeTransparencyState {
	const isFillTransparent = mainColor === TRANSPARENT_COLOR;
	const isStrokeTransparent = strokeColor === TRANSPARENT_COLOR;

	return {
		isFillTransparent,
		isStrokeTransparent,
		isFillTransparentDisabled: isStrokeTransparent,
		isStrokeTransparentDisabled: isFillTransparent,
		fillTransparentTooltip: isStrokeTransparent
			? 'Фігура має мати обводку або заливку'
			: 'Без заливки (прозоро)',
		strokeTransparentTooltip: isFillTransparent
			? 'Фігура має мати обводку або заливку'
			: 'Без обводки (прозоро)',
	};
}

export function canToggleFillTransparent(strokeColor: string): boolean {
	return strokeColor !== TRANSPARENT_COLOR;
}

export function canToggleStrokeTransparent(mainColor: string): boolean {
	return mainColor !== TRANSPARENT_COLOR;
}

export function resolveArrowColor(strokeColor: string, mainColor: string): string {
	if (strokeColor && strokeColor !== TRANSPARENT_COLOR) return strokeColor;
	if (mainColor && mainColor !== TRANSPARENT_COLOR) return mainColor;
	return DEFAULT_ARROW_FALLBACK_COLOR;
}
