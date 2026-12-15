export interface Field { key: string; label: string; kind: "text" | "number" | "select"; options?: string[] }
export interface ElementType { type: string; label: string; w: number; h: number }
export interface Domain { id: string; label: string; description: string; defaultBoardName: string; elementTypes: ElementType[]; fields: Field[] }
export interface El { id: string; zoneId: string; type: string; label: string; x: number; y: number; w: number; h: number; metadata: Record<string, string | number> }
export interface Zone { id: string; boardId: string; name: string; x: number; y: number; w: number; h: number; elements: El[] }
export interface Project { id: string; name: string; domain: string; boardCount?: number; boards?: Board[] }
export interface Board { id: string; name: string; projectId: string }
export interface Suggestion { zoneName: string; type: string; label: string; metadata: Record<string, string | number> }

const KEY = "planboard.token";
export const session = {
  get: () => localStorage.getItem(KEY),
  set: (t: string) => localStorage.setItem(KEY, t),
  clear: () => localStorage.removeItem(KEY),
};

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = session.get();
  const res = await fetch(`/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { session.clear(); location.reload(); }
  if (!res.ok) throw new Error(data.error ?? "Request failed.");
  return data as T;
}

export const api = {
  login: (email: string, password: string) => call<{ token: string }>("POST", "/auth/login", { email, password }),
  register: (email: string, password: string) => call<{ token: string }>("POST", "/auth/register", { email, password }),
  domains: () => call<Domain[]>("GET", "/domains"),
  projects: () => call<Project[]>("GET", "/projects"),
  createProject: (name: string, domain: string) => call<{ project: Project; board: Board }>("POST", "/projects", { name, domain }),
  project: (id: string) => call<Project>("GET", `/projects/${id}`),
  deleteProject: (id: string) => call<void>("DELETE", `/projects/${id}`),
  createBoard: (projectId: string, name: string) => call<Board>("POST", `/projects/${projectId}/boards`, { name }),
  deleteBoard: (id: string) => call<void>("DELETE", `/boards/${id}`),
  board: (id: string) => call<{ board: Board; zones: Zone[] }>("GET", `/boards/${id}`),
  suggest: (boardId: string, prompt: string) => call<{ suggestions: Suggestion[]; source: string }>("POST", `/boards/${boardId}/suggest`, { prompt }),
  createZone: (boardId: string, z: { name: string; x: number; y: number }) => call<Omit<Zone, "elements">>("POST", `/boards/${boardId}/zones`, z),
  patchZone: (id: string, z: Partial<Pick<Zone, "name" | "x" | "y" | "w" | "h">>) => call<Omit<Zone, "elements">>("PATCH", `/zones/${id}`, z),
  deleteZone: (id: string) => call<void>("DELETE", `/zones/${id}`),
  createElement: (zoneId: string, e: { type: string; label?: string; metadata?: object }) => call<El>("POST", `/zones/${zoneId}/elements`, e),
  patchElement: (id: string, e: Partial<Pick<El, "label" | "x" | "y" | "metadata">>) => call<El>("PATCH", `/elements/${id}`, e),
  deleteElement: (id: string) => call<void>("DELETE", `/elements/${id}`),
};
