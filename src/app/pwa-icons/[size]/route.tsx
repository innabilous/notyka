import { ImageResponse } from 'next/og';
import { AppIconArtwork } from '@/components/common/app-icon-artwork';
import { PWA_ICON_SIZES } from '@/constants/pwa.constants';
import { parsePwaIconSize } from '@/helpers/pwa.helpers';

// The sizes listed in the web manifest are generated at build time; any other size gets a 404 below
export function generateStaticParams() {
	return PWA_ICON_SIZES.map((size) => ({ size: String(size) }));
}

export async function GET(
	_request: Request,
	context: { params: Promise<{ size: string }> },
) {
	const { size: rawSize } = await context.params;
	const size = parsePwaIconSize(rawSize);
	if (size === null) return new Response('Not found', { status: 404 });

	return new ImageResponse(<AppIconArtwork size={size} />, { width: size, height: size });
}
