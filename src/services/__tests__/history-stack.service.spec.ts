import { describe, expect, it } from 'vitest';
import { HistoryStack } from '@/services/history-stack.service';

function filled(limit: number, ...values: string[]): HistoryStack<string> {
	const stack = new HistoryStack<string>(limit);
	values.forEach((v) => stack.push(v));
	return stack;
}

describe('HistoryStack', () => {
	it('starts empty and cannot undo or redo', () => {
		const stack = new HistoryStack<string>(10);
		expect(stack.length).toBe(0);
		expect(stack.step).toBe(-1);
		expect(stack.canUndo).toBe(false);
		expect(stack.canRedo).toBe(false);
		expect(stack.undo()).toBeUndefined();
		expect(stack.redo()).toBeUndefined();
	});

	it('keeps the initial entry that cannot be undone', () => {
		const stack = filled(10, 'initial');
		expect(stack.step).toBe(0);
		expect(stack.canUndo).toBe(false);
		expect(stack.undo()).toBeUndefined();
		expect(stack.step).toBe(0);
	});

	it('moves back and forth returning the entries to restore', () => {
		const stack = filled(10, 'a', 'b', 'c');
		expect(stack.undo()).toBe('b');
		expect(stack.undo()).toBe('a');
		expect(stack.canUndo).toBe(false);
		expect(stack.canRedo).toBe(true);
		expect(stack.redo()).toBe('b');
		expect(stack.redo()).toBe('c');
		expect(stack.canRedo).toBe(false);
		expect(stack.redo()).toBeUndefined();
	});

	it('drops the redo branch when a new entry is pushed after undo', () => {
		const stack = filled(10, 'a', 'b', 'c');
		stack.undo();
		stack.undo();
		stack.push('x');
		expect(stack.items).toEqual(['a', 'x']);
		expect(stack.step).toBe(1);
		expect(stack.canRedo).toBe(false);
	});

	it('evicts the oldest entries beyond the limit and keeps the cursor on the newest', () => {
		const stack = filled(3, 'a', 'b', 'c', 'd', 'e');
		expect(stack.items).toEqual(['c', 'd', 'e']);
		expect(stack.step).toBe(2);
		expect(stack.undo()).toBe('d');
		expect(stack.undo()).toBe('c');
		expect(stack.undo()).toBeUndefined();
	});

	it('clamps an invalid limit to at least one entry', () => {
		const stack = filled(0, 'a', 'b');
		expect(stack.items).toEqual(['b']);
		expect(stack.canUndo).toBe(false);
	});

	it('clears the stack', () => {
		const stack = filled(10, 'a', 'b');
		stack.clear();
		expect(stack.length).toBe(0);
		expect(stack.step).toBe(-1);
		expect(stack.canUndo).toBe(false);
	});
});
