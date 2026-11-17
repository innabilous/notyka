import { PWA_ICON_SIZES, PwaIconSize } from '@/constants/pwa.constants';

function isPwaIconSize(value: number): value is PwaIconSize {
	return PWA_ICON_SIZES.some((size) => size === value);
}

/** Parses a size from a URL segment; null for anything that is not a supported icon size */
export function parsePwaIconSize(raw: string): PwaIconSize | null {
	if (!/^\d+$/.test(raw)) return null;
	const value = Number(raw);
	return isPwaIconSize(value) ? value : null;
}

/** URL of the generated icon of the given size (served by `app/pwa-icons/[size]`) */
export function getPwaIconUrl(size: PwaIconSize): string {
	return `/pwa-icons/${size}`;
}
