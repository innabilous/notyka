import { describe, expect, it } from 'vitest';
import {
	DEFAULT_VISIBLE_STAMP_CATEGORIES,
	DEFAULT_VISIBLE_TOOLS,
} from '@/constants/editor.constants';
import {
	cloneInterfaceSet,
	detectInterfaceMode,
	INTERFACE_PRESETS,
	InterfaceSet,
	switchInterfaceMode,
} from '@/helpers/interface-mode.helpers';

function customSet(): InterfaceSet {
	const set = cloneInterfaceSet(INTERFACE_PRESETS.minimal);
	set.visibleStampCategories.shapes = true;
	return set;
}

describe('interface-mode.helpers', () => {
	it('treats the default settings as the minimal mode', () => {
		expect(
			detectInterfaceMode({
				visibleTools: DEFAULT_VISIBLE_TOOLS,
				visibleStampCategories: DEFAULT_VISIBLE_STAMP_CATEGORIES,
			}),
		).toBe('minimal');
	});

	it('recognises every preset and calls any other set custom', () => {
		expect(detectInterfaceMode(INTERFACE_PRESETS.basic)).toBe('basic');
		expect(detectInterfaceMode(INTERFACE_PRESETS.full)).toBe('full');
		expect(detectInterfaceMode(customSet())).toBe('custom');
	});

	it('remembers the custom set when switching to a preset and brings it back', () => {
		const own = customSet();
		const toFull = switchInterfaceMode('full', own, null);
		expect(detectInterfaceMode(toFull.next)).toBe('full');
		expect(toFull.savedCustom).toEqual(own);

		const back = switchInterfaceMode('custom', toFull.next, toFull.savedCustom);
		expect(back.next).toEqual(own);
	});

	it('keeps the remembered custom set while moving between presets', () => {
		const own = customSet();
		const first = switchInterfaceMode('basic', own, null);
		const second = switchInterfaceMode('minimal', first.next, first.savedCustom);
		expect(second.savedCustom).toEqual(own);
	});

	it('does not let a preset leak into the remembered custom set', () => {
		const { next } = switchInterfaceMode('full', INTERFACE_PRESETS.minimal, null);
		next.visibleStampCategories.notes = false;
		expect(INTERFACE_PRESETS.full.visibleStampCategories.notes).toBe(true);
	});
});
