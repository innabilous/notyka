import { describe, expect, it } from 'vitest';
import { ProjectMeta } from '@/types/storage.types';
import { filterAndSortProjects } from '../project-filter.helpers';

const sampleProjects: ProjectMeta[] = [
	{
		id: '1',
		title: 'Гамма До-мажор',
		updatedAt: 1000,
		stampCount: 5,
		thumbnail: '',
		hasImage: false,
	},
	{
		id: '2',
		title: 'Бах Інвенція №1',
		updatedAt: 3000,
		stampCount: 12,
		thumbnail: '',
		hasImage: false,
	},
	{
		id: '3',
		title: 'Арпеджіо ля-мінор',
		updatedAt: 2000,
		stampCount: 2,
		thumbnail: '',
		hasImage: false,
	},
];

describe('filterAndSortProjects', () => {
	it('filters by query case-insensitively', () => {
		const result = filterAndSortProjects(sampleProjects, 'бах');
		expect(result).toHaveLength(1);
		expect(result[0].id).toBe('2');
	});

	it('returns all items when query is empty or whitespace', () => {
		expect(filterAndSortProjects(sampleProjects, '')).toHaveLength(3);
		expect(filterAndSortProjects(sampleProjects, '   ')).toHaveLength(3);
	});

	it('sorts by newest first by default (date-desc)', () => {
		const result = filterAndSortProjects(sampleProjects, '');
		expect(result.map((p) => p.id)).toEqual(['2', '3', '1']);
	});

	it('sorts by oldest first (date-asc)', () => {
		const result = filterAndSortProjects(sampleProjects, '', 'date-asc');
		expect(result.map((p) => p.id)).toEqual(['1', '3', '2']);
	});

	it('sorts by title alphabetically (title-asc)', () => {
		const result = filterAndSortProjects(sampleProjects, '', 'title-asc');
		expect(result.map((p) => p.title)).toEqual([
			'Арпеджіо ля-мінор',
			'Бах Інвенція №1',
			'Гамма До-мажор',
		]);
	});

	it('sorts by title descending (title-desc)', () => {
		const result = filterAndSortProjects(sampleProjects, '', 'title-desc');
		expect(result.map((p) => p.title)).toEqual([
			'Гамма До-мажор',
			'Бах Інвенція №1',
			'Арпеджіо ля-мінор',
		]);
	});
});
