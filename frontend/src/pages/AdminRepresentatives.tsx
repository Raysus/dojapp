import { useEffect, useState } from 'react';
import LoadingCard from '../components/ui/LoadingCard';
import {
  addOrganizationRepresentative,
  listOrganizations,
  removeOrganizationRepresentative,
  type AdminOrganization,
  type AdminUser,
} from '../services/admin.service';
import { apiErrorMessage } from '../utils/apiError';

/** Representatives publish material for every school of their organization. */
export default function AdminRepresentatives({ users }: { users: AdminUser[] }) {
  const [organizations, setOrganizations] = useState<AdminOrganization[] | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      { const loadedValue = await listOrganizations(); setOrganizations(loadedValue); }
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudieron cargar las organizaciones.');
      setOrganizations([]);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  const professors = users.filter(u => u.role === 'PROFESSOR');

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card stack">
      <div>
        <h2>Representantes de organización</h2>
        <p className="muted" style={{ margin: '4px 0 0' }}>
          Pueden publicar material para todas las escuelas de su organización. El resto de los
          profesores publica solo en su escuela.
        </p>
      </div>
      {error ? <div className="alert error">{error}</div> : null}
      {!organizations ? (
        <LoadingCard message="Cargando organizaciones…" />
      ) : organizations.length === 0 ? (
        <p className="emptyHint">Aún no hay organizaciones.</p>
      ) : (
        <ul className="repList">
          {organizations.map(org => {
            const taken = new Set(org.representatives.map(r => r.user.id));
            const options = professors.filter(p => !taken.has(p.id));
            return (
              <li key={org.id} className="repOrg">
                <div>
                  <strong>{org.name}</strong>
                  <span className="muted">
                    {' '}
                    · {org._count.dojos} escuela{org._count.dojos === 1 ? '' : 's'}
                  </span>
                </div>
                {org.representatives.length ? (
                  <div className="student-pills">
                    {org.representatives.map(({ user }) => (
                      <button
                        key={user.id}
                        type="button"
                        className="pill"
                        disabled={busy}
                        title={`Quitar a ${user.email}`}
                        onClick={() =>
                          void run(() => removeOrganizationRepresentative(org.id, user.id))
                        }
                      >
                        {user.name} ✕
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="muted" style={{ fontSize: 13 }}>
                    Sin representante.
                  </span>
                )}
                <div className="repAdd">
                  <select
                    className="input"
                    value={picked[org.id] ?? ''}
                    onChange={e => setPicked(prev => ({ ...prev, [org.id]: e.target.value }))}
                    aria-label={`Profesor para ${org.name}`}
                  >
                    <option value="">Elige un profesor…</option>
                    {options.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.email}
                      </option>
                    ))}
                  </select>
                  <button
                    className="button secondary small"
                    type="button"
                    disabled={busy || !picked[org.id]}
                    onClick={() =>
                      void run(async () => {
                        await addOrganizationRepresentative(org.id, picked[org.id]);
                        setPicked(prev => ({ ...prev, [org.id]: '' }));
                      })
                    }
                  >
                    Agregar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
