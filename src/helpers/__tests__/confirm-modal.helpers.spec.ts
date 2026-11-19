import { describe, expect, it } from 'vitest';
import {
	DEFAULT_CANCEL_LABEL,
	DEFAULT_CONFIRM_LABEL,
	getConfirmModalLabels,
} from '@/helpers/confirm-modal.helpers';

describe('confirm-modal.helpers', () => {
	it('uses default labels when none are provided', () => {
		const labels = getConfirmModalLabels();

		expect(labels.confirmLabel).toBe(DEFAULT_CONFIRM_LABEL);
		expect(labels.cancelLabel).toBe(DEFAULT_CANCEL_LABEL);
	});

	it('uses custom labels when provided', () => {
		const labels = getConfirmModalLabels('Видалити', 'Назад');

		expect(labels.confirmLabel).toBe('Видалити');
		expect(labels.cancelLabel).toBe('Назад');
	});
});
