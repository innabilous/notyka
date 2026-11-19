'use client';

import { useMemo } from 'react';
import { Box, SegmentedControl } from '@mantine/core';
import { SelectFilterCategory, StampCategory, isSelectFilterCategory } from '@/types/editor.types';
import { getSelectCategoryOptions } from '@/helpers/select-category-bar.helpers';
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
	const data = useMemo(() => getSelectCategoryOptions(availableCategories), [availableCategories]);

	return (
		<Box
			id="select-category-settings"
			className={classes.root}
			aria-label="Фільтр категорій для виділення"
		>
			<Box className="stamp-category-tabs">
				<SegmentedControl
					fullWidth
					size="xs"
					withItemsBorders={false}
					value={category}
					onChange={(val) => {
						if (isSelectFilterCategory(val)) onChangeCategory(val);
					}}
					data={data}
					classNames={{
						root: 'stamp-segmented-root',
						indicator: 'stamp-segmented-indicator',
						label: 'stamp-segmented-label',
					}}
				/>
			</Box>
		</Box>
	);
}
