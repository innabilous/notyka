import { describe, expect, it } from 'vitest';
import { hasToolPanel } from '@/helpers/tool-panel.helpers';

describe('tool-panel.helpers', () => {
	it('gives the stamp, select and eraser a panel to hide', () => {
		expect(hasToolPanel('stamp', false)).toBe(true);
		expect(hasToolPanel('select', false)).toBe(true);
		expect(hasToolPanel('eraser', false)).toBe(true);
	});

	it('has nothing to hide for the pencil and for compact rulers', () => {
		expect(hasToolPanel('pencil', false)).toBe(false);
		expect(hasToolPanel('ruler', true)).toBe(false);
		expect(hasToolPanel('ruler', false)).toBe(true);
	});
});
