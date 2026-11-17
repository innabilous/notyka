import { ImageResponse } from 'next/og';
import { AppIconArtwork } from '@/components/common/app-icon-artwork';

export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

// Browser tab icon
export default function Icon() {
	return new ImageResponse(<AppIconArtwork size={size.width} noteScale={0.8} />, { ...size });
}
