import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { renderServiceWorker } from '@/pwa/render-service-worker';

// Generated at build time, so the worker carries the id of this build
export const dynamic = 'force-static';

export async function GET() {
	const template = await readFile(
		path.join(process.cwd(), 'src', 'pwa', 'service-worker.js'),
		'utf8',
	);
	const script = renderServiceWorker(template, process.env.BUILD_ID ?? 'dev');

	return new Response(script, {
		headers: {
			'Content-Type': 'application/javascript; charset=utf-8',
			// The browser must always check for a new worker, or updates would never arrive
			'Cache-Control': 'no-cache, no-store, must-revalidate',
			'Service-Worker-Allowed': '/',
		},
	});
}
