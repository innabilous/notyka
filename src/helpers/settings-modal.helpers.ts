/**
 * Helpers for SettingsModal danger zone actions and confirmations.
 */

export type DangerZoneAction = 'settings' | 'all';

export interface DangerConfirmContent {
	title: string;
	description: string;
}

export function getDangerConfirmContent(action: DangerZoneAction): DangerConfirmContent {
	if (action === 'settings') {
		return {
			title: 'Скинути налаштування?',
			description:
				'Усі налаштування інструментів та штампів повернуться до початкових. Малюнок на полотні збережеться.',
		};
	}
	return {
		title: 'Очистити всі дані?',
		description:
			'Буде повністю видалено історію проєктів, сесію та налаштування. Додаток повернеться до початкового стану.',
	};
}

export interface DangerActionHandlers {
	onResetSettings: () => void;
	onClearAllData: () => void;
	resetAppearance: () => void;
	setColorScheme: (scheme: 'auto') => void;
}

export function executeDangerAction(
	action: DangerZoneAction,
	handlers: DangerActionHandlers,
): void {
	if (action === 'settings') {
		handlers.onResetSettings();
	} else {
		handlers.onClearAllData();
	}
	handlers.resetAppearance();
	handlers.setColorScheme('auto');
}
