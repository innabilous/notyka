/**
 * Size remembered for a stamp text, or null when sizes are locked or nothing was remembered.
 * Unlocked sizes follow the stamp: picking a note again restores the size it was last used with.
 */
export function getRememberedStampSize(
	noteSizes: Readonly<Record<string, number>>,
	text: string,
	sizeLocked: boolean,
): number | null {
	if (sizeLocked) return null;
	const size = noteSizes[text];
	return size == null ? null : size;
}
