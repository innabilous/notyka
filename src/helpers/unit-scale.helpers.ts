import { REFERENCE_SHORT_SIDE } from '@/constants/editor.constants';
import { ProjectItem } from '@/types/storage.types';

/**
 * Unit scale `U` converts stamp sizes (stored in abstract units) into canvas pixels.
 * It must depend only on the canvas itself, never on the viewport, otherwise the same
 * project renders stamps at different sizes on different screens.
 */
export function computeUnitScale(width: number, height: number): number {
	const shortSide = Math.min(width, height);
	if (!(shortSide > 0)) return 1;
	return shortSide / REFERENCE_SHORT_SIDE;
}

type UnitScaleSource = Pick<ProjectItem, 'unitScale' | 'width' | 'height' | 'cssW'>;

/**
 * Projects saved before `unitScale` existed used `U = width / cssW` of the screen where they
 * were saved, so that value is restored to keep their stamps exactly as they were drawn.
 */
export function resolveProjectUnitScale(project: UnitScaleSource): number {
	if (typeof project.unitScale === 'number' && project.unitScale > 0) {
		return project.unitScale;
	}
	if (project.width > 0 && project.cssW > 0) {
		return project.width / project.cssW;
	}
	return computeUnitScale(project.width, project.height);
}

/** Canvas pixels per one CSS pixel of the displayed canvas (without zoom) */
export function getCanvasPixelsPerCssPixel(canvasWidth: number, cssWidth: number): number {
	if (!(canvasWidth > 0) || !(cssWidth > 0)) return 1;
	return canvasWidth / cssWidth;
}

/** On-screen CSS pixels occupied by one unit of stamp size (without zoom) */
export function getUnitCssSize(unitScale: number, canvasPixelsPerCssPixel: number): number {
	if (!(canvasPixelsPerCssPixel > 0)) return 1;
	return unitScale / canvasPixelsPerCssPixel;
}
