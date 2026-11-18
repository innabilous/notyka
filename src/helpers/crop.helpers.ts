export type CropAspectRatio = 'free' | '1:1' | '4:3' | '16:9' | '3:4';

export interface NormalizedCropRect {
	x: number; // 0..1
	y: number; // 0..1
	w: number; // 0..1
	h: number; // 0..1
}

export function applyCropAspectRatio(
	ratio: CropAspectRatio,
	currentCrop: NormalizedCropRect,
	imgW: number,
	imgH: number,
	rotation: number,
): NormalizedCropRect {
	if (ratio === 'free') return currentCrop;

	let targetRatio = 1;
	if (ratio === '1:1') targetRatio = 1;
	if (ratio === '4:3') targetRatio = 4 / 3;
	if (ratio === '16:9') targetRatio = 16 / 9;
	if (ratio === '3:4') targetRatio = 3 / 4;

	const isSwap = rotation % 180 !== 0;
	const effectiveW = isSwap ? imgH : imgW;
	const effectiveH = isSwap ? imgW : imgH;
	const currentAspect = (currentCrop.w * effectiveW) / (currentCrop.h * effectiveH);

	let newW = currentCrop.w;
	let newH = currentCrop.h;

	if (currentAspect > targetRatio) {
		newW = (newH * effectiveH * targetRatio) / effectiveW;
	} else {
		newH = (newW * effectiveW) / (effectiveH * targetRatio);
	}

	newW = Math.min(1, Math.max(0.1, newW));
	newH = Math.min(1, Math.max(0.1, newH));

	let newX = currentCrop.x + (currentCrop.w - newW) / 2;
	let newY = currentCrop.y + (currentCrop.h - newH) / 2;
	newX = Math.max(0, Math.min(1 - newW, newX));
	newY = Math.max(0, Math.min(1 - newH, newY));

	return { x: newX, y: newY, w: newW, h: newH };
}

export type CropHandleMode = 'move' | 'nw' | 'ne' | 'se' | 'sw' | 'n' | 's' | 'e' | 'w';

export interface CropResizeParams {
	mode: CropHandleMode;
	startCrop: NormalizedCropRect;
	dx: number;
	dy: number;
	aspectRatio: CropAspectRatio;
	imgW: number;
	imgH: number;
	rotation: number;
}

export function resizeCropRect(params: CropResizeParams): NormalizedCropRect {
	const { mode, startCrop, dx, dy, aspectRatio, imgW, imgH, rotation } = params;

	if (mode === 'move') {
		const nx = Math.max(0, Math.min(1 - startCrop.w, startCrop.x + dx));
		const ny = Math.max(0, Math.min(1 - startCrop.h, startCrop.y + dy));
		return { x: nx, y: ny, w: startCrop.w, h: startCrop.h };
	}

	let nx = startCrop.x;
	let ny = startCrop.y;
	let nw = startCrop.w;
	let nh = startCrop.h;

	if (aspectRatio === 'free') {
		if (mode === 'se') {
			nw = Math.max(0.1, Math.min(1 - startCrop.x, startCrop.w + dx));
			nh = Math.max(0.1, Math.min(1 - startCrop.y, startCrop.h + dy));
		} else if (mode === 'sw') {
			const maxDx = startCrop.w - 0.1;
			const realDx = Math.max(-startCrop.x, Math.min(maxDx, dx));
			nx = startCrop.x + realDx;
			nw = startCrop.w - realDx;
			nh = Math.max(0.1, Math.min(1 - startCrop.y, startCrop.h + dy));
		} else if (mode === 'ne') {
			const maxDy = startCrop.h - 0.1;
			const realDy = Math.max(-startCrop.y, Math.min(maxDy, dy));
			ny = startCrop.y + realDy;
			nh = startCrop.h - realDy;
			nw = Math.max(0.1, Math.min(1 - startCrop.x, startCrop.w + dx));
		} else if (mode === 'nw') {
			const maxDx = startCrop.w - 0.1;
			const maxDy = startCrop.h - 0.1;
			const realDx = Math.max(-startCrop.x, Math.min(maxDx, dx));
			const realDy = Math.max(-startCrop.y, Math.min(maxDy, dy));
			nx = startCrop.x + realDx;
			nw = startCrop.w - realDx;
			ny = startCrop.y + realDy;
			nh = startCrop.h - realDy;
		} else if (mode === 'e') {
			nw = Math.max(0.1, Math.min(1 - startCrop.x, startCrop.w + dx));
		} else if (mode === 'w') {
			const maxDx = startCrop.w - 0.1;
			const realDx = Math.max(-startCrop.x, Math.min(maxDx, dx));
			nx = startCrop.x + realDx;
			nw = startCrop.w - realDx;
		} else if (mode === 's') {
			nh = Math.max(0.1, Math.min(1 - startCrop.y, startCrop.h + dy));
		} else if (mode === 'n') {
			const maxDy = startCrop.h - 0.1;
			const realDy = Math.max(-startCrop.y, Math.min(maxDy, dy));
			ny = startCrop.y + realDy;
			nh = startCrop.h - realDy;
		}
	} else {
		let targetRatio = 1;
		if (aspectRatio === '1:1') targetRatio = 1;
		if (aspectRatio === '4:3') targetRatio = 4 / 3;
		if (aspectRatio === '16:9') targetRatio = 16 / 9;
		if (aspectRatio === '3:4') targetRatio = 3 / 4;

		const isSwap = rotation % 180 !== 0;
		const effW = isSwap ? imgH : imgW;
		const effH = isSwap ? imgW : imgH;
		const normRatio = (targetRatio * effH) / effW;

		if (mode === 'se') {
			nw = Math.max(0.1, Math.min(1 - startCrop.x, startCrop.w + dx));
			nh = nw / normRatio;
			if (nh > 1 - startCrop.y) {
				nh = 1 - startCrop.y;
				nw = nh * normRatio;
			}
		} else if (mode === 'sw') {
			nw = Math.max(0.1, Math.min(startCrop.x + startCrop.w, startCrop.w - dx));
			nh = nw / normRatio;
			if (nh > 1 - startCrop.y) {
				nh = 1 - startCrop.y;
				nw = nh * normRatio;
			}
			nx = startCrop.x + startCrop.w - nw;
		} else if (mode === 'ne') {
			nw = Math.max(0.1, Math.min(1 - startCrop.x, startCrop.w + dx));
			nh = nw / normRatio;
			if (nh > startCrop.y + startCrop.h) {
				nh = startCrop.y + startCrop.h;
				nw = nh * normRatio;
			}
			ny = startCrop.y + startCrop.h - nh;
		} else if (mode === 'nw') {
			nw = Math.max(0.1, Math.min(startCrop.x + startCrop.w, startCrop.w - dx));
			nh = nw / normRatio;
			if (nh > startCrop.y + startCrop.h) {
				nh = startCrop.y + startCrop.h;
				nw = nh * normRatio;
			}
			nx = startCrop.x + startCrop.w - nw;
			ny = startCrop.y + startCrop.h - nh;
		} else if (mode === 'e') {
			nw = Math.max(0.1, Math.min(1 - startCrop.x, startCrop.w + dx));
			nh = nw / normRatio;
			if (nh > 1) {
				nh = 1;
				nw = nh * normRatio;
			}
			const centerY = startCrop.y + startCrop.h / 2;
			ny = Math.max(0, Math.min(1 - nh, centerY - nh / 2));
		} else if (mode === 'w') {
			nw = Math.max(0.1, Math.min(startCrop.x + startCrop.w, startCrop.w - dx));
			nh = nw / normRatio;
			if (nh > 1) {
				nh = 1;
				nw = nh * normRatio;
			}
			nx = startCrop.x + startCrop.w - nw;
			const centerY = startCrop.y + startCrop.h / 2;
			ny = Math.max(0, Math.min(1 - nh, centerY - nh / 2));
		} else if (mode === 's') {
			nh = Math.max(0.1, Math.min(1 - startCrop.y, startCrop.h + dy));
			nw = nh * normRatio;
			if (nw > 1) {
				nw = 1;
				nh = nw / normRatio;
			}
			const centerX = startCrop.x + startCrop.w / 2;
			nx = Math.max(0, Math.min(1 - nw, centerX - nw / 2));
		} else if (mode === 'n') {
			nh = Math.max(0.1, Math.min(startCrop.y + startCrop.h, startCrop.h - dy));
			nw = nh * normRatio;
			if (nw > 1) {
				nw = 1;
				nh = nw / normRatio;
			}
			ny = startCrop.y + startCrop.h - nh;
			const centerX = startCrop.x + startCrop.w / 2;
			nx = Math.max(0, Math.min(1 - nw, centerX - nw / 2));
		}
	}

	return { x: nx, y: ny, w: nw, h: nh };
}
