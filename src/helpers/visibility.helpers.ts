/**
 * Result of switching one item of a visibility map (tools, stamp categories).
 * `blocked` means the item is the last visible one and cannot be hidden.
 */
export type VisibilityToggle<K extends string> =
	| { blocked: true }
	| { blocked: false; next: Record<K, boolean> };

export function toggleVisibility<K extends string>(
	visible: Readonly<Record<K, boolean>>,
	key: K,
): VisibilityToggle<K> {
	const isEnabled = visible[key] ?? true;
	const enabledCount = Object.values(visible).filter(Boolean).length;
	if (isEnabled && enabledCount <= 1) return { blocked: true };
	return { blocked: false, next: { ...visible, [key]: !isEnabled } };
}

/**
 * The item to switch to when the current one was just hidden: the first visible one in the given
 * order. Returns null when the current item is still visible or nothing is visible.
 */
export function pickFallbackItem<K extends string>(
	order: readonly K[],
	visible: Readonly<Record<K, boolean>>,
	current: K,
): K | null {
	if (visible[current]) return null;
	return order.find((key) => visible[key]) ?? null;
}
