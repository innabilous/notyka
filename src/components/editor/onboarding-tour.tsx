'use client';

import { Tour } from '@mantine/core';
import { ToolMode } from '@/types/editor.types';

interface OnboardingTourProps {
	active: boolean;
	visibleTools: Readonly<Record<ToolMode, boolean>>;
	onClose: () => void;
	/** Switches to the stamp tool, so its panels exist when their steps open */
	onShowStamp: () => void;
}

// Mantine Menu.Target replaces the button id, so the menu button is found by its label
const MENU_BUTTON = '[aria-label="Меню опцій та файлів"]';

const LABELS = {
	skip: 'Пропустити',
	back: 'Назад',
	next: 'Далі',
	close: 'Готово',
	stepCounter: (current: number, total: number) => `${current} з ${total}`,
};

/**
 * First-run tour over the main controls; it can be run again from the help screen.
 * Steps of tools hidden in the settings are left out
 */
export function OnboardingTour({
	active,
	visibleTools,
	onClose,
	onShowStamp,
}: OnboardingTourProps) {
	const hasStamp = visibleTools.stamp;
	const steps = [
		<Tour.Step key="tools" target="#toolbar" position="top" title="Інструменти">
			Унизу — Вибір, Олівець, Штамп, Лінійка й Гумка. Зайві можна сховати в налаштуваннях.
		</Tour.Step>,
		hasStamp && (
			<Tour.Step
				key="stamp"
				target="#stamp-settings"
				position="top"
				title="Штамп"
				onStepOpen={onShowStamp}
			>
				Виберіть розділ і знак, потім торкніться полотна — штамп стане туди. Дотик по штампу в
				рамці показує ручки, довге натискання — редагувати будь-який штамп.
			</Tour.Step>
		),
		hasStamp && (
			<Tour.Step key="size" target="#brush-settings" position="bottom" title="Розмір і кольори">
				Розмір, кольори й кнопка ⇅ — перенести розмір чи кольори на інші штампи розділу.
			</Tour.Step>
		),
		visibleTools.select && (
			<Tour.Step key="select" target="#btn-select" position="top" title="Вибір">
				Дотик виділяє елемент, проведення пальцем — ласо або рамка для кількох.
			</Tour.Step>
		),
		<Tour.Step key="menu" target={MENU_BUTTON} position="bottom-end" title="Меню">
			Фото, проєкти, збереження, налаштування і «Довідка» — там цей тур можна пройти ще раз.
		</Tour.Step>,
	].filter((step) => step !== false);

	return (
		<Tour
			active={active}
			onClose={onClose}
			labels={LABELS}
			maxWidth={320}
			spotlightRadius={16}
			closeOnOverlayClick
		>
			{steps}
		</Tour>
	);
}
