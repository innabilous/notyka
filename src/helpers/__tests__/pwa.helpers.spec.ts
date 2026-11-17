import { describe, expect, it } from 'vitest';
import { PWA_ICON_SIZES } from '@/constants/pwa.constants';
import { getPwaIconUrl, parsePwaIconSize } from '@/helpers/pwa.helpers';

describe('parsePwaIconSize', () => {
	it('accepts every size listed in the manifest', () => {
		for (const size of PWA_ICON_SIZES) {
			expect(parsePwaIconSize(String(size))).toBe(size);
		}
	});

	it('rejects other sizes and non-numeric input', () => {
		expect(parsePwaIconSize('180')).toBeNull();
		expect(parsePwaIconSize('0')).toBeNull();
		expect(parsePwaIconSize('')).toBeNull();
		expect(parsePwaIconSize('abc')).toBeNull();
		expect(parsePwaIconSize('192px')).toBeNull();
		expect(parsePwaIconSize('-192')).toBeNull();
		expect(parsePwaIconSize('192.0')).toBeNull();
		expect(parsePwaIconSize('0192')).toBe(192);
	});
});

describe('getPwaIconUrl', () => {
	it('builds the route that serves the icon', () => {
		expect(getPwaIconUrl(192)).toBe('/pwa-icons/192');
		expect(getPwaIconUrl(512)).toBe('/pwa-icons/512');
	});

	it('round trips through the parser', () => {
		for (const size of PWA_ICON_SIZES) {
			const segment = getPwaIconUrl(size).split('/').pop() ?? '';
			expect(parsePwaIconSize(segment)).toBe(size);
		}
	});
});
