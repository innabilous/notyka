import { describe, expect, it } from 'vitest';
import {
	STAMP_CATEGORY_IDS,
	TOOL_MODES,
	isAccentSkin,
	isDarkSurfaceTone,
	isLightSurfaceTone,
	isSelectFilterCategory,
	isStampCategory,
	isToolMode,
} from '@/types/editor.types';

describe('editor type guards', () => {
	it('accepts every tool mode and rejects anything else', () => {
		TOOL_MODES.forEach((mode) => expect(isToolMode(mode)).toBe(true));
		expect(isToolMode('brush')).toBe(false);
		expect(isToolMode(undefined)).toBe(false);
		expect(isToolMode(1)).toBe(false);
	});

	it('accepts every stamp category and rejects anything else', () => {
		STAMP_CATEGORY_IDS.forEach((cat) => expect(isStampCategory(cat)).toBe(true));
		expect(isStampCategory('all')).toBe(false);
		expect(isStampCategory(null)).toBe(false);
	});

	it('accepts stamp categories and "all" as select filters', () => {
		expect(isSelectFilterCategory('all')).toBe(true);
		STAMP_CATEGORY_IDS.forEach((cat) => expect(isSelectFilterCategory(cat)).toBe(true));
		expect(isSelectFilterCategory('none')).toBe(false);
	});

	it('validates appearance values', () => {
		expect(isAccentSkin('cobalt')).toBe(true);
		expect(isAccentSkin('neon')).toBe(false);
		expect(isDarkSurfaceTone('oled')).toBe(true);
		expect(isDarkSurfaceTone('cotton')).toBe(false);
		expect(isLightSurfaceTone('cotton')).toBe(true);
		expect(isLightSurfaceTone('oled')).toBe(false);
	});
});
