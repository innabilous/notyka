'use client';

import React, { useLayoutEffect, useRef, useState } from 'react';
import { Box, UnstyledButton } from '@mantine/core';
import { Minus, Plus } from 'lucide-react';
import classes from './inline-slider.module.css';

interface InlineSliderProps {
	value: number;
	min: number;
	max: number;
	step: number;
	onChange: (value: number) => void;
	label: string;
	/** Text for screen readers, e.g. "50%" */
	valueText?: string;
}

function clampToStep(value: number, min: number, max: number, step: number): number {
	const stepped = Math.round((value - min) / step) * step + min;
	// Rounding keeps 0.30000000000000004 out of the state
	return Math.min(max, Math.max(min, Math.round(stepped * 1000) / 1000));
}

/**
 * Horizontal twin of the side size slider: the same 6 px track, accent fill and 14 px thumb,
 * with -/+ step buttons. Works with pointer and keyboard (arrows, Home, End).
 */
export function InlineSlider({
	value,
	min,
	max,
	step,
	onChange,
	label,
	valueText,
}: InlineSliderProps) {
	const rootRef = useRef<HTMLDivElement>(null);
	const trackRef = useRef<HTMLDivElement>(null);
	const [isDragging, setIsDragging] = useState<boolean>(false);
	const fillPercent = max > min ? ((value - min) / (max - min)) * 100 : 0;

	useLayoutEffect(() => {
		rootRef.current?.style.setProperty('--slider-fill', `${fillPercent}%`);
	}, [fillPercent]);

	const setFromX = (clientX: number) => {
		const track = trackRef.current;
		if (!track) return;
		const rect = track.getBoundingClientRect();
		if (rect.width <= 0) return;
		const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
		onChange(clampToStep(min + ratio * (max - min), min, max, step));
	};

	const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		event.currentTarget.focus();
		setIsDragging(true);
		setFromX(event.clientX);
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
		if (isDragging) setFromX(event.clientX);
	};

	const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
		if (!isDragging) return;
		try {
			event.currentTarget.releasePointerCapture(event.pointerId);
		} catch {
			// The capture may already be gone
		}
		setIsDragging(false);
	};

	const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		const deltas: Record<string, number> = {
			ArrowLeft: -step,
			ArrowDown: -step,
			ArrowRight: step,
			ArrowUp: step,
		};
		let next: number | null = null;
		if (event.key in deltas) next = value + (deltas[event.key] ?? 0);
		else if (event.key === 'Home') next = min;
		else if (event.key === 'End') next = max;
		if (next === null) return;
		event.preventDefault();
		onChange(clampToStep(next, min, max, step));
	};

	return (
		<Box ref={rootRef} className={classes.root}>
			<UnstyledButton
				className={classes.stepBtn}
				onClick={() => onChange(clampToStep(value - step, min, max, step))}
				aria-label={`${label}: менше`}
				disabled={value <= min}
			>
				<Minus className={classes.icon} />
			</UnstyledButton>

			<Box
				ref={trackRef}
				className={classes.track}
				role="slider"
				tabIndex={0}
				aria-label={label}
				aria-valuemin={min}
				aria-valuemax={max}
				aria-valuenow={value}
				aria-valuetext={valueText}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerUp}
				onPointerCancel={handlePointerUp}
				onKeyDown={handleKeyDown}
			>
				<Box className={classes.bar} />
				<Box className={classes.thumb} />
			</Box>

			<UnstyledButton
				className={classes.stepBtn}
				onClick={() => onChange(clampToStep(value + step, min, max, step))}
				aria-label={`${label}: більше`}
				disabled={value >= max}
			>
				<Plus className={classes.icon} />
			</UnstyledButton>
		</Box>
	);
}
