import { describe, expect, it } from 'vitest';
import {
	FocusTargetLike,
	KeyEventLike,
	isKeyboardOwnedByTarget,
	resolveHotkey,
	stepToolSize,
} from '@/helpers/hotkeys.helpers';

function key(name: string, modifiers: Partial<KeyEventLike> = {}): KeyEventLike {
	return {
		key: name,
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		altKey: false,
		...modifiers,
	};
}

describe('resolveHotkey', () => {
	it('maps undo for Ctrl and Cmd', () => {
		expect(resolveHotkey(key('z', { ctrlKey: true }))).toEqual({ type: 'undo' });
		expect(resolveHotkey(key('z', { metaKey: true }))).toEqual({ type: 'undo' });
	});

	it('is not sensitive to the letter case reported with Shift or Caps Lock', () => {
		expect(resolveHotkey(key('Z', { ctrlKey: true }))).toEqual({ type: 'undo' });
		expect(resolveHotkey(key('Z', { ctrlKey: true, shiftKey: true }))).toEqual({ type: 'redo' });
	});

	it('maps redo for Ctrl+Shift+Z and Ctrl+Y', () => {
		expect(resolveHotkey(key('z', { ctrlKey: true, shiftKey: true }))).toEqual({ type: 'redo' });
		expect(resolveHotkey(key('y', { ctrlKey: true }))).toEqual({ type: 'redo' });
		expect(resolveHotkey(key('y', { metaKey: true }))).toEqual({ type: 'redo' });
	});

	it('maps duplicate for Ctrl+D only without Shift', () => {
		expect(resolveHotkey(key('d', { ctrlKey: true }))).toEqual({ type: 'duplicate' });
		expect(resolveHotkey(key('d', { ctrlKey: true, shiftKey: true }))).toBeNull();
	});

	it('maps Ctrl+0 to fit the sheet to the screen', () => {
		expect(resolveHotkey(key('0', { ctrlKey: true }))).toEqual({ type: 'fit' });
		expect(resolveHotkey(key('0', { metaKey: true }))).toEqual({ type: 'fit' });
		expect(resolveHotkey(key('0'))).toBeNull();
	});

	it('ignores other Ctrl combinations so browser shortcuts keep working', () => {
		expect(resolveHotkey(key('c', { ctrlKey: true }))).toBeNull();
		expect(resolveHotkey(key('s', { metaKey: true }))).toBeNull();
		expect(resolveHotkey(key('z', { ctrlKey: true, altKey: true }))).toBeNull();
		expect(resolveHotkey(key('ArrowLeft', { ctrlKey: true }))).toBeNull();
	});

	it('maps delete and escape', () => {
		expect(resolveHotkey(key('Delete'))).toEqual({ type: 'delete' });
		expect(resolveHotkey(key('Backspace'))).toEqual({ type: 'delete' });
		expect(resolveHotkey(key('Escape'))).toEqual({ type: 'escape' });
	});

	it('maps arrows to a one pixel nudge and Shift to ten', () => {
		expect(resolveHotkey(key('ArrowLeft'))).toEqual({ type: 'nudge', dx: -1, dy: 0 });
		expect(resolveHotkey(key('ArrowRight'))).toEqual({ type: 'nudge', dx: 1, dy: 0 });
		expect(resolveHotkey(key('ArrowUp'))).toEqual({ type: 'nudge', dx: 0, dy: -1 });
		expect(resolveHotkey(key('ArrowDown'))).toEqual({ type: 'nudge', dx: 0, dy: 1 });
		expect(resolveHotkey(key('ArrowDown', { shiftKey: true }))).toEqual({
			type: 'nudge',
			dx: 0,
			dy: 10,
		});
	});

	it('maps brackets to size steps', () => {
		expect(resolveHotkey(key('['))).toEqual({ type: 'size', delta: -1 });
		expect(resolveHotkey(key(']'))).toEqual({ type: 'size', delta: 1 });
	});

	it('ignores plain letters and Alt combinations', () => {
		expect(resolveHotkey(key('a'))).toBeNull();
		expect(resolveHotkey(key('Delete', { altKey: true }))).toBeNull();
		expect(resolveHotkey(key('Enter'))).toBeNull();
	});
});

describe('isKeyboardOwnedByTarget', () => {
	function target(
		tagName: string,
		role: string | null = null,
		isContentEditable = false,
	): FocusTargetLike {
		return {
			tagName,
			isContentEditable,
			getAttribute: (name) => (name === 'role' ? role : null),
		};
	}

	it('is false without a target and for plain elements', () => {
		expect(isKeyboardOwnedByTarget(null)).toBe(false);
		expect(isKeyboardOwnedByTarget(target('BODY'))).toBe(false);
		expect(isKeyboardOwnedByTarget(target('BUTTON'))).toBe(false);
		expect(isKeyboardOwnedByTarget(target('CANVAS'))).toBe(false);
	});

	it('is true for text entry controls, in any tag case', () => {
		expect(isKeyboardOwnedByTarget(target('INPUT'))).toBe(true);
		expect(isKeyboardOwnedByTarget(target('textarea'))).toBe(true);
		expect(isKeyboardOwnedByTarget(target('SELECT'))).toBe(true);
	});

	it('is true for editable content and keyboard driven widgets', () => {
		expect(isKeyboardOwnedByTarget(target('DIV', null, true))).toBe(true);
		expect(isKeyboardOwnedByTarget(target('DIV', 'slider'))).toBe(true);
		expect(isKeyboardOwnedByTarget(target('DIV', 'combobox'))).toBe(true);
		expect(isKeyboardOwnedByTarget(target('DIV', 'radio'))).toBe(true);
		expect(isKeyboardOwnedByTarget(target('DIV', 'tab'))).toBe(true);
		expect(isKeyboardOwnedByTarget(target('DIV', 'button'))).toBe(false);
	});
});

describe('stepToolSize', () => {
	it('moves by one within the slider range', () => {
		expect(stepToolSize(10, 1)).toBe(11);
		expect(stepToolSize(10, -1)).toBe(9);
	});

	it('stops at the limits', () => {
		expect(stepToolSize(1, -1)).toBe(1);
		expect(stepToolSize(100, 1)).toBe(100);
	});
});
