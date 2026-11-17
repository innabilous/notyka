import { ProjectItem } from '@/types/storage.types';

/** Number of stamps on a saved sheet, shown in the projects list */
export function getProjectStampCount(project: Pick<ProjectItem, 'layers'>): number {
	return project.layers.filter((layer) => layer.type === 'stamp').length;
}
