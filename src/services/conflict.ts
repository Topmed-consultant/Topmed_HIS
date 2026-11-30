import { api } from './api';
import { db } from './db';
import { copyForConflict, type Project } from './projectModel';
import { runSync, useSync } from './syncEngine';
import { useAuth } from '../store/useAuth';
import { useProjects } from '../store/useProjects';

export interface ServerCopy { project: Project; url: string; syncedBy: string; syncedAt: string }
export const fetchServerCopy = (id: string) => api<ServerCopy>('getProject', { projectId: id }, useAuth.getState().token ?? undefined);

const clear = (id: string) => useSync.setState(s => ({ conflicts: s.conflicts.filter(x => x !== id) }));
const queue = (id: string) => db.outbox.put({ projectId: id, createdAt: new Date().toISOString(), attempts: 0 });
const settle = async (id: string) => { clear(id); await useProjects.getState().load(); void runSync(true); };

/** Throw away what this device changed; take what is on the server. */
export async function takeServerVersion(id: string, server: Project): Promise<void> {
  await useProjects.getState().flush();
  await db.transaction('rw', db.projects, db.outbox, async () => { await db.projects.put(server); await db.outbox.delete(id); });
  await settle(id);
}
/** Replace the server's version with this device's. The edit time is moved just past the server's, which is what makes the server accept it. */
export async function keepMyVersion(id: string, serverUpdatedAt: string): Promise<void> {
  await useProjects.getState().flush();
  const mine = await db.projects.get(id);
  if (!mine) return;
  const at = new Date(Math.max(Date.now(), Date.parse(serverUpdatedAt) + 1000)).toISOString();
  await db.transaction('rw', db.projects, db.outbox, async () => { await db.projects.put({ ...mine, updatedAt: at }); await queue(id); });
  await settle(id);
}
/** This device's version is kept as a separate interview; the original takes the server's version. Nothing is lost. Returns the copy's id. */
export async function keepBoth(id: string, server: Project): Promise<string> {
  await useProjects.getState().flush();
  const mine = await db.projects.get(id);
  if (!mine) return id;
  const copy = copyForConflict(mine, crypto.randomUUID());
  await db.transaction('rw', db.projects, db.outbox, async () => { await db.projects.put(copy); await queue(copy.id); await db.projects.put(server); await db.outbox.delete(id); });
  await settle(id);
  return copy.id;
}
