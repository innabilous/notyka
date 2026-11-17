export type HotkeyAction =
	| { type: 'undo' }
	| { type: 'redo' }
	| { type: 'delete' }
	| { type: 'escape' }
	| { type: 'duplicate' }
	| { type: 'fit' }
	| { type: 'size'; delta: 1 | -1 }
	| { type: 'nudge'; dx: number; dy: number };

/** The subset of `KeyboardEvent` the mapping needs, so it can be tested without a DOM */
export interface KeyEventLike {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
}

/** Distance of one arrow press in CSS pixels; Shift makes it coarser */
export const NUDGE_STEP = 1;
export const NUDGE_STEP_SHIFT = 10;

export const MIN_TOOL_SIZE = 1;
export const MAX_TOOL_SIZE = 100;

const ARROW_DIRECTIONS: Record<string, { dx: number; dy: number }> = {
	ArrowLeft: { dx: -1, dy: 0 },
	ArrowRight: { dx: 1, dy: 0 },
	ArrowUp: { dx: 0, dy: -1 },
	ArrowDown: { dx: 0, dy: 1 },
};

/**
 * Maps a key press to an editor action, or null when the key is not a shortcut.
 * Ctrl on Windows/Linux and Cmd on macOS are treated the same.
 */
export function resolveHotkey(event: KeyEventLike): HotkeyAction | null {
	const command = event.ctrlKey || event.metaKey;
	const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

	if (command) {
		if (event.altKey) return null;
		if (key === 'z') return event.shiftKey ? { type: 'redo' } : { type: 'undo' };
		if (key === 'y' && !event.shiftKey) return { type: 'redo' };
		if (key === 'd' && !event.shiftKey) return { type: 'duplicate' };
		if (key === '0' && !event.shiftKey) return { type: 'fit' };
		return null;
	}
	if (event.altKey) return null;

	if (key === 'Delete' || key === 'Backspace') return { type: 'delete' };
	if (key === 'Escape') return { type: 'escape' };
	if (key === '[') return { type: 'size', delta: -1 };
	if (key === ']') return { type: 'size', delta: 1 };

	const arrow = ARROW_DIRECTIONS[key];
	if (arrow) {
		const step = event.shiftKey ? NUDGE_STEP_SHIFT : NUDGE_STEP;
		return { type: 'nudge', dx: arrow.dx * step, dy: arrow.dy * step };
	}
	return null;
}

/** The subset of `HTMLElement` needed to tell whether the user is typing or using a widget */
export interface FocusTargetLike {
	tagName: string;
	isContentEditable: boolean;
	getAttribute(name: string): string | null;
}

const TEXT_ENTRY_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const KEYBOARD_WIDGET_ROLES = new Set([
	'slider',
	'textbox',
	'combobox',
	'listbox',
	'spinbutton',
	'radio',
	'tab',
	'menuitem',
	'option',
]);

/** True when a shortcut must not fire because the key belongs to the focused control */
export function isKeyboardOwnedByTarget(target: FocusTargetLike | null): boolean {
	if (!target) return false;
	if (TEXT_ENTRY_TAGS.has(target.tagName.toUpperCase())) return true;
	if (target.isContentEditable) return true;
	const role = target.getAttribute('role');
	return role !== null && KEYBOARD_WIDGET_ROLES.has(role);
}

export function stepToolSize(current: number, delta: 1 | -1): number {
	return Math.max(MIN_TOOL_SIZE, Math.min(MAX_TOOL_SIZE, current + delta));
}
