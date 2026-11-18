/**
 * Formats a project title into a safe, valid filename for download/export.
 */
export function buildExportFileName(
	title: string | undefined | null,
	extension: 'png' | 'jpg' | 'pdf',
): string {
	const fallback = 'notyka-sheet';
	if (!title || !title.trim()) {
		return `${fallback}.${extension}`;
	}

	// Remove forbidden filesystem characters: < > : " / \ | ? * and control chars
	const sanitized = title
		.trim()
		.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
		.replace(/\s+/g, '-')
		.replace(/_+/g, '_')
		.replace(/^[-_.]+|[-_.]+$/g, '');

	const base = sanitized || fallback;
	return `${base}.${extension}`;
}
