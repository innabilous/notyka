/**
 * Helper functions for gesture calculations (pinch-to-zoom, pan, pointer classification).
 */

export interface PointerCoord {
	clientX: number;
	clientY: number;
}

export interface TwoPointerStats {
	dist: number;
	center: { x: number; y: number };
}

export interface PinchFocal {
	focalX: number;
	focalY: number;
	baseLeft: number;
	baseTop: number;
}

export interface PinchTransformResult {
	scale: number;
	pan: { x: number; y: number };
}

export function computeTwoPointerStats(p1: PointerCoord, p2: PointerCoord): TwoPointerStats {
	const dx = p1.clientX - p2.clientX;
	const dy = p1.clientY - p2.clientY;
	return {
		dist: Math.hypot(dx, dy),
		center: {
			x: (p1.clientX + p2.clientX) / 2,
			y: (p1.clientY + p2.clientY) / 2,
		},
	};
}

export function computePinchFocal(
	center: { x: number; y: number },
	canvasRect: { left: number; top: number },
	scale: number,
	pan: { x: number; y: number },
): PinchFocal {
	const safeScale = scale <= 0 ? 1 : scale;
	return {
		focalX: (center.x - canvasRect.left) / safeScale,
		focalY: (center.y - canvasRect.top) / safeScale,
		baseLeft: canvasRect.left - pan.x,
		baseTop: canvasRect.top - pan.y,
	};
}

export function computePinchTransform(params: {
	initialDist: number;
	currentDist: number;
	startScale: number;
	center: { x: number; y: number };
	focal: PinchFocal;
	minScale: number;
	maxScale: number;
}): PinchTransformResult {
	const { initialDist, currentDist, startScale, center, focal, minScale, maxScale } = params;

	if (initialDist <= 0) {
		return {
			scale: startScale,
			pan: {
				x: center.x - focal.focalX * startScale - focal.baseLeft,
				y: center.y - focal.focalY * startScale - focal.baseTop,
			},
		};
	}

	const rawScale = (startScale * currentDist) / initialDist;
	const clampedScale = Math.min(Math.max(minScale, rawScale), maxScale);

	return {
		scale: clampedScale,
		pan: {
			x: center.x - focal.focalX * clampedScale - focal.baseLeft,
			y: center.y - focal.focalY * clampedScale - focal.baseTop,
		},
	};
}

export function isPanGesturePointer(params: {
	button: number;
	buttons: number;
	isSpacePressed: boolean;
}): boolean {
	const { button, buttons, isSpacePressed } = params;
	const isMiddleClick = button === 1 || (buttons & 4) !== 0;
	const isSpaceClick = isSpacePressed && (button === 0 || (buttons & 1) !== 0);
	return isMiddleClick || isSpaceClick;
}
