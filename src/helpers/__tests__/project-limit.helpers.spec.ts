import { describe, expect, it } from 'vitest';
import { MAX_PROJECTS, selectProjectsToEvict } from '@/helpers/project-limit.helpers';

function projects(count: number): { id: string; updatedAt: number }[] {
	return Array.from({ length: count }, (_, i) => ({ id: `p${i}`, updatedAt: 1000 + i }));
}

describe('selectProjectsToEvict', () => {
	it('keeps the limit at 50', () => {
		expect(MAX_PROJECTS).toBe(50);
	});

	it('evicts nothing at or below the limit', () => {
		expect(selectProjectsToEvict(projects(5), 'p4', 5)).toEqual([]);
		expect(selectProjectsToEvict(projects(3), 'p2', 5)).toEqual([]);
		expect(selectProjectsToEvict([], 'x', 5)).toEqual([]);
	});

	it('evicts the single oldest project when one over the limit', () => {
		expect(selectProjectsToEvict(projects(6), 'p5', 5)).toEqual(['p0']);
	});

	it('evicts as many as the excess, oldest first', () => {
		expect(selectProjectsToEvict(projects(8), 'p7', 5)).toEqual(['p0', 'p1', 'p2']);
	});

	it('orders by update time, not by position in the input', () => {
		const shuffled = [
			{ id: 'new', updatedAt: 300 },
			{ id: 'old', updatedAt: 100 },
			{ id: 'mid', updatedAt: 200 },
		];
		expect(selectProjectsToEvict(shuffled, 'new', 2)).toEqual(['old']);
	});

	it('never evicts the project being saved, even if it is the oldest', () => {
		const list = [
			{ id: 'saving', updatedAt: 1 },
			{ id: 'a', updatedAt: 2 },
			{ id: 'b', updatedAt: 3 },
		];
		expect(selectProjectsToEvict(list, 'saving', 2)).toEqual(['a']);
	});

	it('breaks ties between equal dates by id, so the result is stable', () => {
		const list = [
			{ id: 'b', updatedAt: 5 },
			{ id: 'a', updatedAt: 5 },
			{ id: 'c', updatedAt: 9 },
		];
		expect(selectProjectsToEvict(list, 'c', 2)).toEqual(['a']);
	});

	it('does not modify its input', () => {
		const list = projects(6);
		const copy = list.map((p) => ({ ...p }));
		selectProjectsToEvict(list, 'p5', 5);
		expect(list).toEqual(copy);
	});

	it('uses the default limit', () => {
		expect(selectProjectsToEvict(projects(MAX_PROJECTS + 1), 'p50')).toEqual(['p0']);
	});
});
