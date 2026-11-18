import { ProjectItem, ProjectMeta } from '@/types/storage.types';

/** Number of stamps on a saved sheet, shown in the projects list */
export function getProjectStampCount(project: Pick<ProjectItem, 'layers'>): number {
	return project.layers.filter((layer) => layer.type === 'stamp').length;
}

/** The light record shown in the projects list; written together with every save of the project */
export function toProjectMeta(project: ProjectItem): ProjectMeta {
	return {
		id: project.id,
		title: project.title,
		updatedAt: project.updatedAt,
		thumbnail: project.thumbnail,
		hasImage: project.hasImage,
		stampCount: getProjectStampCount(project),
	};
}
