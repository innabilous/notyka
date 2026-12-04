/** The part of a detected head the label layout needs */
export interface LayoutHead {
	x: number;
	y: number;
	staffStep: number;
}

/**
 * Groups heads that stand one above another (a chord) by their x position, left to right. Inside a group
 * the highest note comes first, so its label goes on the first line.
 */
export function groupChords<T extends LayoutHead>(heads: readonly T[], tolerance: number): T[][] {
	const sorted = [...heads].sort((a, b) => a.x - b.x);
	const groups: T[][] = [];
	for (const head of sorted) {
		const group = groups[groups.length - 1];
		const anchor = group?.[0];
		if (group && anchor && Math.abs(head.x - anchor.x) <= tolerance) group.push(head);
		else groups.push([head]);
	}
	return groups.map((group) => group.sort((a, b) => b.staffStep - a.staffStep));
}

export interface LabelPlacement<T> {
	head: T;
	x: number;
	y: number;
	/** 0 for the first label line, 1 for the next one below, … */
	row: number;
}

/**
 * Label positions for chords: the notes of a chord are written in a column, one line below another, the
 * highest note on top. `below-staff` uses shared lines starting at `firstLineY`; `below-note` starts under
 * the lowest head of each chord.
 */
export function layoutChordLabels<T extends LayoutHead>(
	groups: readonly (readonly T[])[],
	options: {
		placement: 'below-staff' | 'below-note';
		firstLineY: number;
		lineGap: number;
		noteGap: number;
	},
): LabelPlacement<T>[] {
	const placements: LabelPlacement<T>[] = [];
	for (const group of groups) {
		const lowest = Math.max(...group.map((head) => head.y));
		const top =
			options.placement === 'below-staff'
				? options.firstLineY
				: Math.round(lowest + options.noteGap);
		const x = Math.round(group.reduce((sum, head) => sum + head.x, 0) / group.length);
		group.forEach((head, row) => {
			placements.push({ head, x, y: top + row * options.lineGap, row });
		});
	}
	return placements;
}

/** How many label lines the staff needs: the size of its biggest chord */
export function labelLineCount(groups: readonly (readonly unknown[])[]): number {
	return groups.reduce((max, group) => Math.max(max, group.length), 0);
}
