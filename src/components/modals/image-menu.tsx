'use client';

import React from 'react';
import { Box, Menu, ScrollArea, Text } from '@mantine/core';
import {
	CircleHelp,
	Clock,
	Download,
	Eraser,
	FilePlus,
	ImagePlus,
	Printer,
	RotateCcw,
	Settings,
	Share2,
	Wand2,
} from 'lucide-react';
import classes from './image-menu.module.css';

export interface ImageMenuProps {
	opened: boolean;
	onClose?: () => void;
	onUploadClick: () => void;
	onNewBlank: () => void;
	onAutoAnnotate?: () => void;
	/** No photo on the sheet: auto-annotate would always find nothing (176) */
	autoAnnotateDisabled?: boolean;
	/** Shown only while the sheet has untouched auto labels (200) */
	onClearAutoAnnotate?: () => void;
	onOpenHistory: () => void;
	onOpenSettings: () => void;
	onOpenHelp: () => void;
	onClear: () => void;
	onSavePng: () => void;
	onSaveJpeg: () => void;
	onPrint: () => void;
	onShare: () => void;
	children?: React.ReactNode;
}

//! Меню замінено на Mantine Menu (фокус-трап, Esc, стрілки, без саморобного backdrop) (Task 120, 121)
export function ImageMenu({
	opened,
	onClose,
	onUploadClick,
	onNewBlank,
	onAutoAnnotate,
	autoAnnotateDisabled = false,
	onClearAutoAnnotate,
	onOpenHistory,
	onOpenSettings,
	onOpenHelp,
	onClear,
	onSavePng,
	onSaveJpeg,
	onPrint,
	onShare,
	children,
}: ImageMenuProps) {
	return (
		<Menu
			opened={opened}
			onChange={(isOpen) => {
				if (!isOpen) onClose?.();
			}}
			position="bottom-end"
			shadow="xl"
			radius="md"
			width={250}
			withinPortal
			closeOnItemClick
			classNames={{ item: classes.menuItem, divider: classes.menuDivider }}
		>
			{children ? <Menu.Target>{children}</Menu.Target> : null}

			<Menu.Dropdown id="image-menu" className={classes.menuDropdown}>
				<ScrollArea.Autosize
					className={classes.scrollArea}
					type="hover"
					scrollbars="y"
					scrollbarSize={5}
					offsetScrollbars
				>
					<Menu.Item leftSection={<ImagePlus size={16} />} onClick={onUploadClick}>
						Відкрити фото
					</Menu.Item>

					<Menu.Item leftSection={<FilePlus size={16} />} onClick={onNewBlank}>
						Новий білий аркуш
					</Menu.Item>

					{onAutoAnnotate && (
						<Menu.Item
							leftSection={<Wand2 size={16} />}
							onClick={onAutoAnnotate}
							disabled={autoAnnotateDisabled}
						>
							<Box>
								<Text size="sm">Автопідпис нот</Text>
								<Text size="xs" c="dimmed">
									{autoAnnotateDisabled
										? 'Спершу відкрийте фото'
										: 'Розпізнати ноти на фото'}
								</Text>
							</Box>
						</Menu.Item>
					)}

					{onClearAutoAnnotate && (
						<Menu.Item leftSection={<Eraser size={16} />} onClick={onClearAutoAnnotate}>
							<Box>
								<Text size="sm">Прибрати автопідпис</Text>
								<Text size="xs" c="dimmed">
									Виправлені вами ноти лишаться
								</Text>
							</Box>
						</Menu.Item>
					)}

					<Menu.Item leftSection={<Clock size={16} />} onClick={onOpenHistory}>
						Історія проєктів
					</Menu.Item>

					<Menu.Divider />

					<Menu.Item leftSection={<Download size={16} />} onClick={onSavePng}>
						<Box>
							<Text size="sm">Зберегти як PNG</Text>
							<Text size="xs" c="dimmed">
								Максимальна якість
							</Text>
						</Box>
					</Menu.Item>

					<Menu.Item leftSection={<Download size={16} />} onClick={onSaveJpeg}>
						<Box>
							<Text size="sm">Зберегти як JPEG</Text>
							<Text size="xs" c="dimmed">
								Менший розмір для фото
							</Text>
						</Box>
					</Menu.Item>

					<Menu.Item leftSection={<Printer size={16} />} onClick={onPrint}>
						<Box>
							<Text size="sm">Друк / PDF</Text>
							<Text size="xs" c="dimmed">
								Аркуш для друку або PDF
							</Text>
						</Box>
					</Menu.Item>

					<Menu.Item leftSection={<Share2 size={16} />} onClick={onShare}>
						Поділитися
					</Menu.Item>

					<Menu.Divider />

					<Menu.Item leftSection={<Settings size={16} />} onClick={onOpenSettings}>
						Налаштування
					</Menu.Item>

					<Menu.Item leftSection={<CircleHelp size={16} />} onClick={onOpenHelp}>
						Довідка
					</Menu.Item>

					<Menu.Item leftSection={<RotateCcw size={16} />} color="red" onClick={onClear}>
						Очистити аркуш
					</Menu.Item>
				</ScrollArea.Autosize>
			</Menu.Dropdown>
		</Menu>
	);
}
