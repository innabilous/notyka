import { describe, expect, it } from 'vitest';
import { getPerceivedLuminance, isLightColor, parseHexColor } from '../color.helpers';

describe('color.helpers', () => {
	it('parses 3-digit and 6-digit hex colors', () => {
		expect(parseHexColor('#fff')).toEqual({ r: 255, g: 255, b: 255 });
		expect(parseHexColor('#000')).toEqual({ r: 0, g: 0, b: 0 });
		expect(parseHexColor('#ff0000')).toEqual({ r: 255, g: 0, b: 0 });
		expect(parseHexColor('invalid')).toBeNull();
	});

	it('computes perceived luminance', () => {
		expect(getPerceivedLuminance('#ffffff')).toBe(255);
		expect(getPerceivedLuminance('#000000')).toBe(0);
		// Yellow has high perceived luminance
		expect(getPerceivedLuminance('#ffff00')).toBeGreaterThan(200);
	});

	it('classifies light vs dark colors accurately', () => {
		expect(isLightColor('#ffffff')).toBe(true);
		expect(isLightColor('#ffff00')).toBe(true);
		expect(isLightColor('#fff200')).toBe(true);
		expect(isLightColor('#fef08a')).toBe(true); // Light pastel yellow from pipette
		expect(isLightColor('#000000')).toBe(false);
		expect(isLightColor('#1e293b')).toBe(false);
		expect(isLightColor('#dc2626')).toBe(false);
	});
});
