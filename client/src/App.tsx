import { useEffect, useState } from "react";
import { api, Domain, session } from "./api";
import AuthPage from "./Auth";
import Projects from "./Projects";
import ProjectPage from "./ProjectPage";

export default function App() {
  const [token, setToken] = useState(session.get());
  const [domains, setDomains] = useState<Domain[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);

  useEffect(() => { if (token) api.domains().then(setDomains).catch(() => {}); }, [token]);

  if (!token) return <AuthPage onAuth={(t) => { session.set(t); setToken(t); }} />;

  return (
    <div className="shell">
      <header className="top">
        <button className="brand" onClick={() => setProjectId(null)}>Planboard</button>
        <button className="link" onClick={() => { session.clear(); setToken(null); setProjectId(null); }}>Sign out</button>
      </header>
      {projectId
        ? <ProjectPage id={projectId} domains={domains} onBack={() => setProjectId(null)} />
        : <Projects domains={domains} onOpen={setProjectId} />}
    </div>
  );
}
