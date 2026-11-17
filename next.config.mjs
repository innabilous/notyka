// One id per build, shared by Next.js and the service worker's cache names. The config is evaluated in
// several build processes, so the id is created once and handed down through the environment.
process.env.NOTYKA_BUILD_ID ??= Date.now().toString(36);
const buildId = process.env.NOTYKA_BUILD_ID;

/** @type {import('next').NextConfig} */
const nextConfig = {
	reactStrictMode: false, // Canvas multi-pointer gesture listeners are easier to manage with single mount
	generateBuildId: async () => buildId,
	env: {
		BUILD_ID: buildId,
	},
};

export default nextConfig;
