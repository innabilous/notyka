import { describe, expect, it } from 'vitest';
import {
	distributeRulersEvenly,
	findRulerNearPoint,
	getClosestRulerY,
	getRulerDeleteCoords,
	isPointInRulerDelete,
	isStampAttachedToRuler,
} from '@/helpers/ruler.helpers';
import { RulerItem, StampItem } from '@/types/editor.types';

function stampAt(y: number): StampItem {
	return {
		id: 'st1',
		x: 100,
		y,
		size: 20,
		text: 'До',
		mainColor: '#000',
		strokeColor: '#fff',
	};
}

describe('ruler.helpers', () => {
	const rulers: RulerItem[] = [
		{ id: 'r1', y: 100 },
		{ id: 'r2', y: 200 },
	];

	describe('findRulerNearPoint', () => {
		it('finds a ruler within the threshold', () => {
			expect(findRulerNearPoint({ x: 50, y: 105 }, rulers, 1)?.id).toBe('r1');
			expect(findRulerNearPoint({ x: 50, y: 150 }, rulers, 1)).toBeNull();
		});

		it('picks the closest ruler and scales the threshold with U', () => {
			const close: RulerItem[] = [
				{ id: 'a', y: 100 },
				{ id: 'b', y: 110 },
			];
			expect(findRulerNearPoint({ x: 0, y: 107 }, close, 1)?.id).toBe('b');
			expect(findRulerNearPoint({ x: 0, y: 130 }, rulers, 2)?.id).toBe('r1');
		});

		it('returns null for an empty list', () => {
			expect(findRulerNearPoint({ x: 0, y: 0 }, [], 1)).toBeNull();
		});
	});

	describe('getClosestRulerY', () => {
		it('returns the closest ruler Y within the threshold', () => {
			expect(getClosestRulerY(198, rulers, 10)).toBe(200);
			expect(getClosestRulerY(150, rulers, 10)).toBeNull();
		});

		it('returns null for an empty list', () => {
			expect(getClosestRulerY(100, [], 10)).toBeNull();
		});
	});

	describe('delete button', () => {
		it('computes coordinates and scales them with U', () => {
			expect(getRulerDeleteCoords(rulers[0], 1)).toEqual({ x: 18, y: 100, radius: 9 });
			expect(getRulerDeleteCoords(rulers[0], 2)).toEqual({ x: 36, y: 100, radius: 18 });
		});

		it('hit-tests the delete button', () => {
			expect(isPointInRulerDelete({ x: 18, y: 100 }, rulers[0], 1)).toBe(true);
			expect(isPointInRulerDelete({ x: 100, y: 100 }, rulers[0], 1)).toBe(false);
		});
	});

	describe('isStampAttachedToRuler', () => {
		it('attaches a stamp lying on the ruler axis', () => {
			expect(isStampAttachedToRuler(stampAt(100.5), rulers[0], rulers, 1)).toBe(true);
			expect(isStampAttachedToRuler(stampAt(120), rulers[0], rulers, 1)).toBe(false);
		});

		it('attaches only to the closer of two neighbouring rulers', () => {
			const near: RulerItem[] = [
				{ id: 'a', y: 100 },
				{ id: 'b', y: 102 },
			];
			const stamp = stampAt(101.5);
			expect(isStampAttachedToRuler(stamp, near[0], near, 1)).toBe(false);
			expect(isStampAttachedToRuler(stamp, near[1], near, 1)).toBe(true);
		});

		it('attaches to both rulers on an exact tie', () => {
			const near: RulerItem[] = [
				{ id: 'a', y: 100 },
				{ id: 'b', y: 102 },
			];
			const stamp = stampAt(101);
			expect(isStampAttachedToRuler(stamp, near[0], near, 1)).toBe(true);
			expect(isStampAttachedToRuler(stamp, near[1], near, 1)).toBe(true);
		});
	});

	describe('distributeRulersEvenly', () => {
		it('returns didDistribute: false when fewer than 3 rulers', () => {
			const res = distributeRulersEvenly([
				{ id: 'r1', y: 10 },
				{ id: 'r2', y: 20 },
			]);
			expect(res.didDistribute).toBe(false);
		});

		it('distributes intermediate rulers evenly between top and bottom', () => {
			const list: RulerItem[] = [
				{ id: 'r1', y: 0 },
				{ id: 'r2', y: 10 },
				{ id: 'r3', y: 100 },
			];
			const res = distributeRulersEvenly(list);
			expect(res.didDistribute).toBe(true);
			expect(res.rulers.map((r) => r.y)).toEqual([0, 50, 100]);
		});

		it('updates attached stamps when rulersAttachContent is enabled', () => {
			const list: RulerItem[] = [
				{ id: 'r1', y: 0 },
				{ id: 'r2', y: 10 },
				{ id: 'r3', y: 100 },
			];
			const stamps = [stampAt(10)];
			const res = distributeRulersEvenly(list, {
				rulersAttachContent: true,
				stamps,
				u: 1,
			});
			expect(res.didDistribute).toBe(true);
			expect(res.stamps?.[0].y).toBe(50);
		});
	});
});
