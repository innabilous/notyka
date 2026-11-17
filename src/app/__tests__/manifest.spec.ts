import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import { PWA_ICON_SIZES } from '@/constants/pwa.constants';
import { parsePwaIconSize } from '@/helpers/pwa.helpers';

describe('web manifest', () => {
	const result = manifest();

	it('describes an installable standalone app', () => {
		expect(result.name).toBeTruthy();
		expect(result.short_name).toBeTruthy();
		expect(result.display).toBe('standalone');
		expect(result.start_url).toBe('/');
		expect(result.lang).toBe('uk');
	});

	it('uses valid hex colors for the splash and the browser chrome', () => {
		expect(result.background_color).toMatch(/^#[0-9a-f]{6}$/i);
		expect(result.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
	});

	it('lists the 192 and 512 icons that installability requires', () => {
		const sizes = (result.icons ?? []).map((icon) => icon.sizes);
		expect(sizes).toContain('192x192');
		expect(sizes).toContain('512x512');
	});

	it('points every icon to a route that exists and keeps size and URL consistent', () => {
		for (const icon of result.icons ?? []) {
			const segment = icon.src.split('/').pop() ?? '';
			const size = parsePwaIconSize(segment);
			expect(size).not.toBeNull();
			expect(icon.sizes).toBe(`${size}x${size}`);
			expect(icon.type).toBe('image/png');
		}
	});

	it('offers a maskable icon', () => {
		expect((result.icons ?? []).some((icon) => icon.purpose === 'maskable')).toBe(true);
	});

	it('only references supported sizes', () => {
		const supported = PWA_ICON_SIZES.map((size) => `${size}x${size}`);
		for (const icon of result.icons ?? []) {
			expect(supported).toContain(icon.sizes);
		}
	});
});
