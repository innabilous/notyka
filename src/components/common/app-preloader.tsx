'use client';

import React, { useEffect, useState } from 'react';
import { Box, Stack } from '@mantine/core';
import clsx from 'clsx';
import { BrandLogo } from './brand-logo';
import classes from './app-preloader.module.css';

interface AppPreloaderProps {
	isLoading: boolean;
}

export function AppPreloader({ isLoading }: AppPreloaderProps) {
	const [shouldRender, setShouldRender] = useState(isLoading);

	useEffect(() => {
		if (!isLoading) {
			const timer = setTimeout(() => {
				setShouldRender(false);
			}, 150);
			return () => clearTimeout(timer);
		}
		return undefined;
	}, [isLoading]);

	if (!shouldRender && !isLoading) return null;

	return (
		<Box className={clsx('notyka-app-preloader', classes.root, !isLoading && classes.hidden)}>
			<Stack align="center" gap="md">
				<BrandLogo size="lg" animated={true} showText={true} />
			</Stack>
		</Box>
	);
}
