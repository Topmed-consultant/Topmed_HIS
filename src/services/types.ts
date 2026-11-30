export type Priority = 'Must-have' | 'Should-have' | 'Could-have' | 'Nice-to-have';
/** What the client wants for one function. "Not required" removes it from scoring and from what vendors see. */
export type Desire = Priority | 'Not required';
export type Answer = 'Not Available' | 'Partial' | 'Almost' | 'Available';

export interface Requirement { id: string; department: string; theme: string; desire: Desire }
export type VendorAnswers = Record<string, Answer | undefined>;

export interface ScoringConfig {
  priorityWeights: Record<Priority, number>;
  answerScores: Record<Answer, number>;
  departmentWeights: Record<string, number>;     // TFAT reference weights. Only used to propose the weights of a hospital.
}
/** One module (department) for one vendor: the same columns as the TFAT "Evaluation Score" sheet. */
export interface DepartmentScore {
  department: string;
  weight: number;                      // N: this module's weight in this hospital. All weights add up to 100.
  total: number;                       // L: sum of (answer score x priority weight)
  max: number;                         // M: sum of the priority weights of the requested functions
  percent: number;                     // L / M
  score: number;                       // O: weight x (L / M), out of `weight`
  unanswered: number;
  themes: Record<string, number>;      // D to K: points earned per theme
  themeMax: Record<string, number>;    // points available per theme
}
export interface VendorResult { vendor: string; departments: DepartmentScore[]; total: number; unanswered: number; rank?: number }  // total: out of 100
