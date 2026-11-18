'use client';

import React from 'react';
import { Box, Skeleton } from '@mantine/core';
import classes from './toolbar-skeleton.module.css';

export function ToolbarSkeleton() {
	return (
		<Box component="footer" aria-hidden="true" className={classes.root}>
			{/* Skeleton Brush / Stamp Settings */}
			<Box id="brush-settings" className={classes.brushBar}>
				{/* Size lock button */}
				<Skeleton height="1.85rem" width="1.85rem" radius="sm" />
				{/* Size stepper [- | num | +] */}
				<Box className={classes.stepperSkeleton}>
					<Skeleton height="1.85rem" width="1.85rem" radius="sm" />
					<Skeleton height="1.85rem" width="2.4rem" radius="sm" />
					<Skeleton height="1.85rem" width="1.85rem" radius="sm" />
				</Box>
				{/* Palette color circle */}
				<Skeleton height="1.85rem" width="1.85rem" radius="xl" />
			</Box>

			{/* Skeleton Bottom Toolbar Dock: 5 tools matching BottomToolbar */}
			<Box id="toolbar" className={classes.bottomDock}>
				<Skeleton height="3rem" width="3rem" radius="xl" />
				<Skeleton height="3rem" width="3rem" radius="xl" />
				<Skeleton height="3rem" width="3rem" radius="xl" />
				<Skeleton height="3rem" width="3rem" radius="xl" />
				<Skeleton height="3rem" width="3rem" radius="xl" />
			</Box>
		</Box>
	);
}
