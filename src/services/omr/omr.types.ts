import { NoteNamingSystem, RulerItem } from '@/types/editor.types';

export interface StaffSystem {
	/** Y-coordinates of the horizontal staff lines from top to bottom */
	linesY: number[];
	/** Average vertical distance d between adjacent lines (center to center) */
	lineSpacing: number;
	/** Average staff line thickness in pixels */
	lineThickness: number;
	/** Horizontal bounding range of the staff */
	xStart: number;
	xEnd: number;
	/** Topmost line Y coordinate */
	topY: number;
	/** Bottommost line Y coordinate */
	bottomY: number;
}

export type OmrClefType = 'treble' | 'bass';

/** Key signature of a staff: the accidental and how many of them follow the clef */
export interface KeySignature {
	accidental: '♭' | '♯' | null;
	count: number;
}
/** Which staves to annotate: the clef of every staff is detected from the image */
export type OmrClefMode = 'treble' | 'bass' | 'both';

export interface DetectedNotehead {
	/** Center X coordinate on the canvas/image */
	x: number;
	/** Center Y coordinate on the canvas/image */
	y: number;
	/** Bounding dimensions */
	width: number;
	height: number;
	/** Diatonic step relative to the bottom line (0 = line 1, 1 = space 1, etc.) */
	staffStep: number;
	/** Staff system index this notehead belongs to */
	staffIndex: number;
	/** True if filled notehead, false if hollow */
	isFilled: boolean;
}

export interface RecognizedNote {
	id: string;
	x: number;
	y: number;
	stampX: number;
	stampY: number;
	noteName: string;
	staffStep: number;
	clef: OmrClefType;
	staffIndex: number;
	suggestedSize: number;
}

export interface RecognizedSheetResult {
	staves: StaffSystem[];
	notes: RecognizedNote[];
	rulers?: RulerItem[];
	/** Key signature found on each staff, in staff order */
	keySignatures?: KeySignature[];
	/** Clef detected on each staff, in staff order */
	clefs?: OmrClefType[];
	/** Clef changes inside each staff, in staff order */
	clefChanges?: { xStart: number; xEnd: number; clef: OmrClefType }[][];
}

export interface OmrRecognizeOptions {
	clefMode?: OmrClefMode;
	notationSystem?: NoteNamingSystem;
	placement?: 'below-note' | 'below-staff';
	sensitivity?: number; // 0..1 (default 0.5)
}
