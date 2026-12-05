'use client';

import React, { useState } from 'react';
import {
	Box,
	Button,
	Center,
	Divider,
	Group,
	Menu,
	Modal,
	Paper,
	ScrollArea,
	SegmentedControl,
	Stack,
	Switch,
	Tabs,
	Text,
	useComputedColorScheme,
	useMantineColorScheme,
} from '@mantine/core';
import {
	BoxSelect,
	Clock,
	Eraser,
	Gauge,
	Layers,
	LayoutPanelTop,
	ListOrdered,
	Monitor,
	SquaresIntersect,
	Moon,
	MousePointer,
	Music,
	Music2,
	Pencil,
	Palette,
	PenTool,
	Plus,
	RotateCcw,
	Ruler,
	Settings,
	Shapes,
	Sliders,
	Stamp,
	Sun,
	Trash2,
	Type,
} from 'lucide-react';
import { useAppearance } from '@/theme/app-theme-provider';
import { ACCENT_SKIN_METADATA, ACCENT_SKIN_ORDER } from '@/theme/theme';
import { DEFAULT_VISIBLE_STAMP_CATEGORIES } from '@/constants/editor.constants';
import { APP_BUILD_TIME, APP_GIT_HASH, APP_VERSION } from '@/constants/app.constants';
import { INTERFACE_MODE_LABELS, InterfaceMode } from '@/helpers/interface-mode.helpers';
import { NOTE_NAMING_SYSTEM_CONFIGS } from '@/constants/stamps.constants';
import {
	NOTE_NAMING_SYSTEM_IDS,
	NoteNamingSystem,
	StampCategory,
	ToolMode,
	isAccentSkin,
	isDarkSurfaceTone,
	isLightSurfaceTone,
	isNoteNamingSystem,
} from '@/types/editor.types';
import {
	DangerZoneAction,
	executeDangerAction,
	getDangerConfirmContent,
} from '@/helpers/settings-modal.helpers';
import classes from './settings-modal.module.css';

function isColorSchemeMode(val: string): val is 'dark' | 'light' | 'auto' {
	return val === 'dark' || val === 'light' || val === 'auto';
}

interface SettingsModalProps {
	opened: boolean;
	visibleTools: Record<ToolMode, boolean>;
	visibleStampCategories: Record<StampCategory, boolean>;
	compactRulers?: boolean;
	noteNamingSystem?: NoteNamingSystem;
	onToggleTool: (tool: ToolMode) => void;
	onToggleStampCategory: (category: StampCategory) => void;
	onToggleCompactRulers?: () => void;
	selectRectEnabled?: boolean;
	selectIntersectEnabled?: boolean;
	onToggleSelectRect?: () => void;
	onToggleSelectIntersect?: () => void;
	onChangeNoteNamingSystem?: (system: NoteNamingSystem) => void;
	interfaceMode: InterfaceMode;
	/** «Власний» can be chosen: the current set is custom or one is remembered */
	hasCustomInterface: boolean;
	onChangeInterfaceMode: (mode: InterfaceMode) => void;
	onResetSettings: () => void;
	onClearAllData: () => void;
	onClose: () => void;
}

type SettingsTab = 'theme' | 'notes' | 'interface';

function isSettingsTab(val: string | null): val is SettingsTab {
	return val === 'theme' || val === 'notes' || val === 'interface';
}

const INTERFACE_MODES: readonly InterfaceMode[] = ['minimal', 'basic', 'full', 'custom'];

const INTERFACE_MODE_HINTS: Record<InterfaceMode, string> = {
	minimal: 'Ноти, акорди й рахунок — щоб підписати ноти',
	basic: 'Усі музичні розділи й текст, без малюнків і фігур',
	full: 'Усі інструменти й розділи',
	custom: 'Ваш набір перемикачів нижче; пресет можна спробувати й повернутися',
};

function isInterfaceMode(val: string): val is InterfaceMode {
	return INTERFACE_MODES.some((mode) => mode === val);
}

const TOOLS_CONFIG: {
	id: ToolMode;
	label: string;
	icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
	{ id: 'select', label: 'Виділення', icon: MousePointer },
	{ id: 'pencil', label: 'Олівець', icon: Pencil },
	{ id: 'stamp', label: 'Штамп', icon: Stamp },
	{ id: 'ruler', label: 'Лінійка', icon: Ruler },
	{ id: 'eraser', label: 'Гумка', icon: Eraser },
];

const CATEGORIES_CONFIG: {
	id: StampCategory;
	label: string;
	icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
	{ id: 'notes', label: 'Ноти', icon: Music },
	{ id: 'chords', label: 'Акорди', icon: Layers },
	{ id: 'count', label: 'Рахунок', icon: ListOrdered },
	{ id: 'clefs', label: 'Ключі', icon: Music2 },
	{ id: 'rests', label: 'Паузи', icon: Clock },
	{ id: 'meter', label: 'Розміри', icon: Gauge },
	{ id: 'barmarks', label: 'Такти й динаміка', icon: Sliders },
	{ id: 'custom', label: 'Власні', icon: Plus },
	{ id: 'text', label: 'Текст', icon: Type },
	{ id: 'draw', label: 'Малюнок', icon: PenTool },
	{ id: 'shapes', label: 'Фігури', icon: Shapes },
];

export function SettingsModal({
	opened,
	visibleTools,
	visibleStampCategories,
	compactRulers = false,
	noteNamingSystem,
	onToggleTool,
	onToggleStampCategory,
	onToggleCompactRulers,
	selectRectEnabled = false,
	selectIntersectEnabled = false,
	onToggleSelectRect,
	onToggleSelectIntersect,
	onChangeNoteNamingSystem,
	interfaceMode,
	hasCustomInterface,
	onChangeInterfaceMode,
	onResetSettings,
	onClearAllData,
	onClose,
}: SettingsModalProps) {
	const { colorScheme, setColorScheme } = useMantineColorScheme({ keepTransitions: true });
	const computedColorScheme = useComputedColorScheme('dark');
	const { config, setAccentSkin, setDarkTone, setLightTone, resetAppearance } = useAppearance();
	//! Остання вкладка лишається, поки сторінка відкрита
	const [tab, setTab] = useState<SettingsTab>('theme');
	const [confirmModal, setConfirmModal] = useState<DangerZoneAction | null>(null);
	const confirmContent = confirmModal ? getDangerConfirmContent(confirmModal) : null;

	return (
		<>
			<Modal
				opened={opened}
				onClose={onClose}
				title={
					<Group gap="xs">
						<Settings size={20} />
						<Text fw={600} size="md">
							Налаштування
						</Text>
					</Group>
				}
				size="sm"
				//! Не по центру: інакше вкладки стрибають під пальцем, бо висота вкладок різна
				centered={false}
				yOffset="6dvh"
			>
				{/* Settings grouped in tabs, so each group fits a phone screen */}
				<Tabs
					value={tab}
					onChange={(value) => {
						if (isSettingsTab(value)) setTab(value);
					}}
				>
					<Tabs.List grow mb="xs">
						<Tabs.Tab value="theme" leftSection={<Palette size={14} />}>
							Тема
						</Tabs.Tab>
						<Tabs.Tab value="notes" leftSection={<Music size={14} />}>
							Ноти
						</Tabs.Tab>
						<Tabs.Tab value="interface" leftSection={<LayoutPanelTop size={14} />}>
							Інтерфейс
						</Tabs.Tab>
					</Tabs.List>
					<ScrollArea.Autosize className={classes.scrollArea} type="hover" scrollbarSize={4}>
						<Tabs.Panel value="theme">
							<Stack gap="md" py="xs">
								{/* Appearance theme */}
								<Stack gap="xs">
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.05em">
										Тема оформлення
									</Text>
									<SegmentedControl
										fullWidth
										size="xs"
										value={colorScheme}
										onChange={(val) => {
											if (isColorSchemeMode(val)) setColorScheme(val);
										}}
										data={[
											{
												value: 'auto',
												label: (
													<Center className={classes.segmentLabelContent}>
														<Monitor size={14} />
														<span>Системна</span>
													</Center>
												),
											},
											{
												value: 'dark',
												label: (
													<Center className={classes.segmentLabelContent}>
														<Moon size={14} />
														<span>Темна</span>
													</Center>
												),
											},
											{
												value: 'light',
												label: (
													<Center className={classes.segmentLabelContent}>
														<Sun size={14} />
														<span>Світла</span>
													</Center>
												),
											},
										]}
									/>

									{/* Surface tone */}
									<Stack gap={4} mt={4}>
										<Text size="xs" c="dimmed">
											Тон поверхні (
											{computedColorScheme === 'dark' ? 'темний' : 'світлий'})
										</Text>
										{computedColorScheme === 'dark' ? (
											<SegmentedControl
												fullWidth
												size="xs"
												value={config.darkTone}
												onChange={(val) => {
													if (isDarkSurfaceTone(val)) setDarkTone(val);
												}}
												classNames={{
													root: classes.compactSegmentRoot,
													label: classes.compactSegmentLabel,
												}}
												data={[
													{ value: 'oled', label: 'Pure OLED' },
													{ value: 'obsidian', label: 'Obsidian' },
													{ value: 'carbon', label: 'Carbon' },
													{ value: 'tinted', label: 'Tinted' },
												]}
											/>
										) : (
											<SegmentedControl
												fullWidth
												size="xs"
												value={config.lightTone}
												onChange={(val) => {
													if (isLightSurfaceTone(val)) setLightTone(val);
												}}
												classNames={{
													root: classes.compactSegmentRoot,
													label: classes.compactSegmentLabel,
												}}
												data={[
													{ value: 'pure', label: 'Pure White' },
													{ value: 'anodized', label: 'Anodized' },
													{ value: 'cotton', label: 'Cotton' },
													{ value: 'tinted', label: 'Tinted' },
												]}
											/>
										)}
									</Stack>

									{/* Accent skin */}
									<Stack gap={4} mt={4}>
										<Text size="xs" c="dimmed">
											Акцентний скін
										</Text>
										<SegmentedControl
											fullWidth
											size="xs"
											value={config.accentSkin}
											onChange={(val) => {
												if (isAccentSkin(val)) setAccentSkin(val);
											}}
											classNames={{
												root: classes.compactSegmentRoot,
												label: classes.skinSegmentLabel,
											}}
											data={ACCENT_SKIN_ORDER.map((skinId) => {
												const meta = ACCENT_SKIN_METADATA[skinId];
												return {
													value: skinId,
													label: (
														<Stack
															gap={3}
															align="center"
															justify="center"
															className={classes.skinOptionStack}
														>
															<div className={classes.skinDot} data-skin={skinId} />
															<span className={classes.skinLabelText}>
																{meta.shortLabel}
															</span>
														</Stack>
													),
												};
											})}
										/>
									</Stack>
								</Stack>
							</Stack>
						</Tabs.Panel>
						<Tabs.Panel value="notes">
							<Stack gap="md" py="xs">
								{/* Musical notation system */}
								<Stack gap="xs">
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.05em">
										Позначення нот
									</Text>
									<Paper p="xs" radius="lg" className={classes.rowCard}>
										<SegmentedControl
											fullWidth
											orientation="vertical"
											size="xs"
											value={noteNamingSystem ?? 'solfege-uk'}
											onChange={(val) => {
												if (isNoteNamingSystem(val) && onChangeNoteNamingSystem) {
													onChangeNoteNamingSystem(val);
												}
											}}
											classNames={{
												root: classes.compactSegmentRoot,
												label: classes.notationSegmentLabel,
											}}
											data={NOTE_NAMING_SYSTEM_IDS.map((sysId) => {
												const cfg = NOTE_NAMING_SYSTEM_CONFIGS[sysId];
												return {
													value: sysId,
													label: (
														<Stack gap={2} align="flex-start" w="100%" py={1}>
															<Text size="xs" fw={600} lh={1.2}>
																{cfg.label}
															</Text>
															<Text size="xs" c="dimmed" lh={1.2}>
																{cfg.example}
															</Text>
														</Stack>
													),
												};
											})}
										/>
									</Paper>
								</Stack>
							</Stack>
						</Tabs.Panel>
						<Tabs.Panel value="interface">
							<Stack gap="md" py="xs">
								{/* Interface mode: presets over the tool and section switches below */}
								<Stack gap="xs">
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.05em">
										Режим інтерфейсу
									</Text>
									<SegmentedControl
										fullWidth
										size="xs"
										value={interfaceMode}
										onChange={(val) => {
											if (isInterfaceMode(val)) onChangeInterfaceMode(val);
										}}
										classNames={{
											root: classes.compactSegmentRoot,
											label: classes.compactSegmentLabel,
										}}
										data={INTERFACE_MODES.map((mode) => ({
											value: mode,
											label: INTERFACE_MODE_LABELS[mode],
											disabled: mode === 'custom' && !hasCustomInterface,
										}))}
									/>
									<Text size="xs" c="dimmed">
										{INTERFACE_MODE_HINTS[interfaceMode]}
									</Text>
								</Stack>

								<Divider />

								{/* Group 1: Tools */}
								<Stack gap="xs">
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.05em">
										Інструменти
									</Text>
									<Stack gap="xs">
										{TOOLS_CONFIG.map(({ id, label, icon: Icon }) => {
											const isChecked = visibleTools[id] ?? true;
											return (
												<Paper key={id} p="xs" radius="lg" className={classes.rowCard}>
													<Box component="label" className={classes.rowButton}>
														<Group
															justify="space-between"
															align="center"
															wrap="nowrap"
															className={classes.rowGroup}
														>
															<Group gap="sm" align="center" wrap="nowrap">
																<Icon size={18} className={classes.rowIcon} />
																<Text size="sm" fw={500}>
																	{label}
																</Text>
															</Group>
															<Switch
																checked={isChecked}
																onChange={() => onToggleTool(id)}
																size="sm"
																className={classes.rowSwitch}
																aria-label={label}
															/>
														</Group>
													</Box>
												</Paper>
											);
										})}
									</Stack>
								</Stack>

								<Divider />

								{/* Group 2: Stamp categories */}
								<Stack gap="xs">
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.05em">
										Розділи штампу
									</Text>
									<Stack gap="xs">
										{CATEGORIES_CONFIG.map(({ id, label, icon: Icon }) => {
											const isChecked =
												visibleStampCategories[id] ??
												DEFAULT_VISIBLE_STAMP_CATEGORIES[id];
											return (
												<Paper key={id} p="xs" radius="lg" className={classes.rowCard}>
													<Box component="label" className={classes.rowButton}>
														<Group
															justify="space-between"
															align="center"
															wrap="nowrap"
															className={classes.rowGroup}
														>
															<Group gap="sm" align="center" wrap="nowrap">
																<Icon size={18} className={classes.rowIcon} />
																<Text size="sm" fw={500}>
																	{label}
																</Text>
															</Group>
															<Switch
																checked={isChecked}
																onChange={() => onToggleStampCategory(id)}
																size="sm"
																className={classes.rowSwitch}
																aria-label={label}
															/>
														</Group>
													</Box>
												</Paper>
											);
										})}
									</Stack>
								</Stack>

								<Divider />

								{/*! Додаткові способи вибору: типово лише ласо і «Повністю» (194) */}
								<Stack gap="xs">
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.05em">
										Вибір
									</Text>
									<Paper p="xs" radius="lg" className={classes.rowCard}>
										<Box component="label" className={classes.rowButton}>
											<Group
												justify="space-between"
												align="center"
												wrap="nowrap"
												className={classes.rowGroup}
											>
												<Group gap="sm" align="center" wrap="nowrap">
													<BoxSelect size={18} className={classes.rowIcon} />
													<Stack gap={2}>
														<Text size="sm" fw={500}>
															Рамка
														</Text>
														<Text size="xs" c="dimmed">
															{selectRectEnabled
																? 'Кнопки «Ласо» і «Рамка» на панелі вибору'
																: 'Вимкнено: кілька елементів обводять ласо'}
														</Text>
													</Stack>
												</Group>
												<Switch
													checked={selectRectEnabled}
													onChange={onToggleSelectRect}
													size="sm"
													className={classes.rowSwitch}
													aria-label="Рамка"
												/>
											</Group>
										</Box>
									</Paper>
									<Paper p="xs" radius="lg" className={classes.rowCard}>
										<Box component="label" className={classes.rowButton}>
											<Group
												justify="space-between"
												align="center"
												wrap="nowrap"
												className={classes.rowGroup}
											>
												<Group gap="sm" align="center" wrap="nowrap">
													<SquaresIntersect size={18} className={classes.rowIcon} />
													<Stack gap={2}>
														<Text size="sm" fw={500}>
															Перетин
														</Text>
														<Text size="xs" c="dimmed">
															{selectIntersectEnabled
																? 'Кнопки «Повністю» і «Перетин» на панелі вибору'
																: 'Вимкнено: вибираються лише ті, що цілком усередині'}
														</Text>
													</Stack>
												</Group>
												<Switch
													checked={selectIntersectEnabled}
													onChange={onToggleSelectIntersect}
													size="sm"
													className={classes.rowSwitch}
													aria-label="Перетин"
												/>
											</Group>
										</Box>
									</Paper>
								</Stack>

								<Divider />

								{/* Group 4: Ruler toolbar layout */}
								<Stack gap="xs">
									<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.05em">
										Панель лінійок
									</Text>
									<Paper p="xs" radius="lg" className={classes.rowCard}>
										<Box component="label" className={classes.rowButton}>
											<Group
												justify="space-between"
												align="center"
												wrap="nowrap"
												className={classes.rowGroup}
											>
												<Group gap="sm" align="center" wrap="nowrap">
													<Ruler size={18} className={classes.rowIcon} />
													<Stack gap={2}>
														<Text size="sm" fw={500}>
															Компактний вигляд у топбарі
														</Text>
														<Text size="xs" c="dimmed">
															{compactRulers
																? 'Усі кнопки лінійок розташовані зверху в один рядок'
																: 'Основний вигляд: панель у 2 колонки над футером'}
														</Text>
													</Stack>
												</Group>
												<Switch
													checked={compactRulers}
													onChange={onToggleCompactRulers}
													size="sm"
													className={classes.rowSwitch}
													aria-label="Компактний вигляд у топбарі"
												/>
											</Group>
										</Box>
									</Paper>
								</Stack>
							</Stack>
						</Tabs.Panel>
					</ScrollArea.Autosize>
				</Tabs>
				{/* Danger zone: always under the tabs, behind one button and a confirmation */}
				<Divider my="sm" />
				<Menu
					position="top"
					width="target"
					withinPortal
					classNames={{ dropdown: classes.dangerMenu }}
				>
					<Menu.Target>
						<Button
							variant="subtle"
							color="red"
							size="xs"
							leftSection={<RotateCcw size={14} />}
							fullWidth
						>
							Скинути або очистити…
						</Button>
					</Menu.Target>
					<Menu.Dropdown>
						<Menu.Item
							leftSection={<RotateCcw size={16} />}
							onClick={() => setConfirmModal('settings')}
						>
							Скинути налаштування
						</Menu.Item>
						<Menu.Item
							color="red"
							leftSection={<Trash2 size={16} />}
							onClick={() => setConfirmModal('all')}
						>
							Очистити всі дані
						</Menu.Item>
					</Menu.Dropdown>
				</Menu>
				{/* App version and build, for bug reports */}
				<Text size="xs" c="dimmed" ta="center" mt={6} title={APP_BUILD_TIME}>
					Notyka {APP_VERSION} · {APP_GIT_HASH}
				</Text>
			</Modal>

			{/* Confirmation dialog */}
			<Modal
				opened={!!confirmModal}
				onClose={() => setConfirmModal(null)}
				title={
					<Text fw={600} size="md">
						{confirmContent?.title}
					</Text>
				}
				size="xs"
				centered
			>
				<Stack gap="md">
					<Text size="sm" c="dimmed">
						{confirmContent?.description}
					</Text>
					<Group justify="flex-end" gap="xs">
						<Button variant="default" size="xs" onClick={() => setConfirmModal(null)}>
							Скасувати
						</Button>
						<Button
							color="red"
							size="xs"
							onClick={() => {
								if (!confirmModal) return;
								const action = confirmModal;
								setConfirmModal(null);
								executeDangerAction(action, {
									onResetSettings,
									onClearAllData,
									resetAppearance,
									setColorScheme,
								});
							}}
						>
							Так
						</Button>
					</Group>
				</Stack>
			</Modal>
		</>
	);
}
