import { describe, expect, it } from 'vitest';
import { metadata } from '../layout';

describe('layout metadata', () => {
	it('includes openGraph metadata properties', () => {
		expect(metadata.openGraph).toBeDefined();
		expect(metadata.openGraph?.title).toBe('Notyka — Мобільний фоторедактор нот');
		expect(metadata.openGraph?.siteName).toBe('Notyka');
		expect(metadata.openGraph?.locale).toBe('uk_UA');
	});
});
