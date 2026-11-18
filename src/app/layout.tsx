import type { Metadata, Viewport } from 'next';
import { ColorSchemeScript, mantineHtmlProps } from '@mantine/core';
import {
	APP_DESCRIPTION,
	APP_NAME,
	THEME_COLOR_DARK,
	THEME_COLOR_LIGHT,
} from '@/constants/pwa.constants';
import { ServiceWorkerRegistrar } from '@/components/common/service-worker-registrar';
import { AppThemeProvider } from '@/theme/app-theme-provider';
import { APPEARANCE_INIT_SCRIPT } from '@/theme/theme';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './globals.css';

export const metadata: Metadata = {
	title: 'Notyka — Мобільний фоторедактор нот',
	description: APP_DESCRIPTION,
	applicationName: APP_NAME,
	// Icons come from icon.tsx / apple-icon.tsx and the manifest from manifest.ts
	appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: 'black-translucent' },
	openGraph: {
		title: 'Notyka — Мобільний фоторедактор нот',
		description: APP_DESCRIPTION,
		siteName: APP_NAME,
		type: 'website',
		locale: 'uk_UA',
	},
};

export const viewport: Viewport = {
	width: 'device-width',
	initialScale: 1,
	maximumScale: 5,
	userScalable: true,
	viewportFit: 'cover',
	themeColor: [
		{ media: '(prefers-color-scheme: light)', color: THEME_COLOR_LIGHT },
		{ media: '(prefers-color-scheme: dark)', color: THEME_COLOR_DARK },
	],
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="uk" {...mantineHtmlProps}>
			<head>
				<ColorSchemeScript defaultColorScheme="auto" />
				<script
					id="notyka-appearance-init"
					dangerouslySetInnerHTML={{
						__html: APPEARANCE_INIT_SCRIPT,
					}}
				/>
			</head>
			<body>
				<AppThemeProvider>{children}</AppThemeProvider>
				<ServiceWorkerRegistrar />
			</body>
		</html>
	);
}
