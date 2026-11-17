import { describe, expect, it } from 'vitest';
import { getRememberedStampSize } from '@/helpers/stamp-size.helpers';

describe('getRememberedStampSize', () => {
	const sizes = { До: 14, 'Am/E': 20, Ре: 0 };

	it('returns the remembered size when sizes are unlocked', () => {
		expect(getRememberedStampSize(sizes, 'До', false)).toBe(14);
		expect(getRememberedStampSize(sizes, 'Am/E', false)).toBe(20);
	});

	it('returns null for an unknown text', () => {
		expect(getRememberedStampSize(sizes, 'Мі', false)).toBeNull();
	});

	it('ignores remembered sizes when sizes are locked', () => {
		expect(getRememberedStampSize(sizes, 'До', true)).toBeNull();
	});

	it('treats a stored zero as a real size, not as missing', () => {
		expect(getRememberedStampSize(sizes, 'Ре', false)).toBe(0);
	});
});
