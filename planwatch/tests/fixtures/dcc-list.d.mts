type Fields = [label: string, value: string | string[]][];
type Sections = Partial<Record<'commercial' | 'domestic' | 'decisions' | 'appealsNotified' | 'appealsDecided', Fields[]>>;
type ListOptions = { weekStart?: string; weekEnd?: string; area?: number; areaName?: string; sections?: Sections; headingStyle?: 'joined' | 'split' | 'bare' };
export function dccDocumentXml(o?: ListOptions): string;
export function zip(files: Record<string, string | Buffer>, o?: { deflate?: boolean }): Buffer;
export function dccDocx(o?: ListOptions): Buffer;
export function dccPage(paths: string[]): string;
