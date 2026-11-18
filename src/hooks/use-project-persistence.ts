import { RefObject, useCallback, useEffect, useRef } from 'react';
import type { CanvasStageHandle } from '@/components/editor/canvas-stage';
import { createIdleDebounce, IdleDebounce } from '@/helpers/idle-debounce.helpers';
import { MAX_PROJECTS } from '@/helpers/project-limit.helpers';
import { saveProjectAsCurrent } from '@/services/storage.service';

// Wait after the last change, then up to this long for an idle moment before saving
export const AUTOSAVE_DELAY_MS = 800;
export const AUTOSAVE_IDLE_TIMEOUT_MS = 3000;

interface UseProjectPersistenceOptions {
	stageRef: RefObject<CanvasStageHandle | null>;
	countPatternRef: RefObject<readonly string[]>;
	showToast: (message: string) => void;
}

/**
 * Saving the open project: one place that serializes the stage and writes it, an autosave that
 * waits for a quiet moment, and a flush for the moments the page may be killed.
 */
export function useProjectPersistence({
	stageRef,
	countPatternRef,
	showToast,
}: UseProjectPersistenceOptions) {
	//! Єдина точка збереження проєкту: раніше було 3 копії без обробки помилок
	const saveFailedNotifiedRef = useRef<boolean>(false);
	const persistProject = useCallback(async (): Promise<boolean> => {
		const stage = stageRef.current;
		if (!stage) return false;
		try {
			const project = await stage.serializeProject();
			if (!project) return false;
			project.countPattern = [...countPatternRef.current];
			//! Проєкт і вказівник на поточну сесію пишуться однією транзакцією (раніше — двічі, двома копіями)
			const evicted = await saveProjectAsCurrent(project);
			//! Ліміт історії діє по-справжньому: найстаріші проєкти видаляються, і користувач має про це знати
			if (evicted > 0)
				showToast(`Історія повна (${MAX_PROJECTS}): видалено найстаріші проєкти (${evicted})`);
			saveFailedNotifiedRef.current = false;
			return true;
		} catch (error) {
			console.warn('Failed to persist project:', error);
			//! Показуємо тост один раз, щоб не спамити при кожному автозбереженні
			if (!saveFailedNotifiedRef.current) {
				saveFailedNotifiedRef.current = true;
				showToast('Не вдалося зберегти проєкт. Експортуйте зображення вручну');
			}
			return false;
		}
	}, [countPatternRef, showToast, stageRef]);

	//! Автозбереження чекає паузу після останньої зміни, а потім простою браузера, щоб важке кодування й запис
	//! не потрапляли посеред малювання
	const autoSaveRef = useRef<IdleDebounce | null>(null);
	useEffect(() => {
		const autoSave = createIdleDebounce(
			() => {
				void persistProject();
			},
			AUTOSAVE_DELAY_MS,
			AUTOSAVE_IDLE_TIMEOUT_MS,
		);
		autoSaveRef.current = autoSave;
		return () => {
			autoSave.cancel();
			autoSaveRef.current = null;
		};
	}, [persistProject]);

	const scheduleAutoSave = useCallback(() => {
		autoSaveRef.current?.schedule();
	}, []);

	const cancelAutoSave = useCallback(() => {
		autoSaveRef.current?.cancel();
	}, []);

	// Immediately run the pending debounced autosave (if any)
	const flushPendingSave = useCallback(() => {
		autoSaveRef.current?.flush();
	}, []);

	//! beforeunload не спрацьовує на мобільних браузерах (iOS) — використовуємо
	//! visibilitychange + pagehide, щоб скинути відкладене автозбереження
	useEffect(() => {
		const handleVisibilityChange = () => {
			if (document.visibilityState === 'hidden') flushPendingSave();
		};

		document.addEventListener('visibilitychange', handleVisibilityChange);
		window.addEventListener('pagehide', flushPendingSave);
		return () => {
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			window.removeEventListener('pagehide', flushPendingSave);
		};
	}, [flushPendingSave]);

	return { persistProject, scheduleAutoSave, cancelAutoSave, flushPendingSave };
}
