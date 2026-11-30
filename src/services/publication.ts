import type { CatalogFunction } from './catalog';
import type { Project } from './projectModel';
import { reviewState } from './review.ts';
import type { Priority } from './types';

/**
 * What is published. Vendors are only ever sent id, module, theme and text. `desire` (the priority) and `weights` stay with TopMed:
 * the server keeps them for scoring and never includes them in what it returns to a vendor.
 */
export interface PublicationItem { id: string; module: string; theme: string; text: string; desire: Priority; kind: 'catalog' | 'custom' }
export interface PublicationDepartment { department: string; items: PublicationItem[] }
export interface Publication { departments: PublicationDepartment[]; weights: Record<string, number> }

/** Built from the WORKING copy (the client's answers with the review applied). */
export function buildPublication(p: Project, functionsOf: (department: string) => CatalogFunction[], tfat: Record<string, number>): Publication {
  const st = reviewState(p, functionsOf, tfat);
  const departments = st.departments.map(department => ({
    department,
    items: st.items.filter(i => i.department === department).map(i => ({ id: i.id, module: i.module, theme: i.theme ?? '', text: i.text, desire: i.desire, kind: i.kind })),
  }));
  return { departments, weights: st.weights.weights };
}

/** Reasons the interview cannot be published yet (empty list = ready). */
export function publishBlockers(p: Project, functionsOf: (department: string) => CatalogFunction[], tfat: Record<string, number>): string[] {
  const st = reviewState(p, functionsOf, tfat), out = [...st.blockers];
  if (!out.length && !st.approved) out.push(st.stale ? 'The review changed after you approved it. Approve it again.' : 'Review the working copy and press “Approve and lock” first.');
  return out;
}
