import { describe, expect, it } from 'vitest';
import { formatDate, formatElementsCount } from '@/helpers/format.helpers';

describe('formatElementsCount', () => {
	it('uses the singular form for 1, 21, 101', () => {
		expect(formatElementsCount(1)).toBe('1 елемент');
		expect(formatElementsCount(21)).toBe('21 елемент');
		expect(formatElementsCount(101)).toBe('101 елемент');
	});

	it('uses the paucal form for 2-4 and 22-24', () => {
		expect(formatElementsCount(2)).toBe('2 елементи');
		expect(formatElementsCount(4)).toBe('4 елементи');
		expect(formatElementsCount(23)).toBe('23 елементи');
	});

	it('uses the plural form for 0, 5+ and teens including 111-114', () => {
		expect(formatElementsCount(0)).toBe('0 елементів');
		expect(formatElementsCount(5)).toBe('5 елементів');
		expect(formatElementsCount(11)).toBe('11 елементів');
		expect(formatElementsCount(14)).toBe('14 елементів');
		expect(formatElementsCount(111)).toBe('111 елементів');
		expect(formatElementsCount(112)).toBe('112 елементів');
	});
});

describe('formatDate', () => {
	it('formats day, hours and minutes in local time', () => {
		// Built from local components so the expectation does not depend on the machine time zone
		const ts = new Date(2026, 2, 15, 14, 30).getTime();
		const formatted = formatDate(ts);
		expect(formatted).toContain('15');
		expect(formatted).toContain('14:30');
		expect(formatted).not.toContain('2026');
	});

	it('pads hours and minutes with zeros', () => {
		const formatted = formatDate(new Date(2026, 0, 5, 9, 5).getTime());
		expect(formatted).toContain('09:05');
	});
});
