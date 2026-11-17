import { describe, expect, it } from 'vitest';
import { getProjectStampCount } from '@/helpers/project.helpers';
import { CanvasLayerItem, StampItem } from '@/types/editor.types';

const stamp: StampItem = {
	id: 'st',
	x: 0,
	y: 0,
	size: 10,
	text: 'До',
	mainColor: '#000',
	strokeColor: 'transparent',
};

describe('getProjectStampCount', () => {
	it('is zero for an empty sheet', () => {
		expect(getProjectStampCount({ layers: [] })).toBe(0);
	});

	it('counts only stamps, not stroke layers', () => {
		const layers: CanvasLayerItem[] = [
			{ type: 'stroke', id: 'base', strokes: [] },
			{ type: 'stamp', id: 'a', stamp },
			{ type: 'stamp', id: 'b', stamp: { ...stamp, id: 'b' } },
			{ type: 'stroke', id: 'stroke_2', strokes: [] },
		];
		expect(getProjectStampCount({ layers })).toBe(2);
	});
});
