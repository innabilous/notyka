import { ICON_BACKGROUND, ICON_FOREGROUND } from '@/constants/pwa.constants';

interface AppIconArtworkProps {
	size: number;
	// Share of the icon edge taken by the note; the rest is padding so maskable icons are never cropped
	noteScale?: number;
}

/**
 * The app icon: a note on the brand color. Rendered by `ImageResponse` (satori), so it only uses
 * inline styles and inline SVG, no CSS classes or web fonts.
 */
export function AppIconArtwork({ size, noteScale = 0.58 }: AppIconArtworkProps) {
	const noteSize = Math.round(size * noteScale);
	return (
		<div
			style={{
				width: size,
				height: size,
				display: 'flex',
				alignItems: 'center',
				justifyContent: 'center',
				background: ICON_BACKGROUND,
			}}
		>
			<svg
				width={noteSize}
				height={noteSize}
				viewBox="0 0 24 24"
				fill="none"
				stroke={ICON_FOREGROUND}
				strokeWidth={2}
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<path d="M9 18V5l12-2v13" />
				<circle cx="6" cy="18" r="3" />
				<circle cx="18" cy="16" r="3" />
			</svg>
		</div>
	);
}
