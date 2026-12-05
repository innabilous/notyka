import { ReactNode } from 'react';
import { Text } from '@mantine/core';

/** Section title inside a popover: the same small caps in every dropdown (196) */
export function PopoverTitle({ children }: { children: ReactNode }) {
	return (
		<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.04em">
			{children}
		</Text>
	);
}
