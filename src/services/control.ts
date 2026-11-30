/** What the server says about publishing: which hospitals are open to vendors (each with a code) and which vendor may answer which hospital. */
export type Access = 'open' | 'closed';
export interface HospitalPub { projectId: string; hospital: string; code: string; live: boolean; publicationId: string; publishedAt: string; publishedBy: string; items: number; url: string }
export interface VendorProgress { access: Access; status: 'not-started' | 'draft' | 'submitted'; respondent: string; answered: number; total: number; updatedAt: string; submittedAt: string; receiptId: string }
export interface ControlVendor { id: string; name: string; code: string; active: boolean; hospitals: Record<string, VendorProgress> }
export interface Backup { at: string; info: { files?: number; removed?: number; failed?: number; skipped?: number; error?: string } }
export interface Control { hospitals: HospitalPub[]; vendors: ControlVendor[]; backup?: Backup }

export const hospitalOf = (c: Control | null | undefined, projectId: string): HospitalPub | null => c?.hospitals.find(h => h.projectId === projectId) ?? null;

/** For one hospital: is it open to vendors, its code, how many vendors were given it, and how many of those submitted. */
export function hospitalLive(c: Control | null | undefined, projectId: string): { published: boolean; code: string; submitted: number; vendors: number } {
  const h = hospitalOf(c, projectId);
  const given = (c?.vendors ?? []).filter(v => v.active && v.hospitals[projectId]);
  return { published: !!h?.live, code: h?.code ?? '', vendors: given.length, submitted: given.filter(v => v.hospitals[projectId].status === 'submitted').length };
}
