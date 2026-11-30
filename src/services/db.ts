import Dexie, { type Table } from 'dexie';
import type { Project } from './projectModel';
import type { VendorDraft } from './vendorTypes';

/** One pending entry per project: always "send the latest state", so repeated edits never pile up. */
export interface OutboxItem { projectId: string; createdAt: string; attempts: number; lastError?: string }

class AppDb extends Dexie {
  projects!: Table<Project, string>;
  outbox!: Table<OutboxItem, string>;
  vendorDrafts!: Table<VendorDraft, string>;
  meta!: Table<{ key: string; value: unknown }, string>;
  constructor() {
    super('topmed-his');
    this.version(1).stores({ projects: 'id, updatedAt', outbox: 'projectId, createdAt' });
    this.version(2).stores({ projects: 'id, updatedAt', outbox: 'projectId, createdAt', vendorDrafts: 'key' });
    this.version(3).stores({ projects: 'id, updatedAt', outbox: 'projectId, createdAt', vendorDrafts: 'key', meta: 'key' });
  }
}
export const db = new AppDb();

/** Writes the project and queues it for server sync in one transaction (both or neither). */
export async function saveProject(p: Project): Promise<void> {
  await db.transaction('rw', db.projects, db.outbox, async () => {
    await db.projects.put(p);
    await db.outbox.put({ projectId: p.id, createdAt: new Date().toISOString(), attempts: 0 });
  });
}
