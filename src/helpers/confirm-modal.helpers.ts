/**
 * Helpers for ConfirmModal default labels and state.
 */

export interface ConfirmModalLabels {
	confirmLabel: string;
	cancelLabel: string;
}

export const DEFAULT_CONFIRM_LABEL = 'Підтвердити';
export const DEFAULT_CANCEL_LABEL = 'Скасувати';

export function getConfirmModalLabels(
	confirmLabel?: string,
	cancelLabel?: string,
): ConfirmModalLabels {
	return {
		confirmLabel: confirmLabel ?? DEFAULT_CONFIRM_LABEL,
		cancelLabel: cancelLabel ?? DEFAULT_CANCEL_LABEL,
	};
}
