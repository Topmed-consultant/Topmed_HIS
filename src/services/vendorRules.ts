import type { LocalAnswers } from './vendorTypes';
/** Partial and Almost need a short explanation (what is missing). Only checked when the vendor SUBMITS: drafts may stay without it. */
export const needsComment = (answer: string | null | undefined): boolean => answer === 'Partial' || answer === 'Almost';
/** Ids that block a submission because the comment is empty (spaces only count as empty). */
export function missingComments(answers: LocalAnswers): string[] {
  return Object.keys(answers).filter(id => needsComment(answers[id]?.answer) && !(answers[id]?.comment ?? '').trim());
}
