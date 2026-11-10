import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { IconDojo } from '../components/icons';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { schoolBack } from '../platform/routes';
import { getGradeRules, saveGradeRules, type GradeRule } from '../services/gradeRules.service';
import { apiErrorMessage } from '../utils/apiError';
import { useSchoolManager } from '../hooks/useSchoolManager';

type Field = 'minMonths' | 'minClasses' | 'minAge' | 'stripes';
type Row = { gradeId: string; name: string } & Record<Field, string>;

const FIELDS: Array<{ key: Field; label: string; max: number; hint: string }> = [
  { key: 'minMonths', label: 'Meses', max: 240, hint: 'en el grado anterior' },
  { key: 'minClasses', label: 'Clases', max: 2000, hint: 'desde el grado anterior' },
  { key: 'minAge', label: 'Edad', max: 99, hint: 'mínima' },
  { key: 'stripes', label: 'Tiras', max: 10, hint: 'dentro de este grado' },
];

function toRow(rule: GradeRule): Row {
  const text = (n: number | null) => (n ? String(n) : '');
  return {
    gradeId: rule.gradeId,
    name: rule.name,
    minMonths: text(rule.minMonths),
    minClasses: text(rule.minClasses),
    minAge: text(rule.minAge),
    stripes: text(rule.stripes),
  };
}

function toNumber(raw: string, max: number): number | null | 'invalid' {
  const text = raw.trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) return 'invalid';
  const n = Number(text);
  return n <= max ? n : 'invalid';
}

export default function DojoGradeRules() {
  const { dojoId } = useParams();
  const canManage = useSchoolManager(dojoId);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!dojoId) return;
    let alive = true;
    getGradeRules(dojoId)
      .then(rules => alive && setRows(rules.map(toRow)))
      .catch(e => alive && setError(getNetworkErrorMessage(e) ?? 'No se pudieron cargar los grados.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [dojoId]);

  const update = (gradeId: string, field: Field, value: string) => {
    setNotice(null);
    setRows(prev => prev.map(r => (r.gradeId === gradeId ? { ...r, [field]: value } : r)));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dojoId || !canManage) return;
    const items = [];
    for (const row of rows) {
      const item: Record<string, number | null | string> = { gradeId: row.gradeId };
      for (const field of FIELDS) {
        const value = toNumber(row[field.key], field.max);
        if (value === 'invalid') {
          setError(`${row.name}: «${field.label}» debe ser un número entero entre 0 y ${field.max}.`);
          return;
        }
        item[field.key] = field.key === 'stripes' ? (value ?? 0) : value;
      }
      items.push(item as Parameters<typeof saveGradeRules>[1][number]);
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveGradeRules(dojoId, items);
      setRows(saved.map(toRow));
      setNotice('Requisitos guardados. «Listo para examen» ya los considera.');
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudieron guardar los requisitos.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        title="Grados"
        subtitle={canManage ? 'Define los requisitos de cada grado.' : 'Consulta los requisitos de cada grado. El profesor responsable puede editarlos.'}
        back={schoolBack(dojoId)}
      />

      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? <div className="alert success">{notice}</div> : null}

      {loading ? (
        <LoadingCard message="Cargando grados…" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconDojo />}
          title="El estilo no tiene grados"
          description="Cuando el estilo de la escuela tenga grados cargados podrás definir sus requisitos."
        />
      ) : (
        <form className="card" onSubmit={e => void onSubmit(e)}>
          <p className="muted" style={{ marginTop: 0 }}>
            Los meses y las clases se cuentan desde que el alumno llegó a su grado actual. Ejemplo: en «4° kyu» pones
            6 meses y 48 clases; un 5° kyu podrá rendir cuando cumpla ambos.
          </p>
          <div className="gradeRules" role="table" aria-label="Requisitos por grado">
            <div className="gradeRules-head" role="row">
              <span role="columnheader">Grado</span>
              {FIELDS.map(f => (
                <span key={f.key} role="columnheader" title={f.hint}>
                  {f.label}
                  <small>{f.hint}</small>
                </span>
              ))}
            </div>
            {rows.map((row, index) => (
              <div className="gradeRules-row" role="row" key={row.gradeId}>
                <span className="gradeRules-name" role="rowheader">
                  {row.name}
                </span>
                {FIELDS.map(f => (
                  <label key={f.key} className="gradeRules-cell" role="cell">
                    <span className="gradeRules-cellLabel">{f.label}</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      placeholder="—"
                      aria-label={`${f.label} para ${row.name}`}
                      value={row[f.key]}
                      readOnly={!canManage}
                      disabled={saving || (index === 0 && f.key !== 'stripes')}
                      onChange={e => update(row.gradeId, f.key, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            ))}
          </div>
          {canManage && <div className="actionBar" style={{ marginTop: 16 }}>
            <button className="button" type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar requisitos'}
            </button>
          </div>}
        </form>
      )}
    </div>
  );
}
