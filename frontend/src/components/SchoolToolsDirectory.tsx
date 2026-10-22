import { useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  getSchoolTools,
  matchesSchoolTool,
  SCHOOL_TOOL_GROUPS,
  type SchoolToolGroupId,
} from '../platform/schoolTools';
import '../styles/school-navigation.css';

type SchoolToolsDirectoryProps = {
  dojoId: string;
  canManage: boolean;
};

export default function SchoolToolsDirectory({ dojoId, canManage }: SchoolToolsDirectoryProps) {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const searchId = useId();
  const helpId = useId();
  const resultsId = useId();
  const selectedGroup = SCHOOL_TOOL_GROUPS.find(group => group.id === params.get('grupo'))?.id;
  const tools = getSchoolTools(dojoId, canManage);
  const searching = search.trim().length > 0;
  const matching = searching ? tools.filter(tool => matchesSchoolTool(tool, search)) : tools;

  const chooseGroup = (group: SchoolToolGroupId, open: boolean) => {
    const next = new URLSearchParams(params);
    if (open) next.set('grupo', group);
    else next.delete('grupo');
    setParams(next, { replace: true, preventScrollReset: true });
  };

  const clearSearch = () => {
    setSearch('');
    inputRef.current?.focus();
  };

  return (
    <section className="schoolTools" aria-label="Todas las herramientas de la escuela">
      <div className="schoolToolsIntro">
        <h2>Herramientas de la escuela</h2>
        <p id={helpId}>Abre un grupo o busca la tarea que necesitas realizar.</p>
      </div>
      <div className="schoolToolsSearch">
        <label htmlFor={searchId}>Buscar herramienta</label>
        <div className="schoolToolsSearchRow">
          <input
            ref={inputRef}
            id={searchId}
            className="input"
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Ej.: examen, cobros o reparaciones"
            aria-describedby={`${helpId} ${resultsId}`}
            autoComplete="off"
          />
          {search ? <button className="button secondary" type="button" onClick={clearSearch}>Limpiar</button> : null}
        </div>
      </div>
      <p id={resultsId} className="schoolToolsResults" role="status" aria-live="polite" aria-atomic="true">
        {searching
          ? `${matching.length} ${matching.length === 1 ? 'herramienta encontrada' : 'herramientas encontradas'}`
          : 'Las herramientas están organizadas en seis grupos.'}
      </p>
      {searching && matching.length === 0 ? (
        <div className="schoolToolsEmpty">
          <p>No encontramos una herramienta con esa búsqueda.</p>
          <p className="muted">Prueba con otra palabra o vuelve a los grupos.</p>
          <button className="button secondary" type="button" onClick={clearSearch}>Ver todos los grupos</button>
        </div>
      ) : (
        <div className="schoolToolsGroups">
          {SCHOOL_TOOL_GROUPS.map(group => {
            const groupTools = matching.filter(tool => tool.group === group.id);
            if (!groupTools.length) return null;
            const open = searching || selectedGroup === group.id;
            return (
              <details
                className="schoolToolsGroup"
                key={group.id}
                open={open}
                onToggle={event => {
                  // Controlled URL state also restores the group when returning from a tool.
                  if (!searching && event.currentTarget.open !== open) chooseGroup(group.id, event.currentTarget.open);
                }}
              >
                <summary>
                  <span className="schoolToolsGroupText">
                    <span className="schoolToolsGroupTitle">{group.label}</span>
                    <span className="schoolToolsGroupHint">{group.description}</span>
                  </span>
                  <span className="schoolToolsCount" aria-label={`${groupTools.length} ${groupTools.length === 1 ? 'herramienta' : 'herramientas'}`}>{groupTools.length}</span>
                  <span className="schoolToolsChevron" aria-hidden="true">⌄</span>
                </summary>
                <ul className="schoolToolsLinks">
                  {groupTools.map(tool => (
                    <li key={tool.key}>
                      <Link className="schoolToolsLink" to={tool.to}>
                        <span>
                          <span className="schoolToolsLinkTitle">{tool.label}</span>
                          <span className="schoolToolsLinkHint">{tool.description}</span>
                        </span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}
