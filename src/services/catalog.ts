/** The function list and weights. They are NOT bundled with the website: they are loaded from the server after sign-in
 *  (see store/useCatalog.ts) and kept in memory here. */
export interface CatalogFunction {
  id: number; department: string; subModule: string; theme: string;
  grouping: string; text: string; defaultPriority: string | null;
}
export interface DepartmentInfo { name: string; weight: number; functionCount: number; subModules: string[] }
export interface ScoringData {
  priorityWeights: Record<string, number>; answerScores: Record<string, number>; departmentWeights: Record<string, number>;
}
export interface CatalogData { version: string; functions: CatalogFunction[]; scoring: ScoringData }

let byDept = new Map<string, CatalogFunction[]>();
let byId = new Map<string, CatalogFunction>();
let deptList: DepartmentInfo[] = [];
let scoring: ScoringData = { priorityWeights: {}, answerScores: {}, departmentWeights: {} };

export function setCatalog(d: CatalogData): void {
  byDept = new Map(); byId = new Map();
  for (const f of d.functions) {
    byDept.set(f.department, [...(byDept.get(f.department) ?? []), f]);
    byId.set(String(f.id), f);
  }
  scoring = d.scoring;
  deptList = Object.entries(d.scoring.departmentWeights).map(([name, weight]) => ({
    name, weight, functionCount: byDept.get(name)?.length ?? 0, subModules: [...new Set((byDept.get(name) ?? []).map(f => f.subModule))].sort(),
  })).sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
}
export const functionsOf = (department: string): CatalogFunction[] => byDept.get(department) ?? [];
export const lookupFunction = (id: string): CatalogFunction | undefined => byId.get(id);
export const getDepartments = (): DepartmentInfo[] => deptList;
export const getScoring = (): ScoringData => scoring;
