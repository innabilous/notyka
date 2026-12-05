import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// One id per build, shared by Next.js and the service worker's cache names. The config is evaluated in
// several build processes, so the id is created once and handed down through the environment.
process.env.NOTYKA_BUILD_ID ??= Date.now().toString(36);
const buildId = process.env.NOTYKA_BUILD_ID;
process.env.NOTYKA_BUILD_TIME ??= new Date().toISOString();

const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/** Short hash of the built commit; 'local' when git is not available (e.g. a bare build context) */
function getGitCommitHash() {
	try {
		return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		return 'local';
	}
}

/** @type {import('next').NextConfig} */
const nextConfig = {
	reactStrictMode: true,
	generateBuildId: async () => buildId,
	env: {
		BUILD_ID: buildId,
		// Version shown in the app and build metadata for bug reports
		NEXT_PUBLIC_APP_VERSION: packageJson.version,
		NEXT_PUBLIC_GIT_HASH: getGitCommitHash(),
		NEXT_PUBLIC_BUILD_TIME: process.env.NOTYKA_BUILD_TIME,
	},
};

export default nextConfig;
