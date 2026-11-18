// The history keeps this many projects; each one can carry a long undo history, so storage is not unbounded
export const MAX_PROJECTS = 50;

export interface ProjectKey {
	id: string;
	updatedAt: number;
}

/**
 * Ids of the projects to delete so that at most `limit` remain: the least recently updated first.
 * The project being saved (`keepId`) is never chosen, even when it is the oldest.
 */
export function selectProjectsToEvict(
	projects: readonly ProjectKey[],
	keepId: string,
	limit: number = MAX_PROJECTS,
): string[] {
	const excess = projects.length - limit;
	if (excess <= 0) return [];

	return projects
		.filter((project) => project.id !== keepId)
		.sort((a, b) => a.updatedAt - b.updatedAt || a.id.localeCompare(b.id))
		.slice(0, excess)
		.map((project) => project.id);
}
