import { ProjectMeta } from '@/types/storage.types';

export type ProjectSortOption = 'date-desc' | 'date-asc' | 'title-asc' | 'title-desc';

/**
 * Filters project metadata list by search query and sorts by chosen criteria.
 */
export function filterAndSortProjects(
	projects: readonly ProjectMeta[],
	searchQuery: string,
	sortOption: ProjectSortOption = 'date-desc',
): ProjectMeta[] {
	const query = searchQuery.trim().toLowerCase();
	const filtered = query
		? projects.filter((p) => p.title.toLowerCase().includes(query))
		: projects;

	return [...filtered].sort((a, b) => {
		switch (sortOption) {
			case 'date-desc':
				return b.updatedAt - a.updatedAt;
			case 'date-asc':
				return a.updatedAt - b.updatedAt;
			case 'title-asc':
				return a.title.localeCompare(b.title, 'uk', { sensitivity: 'base' });
			case 'title-desc':
				return b.title.localeCompare(a.title, 'uk', { sensitivity: 'base' });
			default:
				return 0;
		}
	});
}
