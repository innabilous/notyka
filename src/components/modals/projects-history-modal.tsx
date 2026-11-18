'use client';

import React, { useMemo, useState } from 'react';
import {
	ActionIcon,
	Badge,
	Box,
	Group,
	Image,
	Modal,
	Paper,
	ScrollArea,
	Select,
	Stack,
	Text,
	TextInput,
	UnstyledButton,
} from '@mantine/core';
import { Check, Clock, Pencil, Search, Trash2, X } from 'lucide-react';
import { ProjectMeta } from '@/types/storage.types';
import { formatDate, formatElementsCount } from '@/helpers/format.helpers';
import { MAX_PROJECTS } from '@/helpers/project-limit.helpers';
import { ProjectSortOption, filterAndSortProjects } from '@/helpers/project-filter.helpers';
import classes from './projects-history-modal.module.css';

interface ProjectsHistoryModalProps {
	opened: boolean;
	projects: ProjectMeta[];
	onSelectProject: (project: ProjectMeta) => void;
	onDeleteProject: (id: string) => void;
	onRenameProject?: (id: string, newTitle: string) => void;
	onClose: () => void;
}

export { formatDate, formatElementsCount };

function isProjectSortOption(val: string | null): val is ProjectSortOption {
	return val === 'date-desc' || val === 'date-asc' || val === 'title-asc' || val === 'title-desc';
}

export function ProjectsHistoryModal({
	opened,
	projects,
	onSelectProject,
	onDeleteProject,
	onRenameProject,
	onClose,
}: ProjectsHistoryModalProps) {
	const [searchQuery, setSearchQuery] = useState('');
	const [sortOption, setSortOption] = useState<ProjectSortOption>('date-desc');
	const [editingId, setEditingId] = useState<string | null>(null);
	const [editingTitle, setEditingTitle] = useState('');

	const displayedProjects = useMemo(
		() => filterAndSortProjects(projects, searchQuery, sortOption),
		[projects, searchQuery, sortOption],
	);

	const handleStartRename = (e: React.MouseEvent, item: ProjectMeta) => {
		e.stopPropagation();
		setEditingId(item.id);
		setEditingTitle(item.title);
	};

	const handleCommitRename = (e: React.MouseEvent | React.KeyboardEvent, id: string) => {
		e.stopPropagation();
		const trimmed = editingTitle.trim();
		if (trimmed) {
			onRenameProject?.(id, trimmed);
		}
		setEditingId(null);
	};

	const handleCancelRename = (e: React.MouseEvent | React.KeyboardEvent) => {
		e.stopPropagation();
		setEditingId(null);
	};

	return (
		<Modal
			opened={opened}
			onClose={onClose}
			title={
				<Group gap="xs">
					<Clock size={18} />
					<Text fw={600} size="sm">
						Історія проєктів
					</Text>
					<Badge size="xs" className={classes.countBadge}>
						{projects.length}/{MAX_PROJECTS}
					</Badge>
				</Group>
			}
			size="sm"
			centered
		>
			<Stack gap="xs" mb="xs">
				<Group gap="xs" grow>
					<TextInput
						placeholder="Пошук проєкту..."
						size="xs"
						leftSection={<Search size={14} />}
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.currentTarget.value)}
						aria-label="Пошук проєкту за назвою"
					/>
					<Select
						size="xs"
						value={sortOption}
						onChange={(val) => setSortOption(isProjectSortOption(val) ? val : 'date-desc')}
						data={[
							{ value: 'date-desc', label: 'Спочатку нові' },
							{ value: 'date-asc', label: 'Спочатку старі' },
							{ value: 'title-asc', label: 'За назвою (А–Я)' },
							{ value: 'title-desc', label: 'За назвою (Я–А)' },
						]}
						allowDeselect={false}
						aria-label="Сортування проєктів"
					/>
				</Group>
			</Stack>

			<ScrollArea.Autosize
				className={classes.scrollList}
				type="hover"
				scrollbarSize={5}
				offsetScrollbars
			>
				{projects.length === 0 ? (
					<Text c="dimmed" size="sm" ta="center" py="xl">
						Немає збережених проєктів
					</Text>
				) : displayedProjects.length === 0 ? (
					<Text c="dimmed" size="sm" ta="center" py="xl">
						Нічого не знайдено за запитом «{searchQuery}»
					</Text>
				) : (
					<Stack gap="xs">
						{displayedProjects.map((item) => {
							const isEditing = editingId === item.id;
							return (
								<Paper key={item.id} p="xs" radius="lg" className={classes.projectCard}>
									<Group justify="space-between" wrap="nowrap">
										<UnstyledButton
											onClick={() => !isEditing && onSelectProject(item)}
											className={classes.cardButton}
											aria-label={`Відкрити проєкт ${item.title}`}
											disabled={isEditing}
										>
											<Group gap="sm" wrap="nowrap">
												<Box w={46} h={46} className={classes.thumbnailBox}>
													{item.thumbnail ? (
														<Image
															src={item.thumbnail}
															alt={item.title}
															fit="contain"
															w="100%"
															h="100%"
														/>
													) : (
														<Box
															w="100%"
															h="100%"
															className={classes.thumbnailFallback}
														/>
													)}
												</Box>

												<Stack
													gap={2}
													className={classes.cardContent}
													style={{ flex: 1 }}
												>
													{isEditing ? (
														<Group
															gap="xs"
															wrap="nowrap"
															onClick={(e) => e.stopPropagation()}
														>
															<TextInput
																size="xs"
																value={editingTitle}
																onChange={(e) =>
																	setEditingTitle(e.currentTarget.value)
																}
																onKeyDown={(e) => {
																	if (e.key === 'Enter')
																		handleCommitRename(e, item.id);
																	if (e.key === 'Escape') handleCancelRename(e);
																}}
																autoFocus
																aria-label="Нова назва проєкту"
															/>
															<ActionIcon
																size="sm"
																color="green"
																variant="subtle"
																onClick={(e) => handleCommitRename(e, item.id)}
																aria-label="Зберегти назву"
																title="Зберегти"
															>
																<Check size={14} />
															</ActionIcon>
															<ActionIcon
																size="sm"
																color="gray"
																variant="subtle"
																onClick={handleCancelRename}
																aria-label="Скасувати редагування"
																title="Скасувати"
															>
																<X size={14} />
															</ActionIcon>
														</Group>
													) : (
														<>
															<Text size="sm" fw={600} truncate>
																{item.title}
															</Text>
															<Text size="xs" c="dimmed">
																{formatDate(item.updatedAt)} •{' '}
																{formatElementsCount(item.stampCount)}
															</Text>
														</>
													)}
												</Stack>
											</Group>
										</UnstyledButton>

										{!isEditing && (
											<Group gap={4} wrap="nowrap">
												<ActionIcon
													variant="subtle"
													size="md"
													onClick={(e) => handleStartRename(e, item)}
													aria-label="Перейменувати проєкт"
													title="Перейменувати"
													className={classes.actionBtn}
												>
													<Pencil size={15} />
												</ActionIcon>
												<ActionIcon
													variant="subtle"
													size="md"
													onClick={(e) => {
														e.stopPropagation();
														onDeleteProject(item.id);
													}}
													aria-label="Видалити проєкт"
													title="Видалити проєкт"
													className={classes.deleteBtn}
												>
													<Trash2 size={16} />
												</ActionIcon>
											</Group>
										)}
									</Group>
								</Paper>
							);
						})}
					</Stack>
				)}
			</ScrollArea.Autosize>
		</Modal>
	);
}
