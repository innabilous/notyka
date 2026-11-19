'use client';

import { useMemo } from 'react';
import { Box } from '@mantine/core';
import { SelectFilterCategory, StampCategory } from '@/types/editor.types';
import { getSelectCategoryOptions } from '@/helpers/select-category-bar.helpers';
import { CompactCategoryBar } from '@/components/common/compact-category-bar';
import classes from './select-category-bar.module.css';

interface SelectCategoryBarProps {
	category: SelectFilterCategory;
	availableCategories?: StampCategory[];
	onChangeCategory: (cat: SelectFilterCategory) => void;
}

export function SelectCategoryBar({
	category,
	availableCategories = [],
	onChangeCategory,
}: SelectCategoryBarProps) {
	const items = useMemo(() => {
		const options = getSelectCategoryOptions(availableCategories);
		return options.map((opt) => ({
			id: opt.value,
			label: opt.label,
			disabled: opt.disabled,
		}));
	}, [availableCategories]);

	return (
		<Box
			id="select-category-settings"
			className={classes.root}
			aria-label="Фільтр категорій для виділення"
		>
			<CompactCategoryBar
				value={category}
				items={items}
				onChange={onChangeCategory}
				ariaLabel="Фільтр категорій для виділення"
			/>
		</Box>
	);
}
