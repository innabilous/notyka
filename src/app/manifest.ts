import type { MetadataRoute } from 'next';
import {
	APP_DESCRIPTION,
	APP_FULL_NAME,
	APP_NAME,
	SPLASH_BACKGROUND,
	THEME_COLOR_DARK,
} from '@/constants/pwa.constants';
import { getPwaIconUrl } from '@/helpers/pwa.helpers';

export default function manifest(): MetadataRoute.Manifest {
	return {
		name: APP_FULL_NAME,
		short_name: APP_NAME,
		description: APP_DESCRIPTION,
		lang: 'uk',
		start_url: '/',
		scope: '/',
		display: 'standalone',
		background_color: SPLASH_BACKGROUND,
		theme_color: THEME_COLOR_DARK,
		icons: [
			{ src: getPwaIconUrl(192), sizes: '192x192', type: 'image/png', purpose: 'any' },
			{ src: getPwaIconUrl(512), sizes: '512x512', type: 'image/png', purpose: 'any' },
			// The same artwork keeps the note inside the central safe zone, so it survives any mask
			{ src: getPwaIconUrl(512), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
		],
	};
}
