import { describe, expect, it } from 'vitest';
import {
	DEFAULT_RULER_SETTINGS,
	RulerSettings,
	mergeSavedRulerSettings,
	toSavedRulerSettings,
	toggleRulerSetting,
} from '@/helpers/ruler-settings.helpers';

describe('toggleRulerSetting', () => {
	it('flips only the given setting', () => {
		const result = toggleRulerSetting(DEFAULT_RULER_SETTINGS, 'snap');
		expect(result).toEqual({ ...DEFAULT_RULER_SETTINGS, snap: false });
	});

	it('flips back on a second toggle', () => {
		const once = toggleRulerSetting(DEFAULT_RULER_SETTINGS, 'showDistance');
		expect(once.showDistance).toBe(true);
		expect(toggleRulerSetting(once, 'showDistance')).toEqual(DEFAULT_RULER_SETTINGS);
	});

	it('does not mutate its input', () => {
		const input: RulerSettings = { ...DEFAULT_RULER_SETTINGS };
		toggleRulerSetting(input, 'visible');
		expect(input).toEqual(DEFAULT_RULER_SETTINGS);
	});
});

describe('defaults', () => {
	it('start with rulers visible, snapping and attached content, without distances', () => {
		expect(DEFAULT_RULER_SETTINGS).toEqual({
			visible: true,
			snap: true,
			snapItems: true,
			attachContent: true,
			showDistance: false,
			lockEqualDistance: false,
			compact: false,
		});
	});
});

describe('saved ruler settings', () => {
	it('round trips through the saved form', () => {
		const settings: RulerSettings = {
			visible: false,
			snap: false,
			snapItems: true,
			attachContent: false,
			showDistance: true,
			lockEqualDistance: true,
			compact: true,
		};
		expect(
			mergeSavedRulerSettings(DEFAULT_RULER_SETTINGS, toSavedRulerSettings(settings)),
		).toEqual(settings);
	});

	it('maps to the flat names used by the stored settings', () => {
		expect(Object.keys(toSavedRulerSettings(DEFAULT_RULER_SETTINGS)).sort()).toEqual([
			'compactRulers',
			'rulersAttachContent',
			'rulersLockEqualDistance',
			'rulersShowDistance',
			'rulersSnap',
			'rulersSnapItems',
			'rulersVisible',
		]);
	});

	it('keeps the current values for settings that were not saved', () => {
		const current: RulerSettings = { ...DEFAULT_RULER_SETTINGS, snap: false, compact: true };
		const merged = mergeSavedRulerSettings(current, { rulersVisible: false });
		expect(merged).toEqual({ ...current, visible: false });
	});

	it('treats a saved false as a value, not as missing', () => {
		const merged = mergeSavedRulerSettings(DEFAULT_RULER_SETTINGS, { rulersSnap: false });
		expect(merged.snap).toBe(false);
	});

	it('ignores an empty saved object', () => {
		expect(mergeSavedRulerSettings(DEFAULT_RULER_SETTINGS, {})).toEqual(DEFAULT_RULER_SETTINGS);
	});
});
