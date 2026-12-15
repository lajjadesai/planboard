import { useEffect, useState } from "react";
import { api, Domain, Project } from "./api";
import BoardView from "./BoardView";

export default function ProjectPage({ id, domains, onBack }: { id: string; domains: Domain[]; onBack: () => void }) {
  const [project, setProject] = useState<Project | null>(null);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = (select?: string) =>
    api.project(id).then((p) => { setProject(p); setBoardId(select ?? p.boards?.[0]?.id ?? null); }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const domain = domains.find((d) => d.id === project?.domain);
  if (error) return <main className="page"><p className="error">{error}</p></main>;
  if (!project || !domain) return <main className="page"><p className="muted">Loading…</p></main>;

  async function addBoard() {
    const name = prompt("Name the new board");
    if (name?.trim()) load((await api.createBoard(id, name.trim())).id);
  }
  async function removeBoard() {
    if (!boardId || !confirm("Delete this board and everything on it?")) return;
    await api.deleteBoard(boardId);
    load();
  }

  return (
    <div className="project-page">
      <div className="bar">
        <button className="link" onClick={onBack}>All projects</button>
        <h2>{project.name}</h2>
        <nav className="tabs" aria-label="Boards">
          {project.boards?.map((b) => (
            <button key={b.id} className={b.id === boardId ? "tab on" : "tab"} onClick={() => setBoardId(b.id)}>{b.name}</button>
          ))}
          <button className="tab add" onClick={addBoard}>New board</button>
        </nav>
        {(project.boards?.length ?? 0) > 1 && <button className="link danger" onClick={removeBoard}>Delete board</button>}
      </div>
      {boardId && <BoardView key={boardId} boardId={boardId} domain={domain} />}
    </div>
  );
}
