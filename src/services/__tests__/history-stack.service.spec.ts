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

	it('exposes the entry under the cursor', () => {
		const stack = new HistoryStack<string>(10);
		expect(stack.current).toBeUndefined();
		stack.push('a');
		stack.push('b');
		expect(stack.current).toBe('b');
		stack.undo();
		expect(stack.current).toBe('a');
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

	describe('restore', () => {
		it('restores items and a valid step', () => {
			const stack = new HistoryStack<string>(10);
			stack.restore(['a', 'b', 'c'], 1);
			expect(stack.items).toEqual(['a', 'b', 'c']);
			expect(stack.step).toBe(1);
			expect(stack.canUndo).toBe(true);
			expect(stack.canRedo).toBe(true);
		});

		it.each([-1, 3, 1.5, Number.NaN])('falls back to the last entry for invalid step %s', (step) => {
			const stack = new HistoryStack<string>(10);
			stack.restore(['a', 'b', 'c'], step);
			expect(stack.step).toBe(2);
		});

		it('clears the stack when restoring an empty list', () => {
			const stack = filled(10, 'a');
			stack.restore([], 0);
			expect(stack.length).toBe(0);
			expect(stack.step).toBe(-1);
		});

		it('drops the oldest items over the limit and shifts the cursor', () => {
			const stack = new HistoryStack<string>(3);
			stack.restore(['a', 'b', 'c', 'd', 'e'], 3);
			expect(stack.items).toEqual(['c', 'd', 'e']);
			expect(stack.step).toBe(1);
		});

		it('keeps the cursor at the first entry when it was among the dropped ones', () => {
			const stack = new HistoryStack<string>(2);
			stack.restore(['a', 'b', 'c', 'd'], 0);
			expect(stack.items).toEqual(['c', 'd']);
			expect(stack.step).toBe(0);
		});

		it('does not keep a reference to the passed array', () => {
			const source = ['a', 'b'];
			const stack = new HistoryStack<string>(10);
			stack.restore(source, 1);
			source.push('c');
			expect(stack.items).toEqual(['a', 'b']);
		});
	});
});
