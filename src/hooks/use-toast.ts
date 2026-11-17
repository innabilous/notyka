import { useCallback, useEffect, useRef, useState } from 'react';

export const TOAST_DURATION_MS = 1800;

/** One toast slot: a new message replaces the current one and restarts the timer */
export function useToast(durationMs: number = TOAST_DURATION_MS) {
	const [toastText, setToastText] = useState<string>('');
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const showToast = useCallback(
		(message: string) => {
			setToastText(message);
			if (timerRef.current) clearTimeout(timerRef.current);
			timerRef.current = setTimeout(() => {
				timerRef.current = null;
				setToastText('');
			}, durationMs);
		},
		[durationMs],
	);

	// A timer that outlives the component would set state on an unmounted tree
	useEffect(
		() => () => {
			if (timerRef.current) clearTimeout(timerRef.current);
		},
		[],
	);

	return { toastText, showToast };
}
