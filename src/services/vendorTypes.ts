import type { Answer } from './types';
export interface VendorItem { id: string; module: string; theme: string; text: string }
export interface VendorDept { department: string; items: VendorItem[] }
export type LocalAnswers = Record<string, { answer: Answer | null; comment: string }>;
export interface VendorReceipt { receiptId: string; answered: number; total: number; submittedAt: string }
/** Everything a vendor has on this device for one request. It survives closing the tab and going offline. */
export interface VendorDraft {
  key: string; publicationId: string; departments: VendorDept[]; answers: LocalAnswers;
  status: 'draft' | 'submitted'; receipt: VendorReceipt | null; dirty: boolean; updatedAt: string;
}
