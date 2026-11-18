import { describe, expect, it } from 'vitest';
import { pickFallbackItem, toggleVisibility } from '@/helpers/visibility.helpers';

type Key = 'a' | 'b' | 'c';

describe('toggleVisibility', () => {
	it('hides a visible item while others stay visible', () => {
		const result = toggleVisibility<Key>({ a: true, b: true, c: false }, 'a');
		expect(result).toEqual({ blocked: false, next: { a: false, b: true, c: false } });
	});

	it('shows a hidden item', () => {
		const result = toggleVisibility<Key>({ a: true, b: false, c: false }, 'b');
		expect(result).toEqual({ blocked: false, next: { a: true, b: true, c: false } });
	});

	it('refuses to hide the last visible item', () => {
		expect(toggleVisibility<Key>({ a: true, b: false, c: false }, 'a')).toEqual({
			blocked: true,
		});
	});

	it('does not mutate the input', () => {
		const visible = { a: true, b: true, c: true };
		toggleVisibility<Key>(visible, 'a');
		expect(visible).toEqual({ a: true, b: true, c: true });
	});
});

describe('pickFallbackItem', () => {
	const order: readonly Key[] = ['a', 'b', 'c'];

	it('returns null while the current item is visible', () => {
		expect(pickFallbackItem(order, { a: true, b: true, c: true }, 'b')).toBeNull();
	});

	it('returns the first visible item in order when the current one is hidden', () => {
		expect(pickFallbackItem(order, { a: false, b: false, c: true }, 'a')).toBe('c');
		expect(pickFallbackItem(order, { a: false, b: true, c: true }, 'a')).toBe('b');
	});

	it('returns null when nothing is visible', () => {
		expect(pickFallbackItem(order, { a: false, b: false, c: false }, 'a')).toBeNull();
	});
});
