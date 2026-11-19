import { describe, expect, it, vi } from 'vitest';
import { executeDangerAction, getDangerConfirmContent } from '@/helpers/settings-modal.helpers';

describe('settings-modal.helpers', () => {
	describe('getDangerConfirmContent', () => {
		it('returns correct confirmation copy for settings reset', () => {
			const content = getDangerConfirmContent('settings');

			expect(content.title).toBe('Скинути налаштування?');
			expect(content.description).toContain('налаштування інструментів');
		});

		it('returns correct confirmation copy for clear all data', () => {
			const content = getDangerConfirmContent('all');

			expect(content.title).toBe('Очистити всі дані?');
			expect(content.description).toContain('повністю видалено історію');
		});
	});

	describe('executeDangerAction', () => {
		it('executes settings reset flow', () => {
			const handlers = {
				onResetSettings: vi.fn(),
				onClearAllData: vi.fn(),
				resetAppearance: vi.fn(),
				setColorScheme: vi.fn(),
			};

			executeDangerAction('settings', handlers);

			expect(handlers.onResetSettings).toHaveBeenCalledTimes(1);
			expect(handlers.onClearAllData).not.toHaveBeenCalled();
			expect(handlers.resetAppearance).toHaveBeenCalledTimes(1);
			expect(handlers.setColorScheme).toHaveBeenCalledWith('auto');
		});

		it('executes clear all data flow', () => {
			const handlers = {
				onResetSettings: vi.fn(),
				onClearAllData: vi.fn(),
				resetAppearance: vi.fn(),
				setColorScheme: vi.fn(),
			};

			executeDangerAction('all', handlers);

			expect(handlers.onClearAllData).toHaveBeenCalledTimes(1);
			expect(handlers.onResetSettings).not.toHaveBeenCalled();
			expect(handlers.resetAppearance).toHaveBeenCalledTimes(1);
			expect(handlers.setColorScheme).toHaveBeenCalledWith('auto');
		});
	});
});
