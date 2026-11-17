export const BUILD_ID_PLACEHOLDER = '__BUILD_ID__';

const BUILD_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

/**
 * Puts the build id into the service worker template. The id names the worker's caches, so a
 * template without exactly one placeholder (every build would share caches) is an error.
 */
export function renderServiceWorker(template: string, buildId: string): string {
	if (!BUILD_ID_PATTERN.test(buildId)) {
		throw new Error(`Invalid service worker build id: ${buildId}`);
	}

	const quotedPlaceholder = `'${BUILD_ID_PLACEHOLDER}'`;
	const occurrences = template.split(quotedPlaceholder).length - 1;
	if (occurrences !== 1) {
		throw new Error(
			`The service worker template must contain ${quotedPlaceholder} exactly once, found ${occurrences}`,
		);
	}
	return template.replace(quotedPlaceholder, `'${buildId}'`);
}
