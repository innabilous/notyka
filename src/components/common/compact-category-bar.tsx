'use client';

import React, { useCallback, useState } from 'react';
import { Box, Popover, Text, UnstyledButton } from '@mantine/core';
import clsx from 'clsx';
import {
	Clock,
	Filter,
	Gauge,
	Layers,
	LayoutGrid,
	ListOrdered,
	Music,
	Music2,
	PenTool,
	Plus,
	Shapes,
	Sliders,
	Type,
	X,
} from 'lucide-react';
import { getCategoryAriaLabel } from '@/helpers/compact-category-bar.helpers';
import classes from './compact-category-bar.module.css';

export interface CompactCategoryItem<T extends string = string> {
	id: T;
	label: string;
	disabled?: boolean;
}

export interface CompactCategoryBarProps<T extends string = string> {
	value: T;
	items: readonly CompactCategoryItem<T>[];
	onChange: (value: T) => void;
	ariaLabel?: string;
	className?: string;
}

function renderCategoryIcon(id: string, size = 15): React.ReactElement {
	switch (id) {
		case 'all':
			return <Filter size={size} />;
		case 'notes':
			return <Music size={size} />;
		case 'chords':
			return <Layers size={size} />;
		case 'count':
			return <ListOrdered size={size} />;
		case 'custom':
			return <Plus size={size} />;
		case 'text':
			return <Type size={size} />;
		case 'draw':
			return <PenTool size={size} />;
		case 'shapes':
			return <Shapes size={size} />;
		case 'clefs':
			return <Music2 size={size} />;
		case 'rests':
			return <Clock size={size} />;
		case 'meter':
			return <Gauge size={size} />;
		case 'barmarks':
			return <Sliders size={size} />;
		default:
			return <Music size={size} />;
	}
}

export function CompactCategoryBar<T extends string = string>({
	value,
	items,
	onChange,
	ariaLabel = 'Категорії',
	className,
}: CompactCategoryBarProps<T>) {
	const [popoverOpened, setPopoverOpened] = useState<boolean>(false);

	const handleSelect = useCallback(
		(id: T, disabled?: boolean) => {
			if (disabled) return;
			onChange(id);
			setPopoverOpened(false);
		},
		[onChange],
	);

	return (
		<Box className={clsx(classes.root, className)} role="toolbar" aria-label={ariaLabel}>
			<Box className={classes.track} role="tablist">
				{items.map((item) => {
					const isActive = item.id === value;
					return (
						<UnstyledButton
							key={item.id}
							role="tab"
							aria-selected={isActive}
							aria-label={getCategoryAriaLabel(item.label, isActive, item.disabled)}
							title={item.label}
							disabled={item.disabled}
							className={clsx(
								classes.item,
								isActive && classes.itemActive,
								item.disabled && classes.itemDisabled,
							)}
							onClick={() => handleSelect(item.id, item.disabled)}
						>
							{renderCategoryIcon(item.id, isActive ? 14 : 15)}
							{isActive && (
								<Text component="span" className={classes.itemLabel}>
									{item.label}
								</Text>
							)}
						</UnstyledButton>
					);
				})}
			</Box>

			<Popover
				opened={popoverOpened}
				onChange={setPopoverOpened}
				position="top-end"
				shadow="md"
				withArrow
				trapFocus={false}
			>
				<Popover.Target>
					<UnstyledButton
						className={classes.gridToggleBtn}
						aria-label="Всі розділи (сітка)"
						title="Всі розділи"
						aria-expanded={popoverOpened}
						onClick={() => setPopoverOpened((o) => !o)}
					>
						<LayoutGrid size={16} />
					</UnstyledButton>
				</Popover.Target>

				<Popover.Dropdown className={classes.popoverDropdown}>
					<Box className={classes.popoverHeader}>
						<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.04em">
							Всі розділи
						</Text>
						<UnstyledButton
							onClick={() => setPopoverOpened(false)}
							aria-label="Закрити меню"
							style={{ display: 'inline-flex', opacity: 0.7 }}
						>
							<X size={14} />
						</UnstyledButton>
					</Box>

					<Box className={classes.grid}>
						{items.map((item) => {
							const isActive = item.id === value;
							return (
								<UnstyledButton
									key={item.id}
									disabled={item.disabled}
									className={clsx(
										classes.gridItem,
										isActive && classes.gridItemActive,
										item.disabled && classes.gridItemDisabled,
									)}
									onClick={() => handleSelect(item.id, item.disabled)}
								>
									{renderCategoryIcon(item.id, 16)}
									<Text size="xs" truncate>
										{item.label}
									</Text>
								</UnstyledButton>
							);
						})}
					</Box>
				</Popover.Dropdown>
			</Popover>
		</Box>
	);
}
