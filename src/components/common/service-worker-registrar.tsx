'use client';

import { useEffect } from 'react';

/**
 * Registers the offline service worker once the page has loaded.
 * Production only: in development a caching worker would serve stale code and fight hot reload.
 */
export function ServiceWorkerRegistrar() {
	useEffect(() => {
		if (process.env.NODE_ENV !== 'production') return;
		if (!('serviceWorker' in navigator)) return;

		const register = () => {
			navigator.serviceWorker
				.register('/sw.js', { scope: '/', updateViaCache: 'none' })
				.catch((error: unknown) => {
					console.warn('Service worker registration failed:', error);
				});
		};

		// Registering after load keeps the worker's precaching from competing with the first paint
		if (document.readyState === 'complete') {
			register();
			return;
		}
		window.addEventListener('load', register, { once: true });
		return () => window.removeEventListener('load', register);
	}, []);

	return null;
}
