'use client';

import { Accordion, Button, Group, List, Modal, ScrollArea, Text } from '@mantine/core';
import { CircleHelp, Route } from 'lucide-react';
import { HELP_SECTIONS } from '@/constants/help.constants';
import classes from './settings-modal.module.css';

interface HelpModalProps {
	opened: boolean;
	onClose: () => void;
	/** Runs the first-run tour again */
	onShowTour: () => void;
}

/** Short help on every tool and gesture; the texts live in `help.constants.ts` */
export function HelpModal({ opened, onClose, onShowTour }: HelpModalProps) {
	return (
		<Modal
			opened={opened}
			onClose={onClose}
			title={
				<Group gap="xs">
					<CircleHelp size={20} />
					<Text fw={600} size="md">
						Довідка
					</Text>
				</Group>
			}
			size="sm"
			centered={false}
			yOffset="6dvh"
		>
			<ScrollArea.Autosize className={classes.scrollArea} type="hover" scrollbarSize={4}>
				<Accordion variant="separated" radius="lg" defaultValue="start">
					{HELP_SECTIONS.map((section) => (
						<Accordion.Item key={section.id} value={section.id}>
							<Accordion.Control>
								<Text size="sm" fw={600}>
									{section.title}
								</Text>
							</Accordion.Control>
							<Accordion.Panel>
								<List size="sm" spacing={6}>
									{section.lines.map((line) => (
										<List.Item key={line}>{line}</List.Item>
									))}
								</List>
							</Accordion.Panel>
						</Accordion.Item>
					))}
				</Accordion>
			</ScrollArea.Autosize>
			<Button
				mt="sm"
				fullWidth
				variant="light"
				leftSection={<Route size={16} />}
				onClick={onShowTour}
			>
				Показати тур
			</Button>
		</Modal>
	);
}
