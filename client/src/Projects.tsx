import { FormEvent, useEffect, useState } from "react";
import { api, Domain, Project } from "./api";

export default function Projects({ domains, onOpen }: { domains: Domain[]; onOpen: (id: string) => void }) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { api.projects().then(setProjects).catch((e) => setError(e.message)); }, []);
  useEffect(() => { if (!domain && domains.length) setDomain(domains[0].id); }, [domains, domain]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError("");
    try { onOpen((await api.createProject(name, domain)).project.id); }
    catch (err) { setError((err as Error).message); }
  }
  async function remove(p: Project) {
    if (!confirm(`Delete "${p.name}" and everything in it?`)) return;
    await api.deleteProject(p.id);
    setProjects((ps) => ps?.filter((x) => x.id !== p.id) ?? null);
  }
  const label = (id: string) => domains.find((d) => d.id === id)?.label ?? id;

  return (
    <main className="page">
      <h2>Your projects</h2>
      <form className="row" onSubmit={create}>
        <input placeholder="Name your project" value={name} onChange={(e) => setName(e.target.value)} required />
        <select value={domain} onChange={(e) => setDomain(e.target.value)} aria-label="Project type">
          {domains.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
        <button className="primary" type="submit">Create project</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {projects?.length === 0 && <p className="muted">No projects yet. Name one above to start with a ready-made board.</p>}
      <ul className="projects">
        {projects?.map((p) => (
          <li key={p.id}>
            <button className="project" onClick={() => onOpen(p.id)}>
              <strong>{p.name}</strong>
              <span className="muted">{label(p.domain)} · {p.boardCount} {p.boardCount === 1 ? "board" : "boards"}</span>
            </button>
            <button className="link danger" onClick={() => remove(p)}>Delete</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
