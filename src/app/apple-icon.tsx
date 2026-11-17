import { ImageResponse } from 'next/og';
import { AppIconArtwork } from '@/components/common/app-icon-artwork';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

// iOS home screen icon; iOS rounds the corners itself, so the artwork is full-bleed
export default function AppleIcon() {
	return new ImageResponse(<AppIconArtwork size={size.width} />, { ...size });
}
