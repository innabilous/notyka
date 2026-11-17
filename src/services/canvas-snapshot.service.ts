/**
 * Cheap canvas snapshots for the undo history.
 *
 * A raw `ImageData` of a full-size layer takes 8-18 MB, while a PNG of a mostly transparent
 * stroke layer takes tens or hundreds of kilobytes. Encoding is asynchronous (`toBlob` copies
 * the bitmap synchronously and encodes it off the main thread), so taking a snapshot never
 * blocks drawing.
 */

/** Pending or ready PNG of a canvas, `null` when the browser failed to encode it */
export type CanvasPixels = Promise<Blob | null>;

export function encodeCanvasToPng(canvas: HTMLCanvasElement): CanvasPixels {
	return new Promise((resolve) => {
		try {
			canvas.toBlob(resolve, 'image/png');
		} catch (error) {
			console.warn('Failed to encode canvas snapshot:', error);
			resolve(null);
		}
	});
}

/** Decodes a PNG snapshot into a new canvas of the given size */
export async function createCanvasFromPng(
	blob: Blob,
	width: number,
	height: number,
): Promise<HTMLCanvasElement> {
	const bitmap = await createImageBitmap(blob);
	try {
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
		return canvas;
	} finally {
		bitmap.close();
	}
}
