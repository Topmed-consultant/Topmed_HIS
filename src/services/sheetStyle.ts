/**
 * One calm palette for every sheet (Google Sheets, Excel): soft fills with a darker text of the same hue, easy on the eyes.
 * The same values are in apps-script/Logic.gs (STYLE) and tests/sheetStyle.test.ts checks that the two stay identical.
 */
export type ColumnKind = 'priority' | 'answer' | 'tag' | 'score100' | 'ratio';
export interface SheetStyle { bands?: boolean; groupRows?: boolean }
export type Tone = readonly [bg: string, text: string];

export const HEADER: Tone = ['#3B4F63', '#FFFFFF'];
export const BAND = '#F5F7F9';
export const GROUP = '#E9EEF3';
export const LINE = '#DDE2E7';

const GREEN: Tone = ['#DCEBDD', '#255B38'], LIME: Tone = ['#E8F0D5', '#4D6120'], AMBER: Tone = ['#F8EBC9', '#7A5C12'], RED: Tone = ['#F3D9D6', '#8A2F2A'];
const ROSE: Tone = ['#F2D9D7', '#7A2F2B'], PEACH: Tone = ['#F7E6CF', '#7A4E17'], BLUE: Tone = ['#DFE9F4', '#2F4D72'], GREY: Tone = ['#E9ECEF', '#4B535C'], FAINT: Tone = ['#F3F4F5', '#6B727B'];

/** Words that get a colour. Priorities warm to cool (most to least important), answers green to red. */
export const TAGS: Record<string, Tone> = {
  'Must-have': ROSE, 'Should-have': PEACH, 'Could-have': BLUE, 'Nice-to-have': GREY, 'Not required': FAINT,
  'Available': GREEN, 'Almost': LIME, 'Partial': AMBER, 'Not available': RED, '(no answer)': FAINT,
  'Strong (75 to 100)': GREEN, 'Fair (50 to 75)': AMBER, 'Weak (below 50)': RED,
  'Full (1)': GREEN, 'Almost (0.8)': LIME, 'Half (0.5)': AMBER, 'None (0)': RED,
};
export const tagTone = (value: unknown): Tone | undefined => (typeof value === 'string' ? TAGS[value] : undefined);

/** Colours for numbers (formula results), applied as rules so they follow the numbers when they change. */
export interface ScoreRule { from: number | null; to: number | null; tone: Tone }   // from inclusive, to exclusive; null = open
export const SCORE_RULES: Record<'score100' | 'ratio', ScoreRule[]> = {
  score100: [{ from: 75, to: null, tone: GREEN }, { from: 50, to: 75, tone: AMBER }, { from: null, to: 50, tone: RED }],
  ratio: [{ from: 0.95, to: null, tone: GREEN }, { from: 0.65, to: 0.95, tone: LIME }, { from: 0.3, to: 0.65, tone: AMBER }, { from: null, to: 0.3, tone: RED }],
};

/** The legend tab: what each colour means. Words in the first column take their own colour. */
export const GUIDE_ROWS: [string, string][] = [
  ['Must-have', 'Priority: essential. The hospital cannot go live without it.'], ['Should-have', 'Priority: important. Expected to be there.'],
  ['Could-have', 'Priority: useful if available.'], ['Nice-to-have', 'Priority: a bonus.'],
  ['Available', 'Vendor answer: the product does this today (score 1).'], ['Almost', 'Vendor answer: a small change remains (score 0.8).'],
  ['Partial', 'Vendor answer: covers only part of it (score 0.5).'], ['Not available', 'Vendor answer: does not do this (score 0).'],
  ['Strong (75 to 100)', 'Vendor total out of 100 is 75 or more.'], ['Fair (50 to 75)', 'Vendor total is from 50 up to 75.'], ['Weak (below 50)', 'Vendor total is below 50.'],
  ['Full (1)', 'Score of one answer, from 0.95 up.'], ['Almost (0.8)', 'Score of one answer, from 0.65 up to 0.95.'], ['Half (0.5)', 'Score of one answer, from 0.3 up to 0.65.'], ['None (0)', 'Score of one answer, below 0.3.'],
];
