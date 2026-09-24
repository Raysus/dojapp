import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatClp } from '../brand'
import EmptyState from '../components/ui/EmptyState'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import StatCard from '../components/ui/StatCard'
import { IconDojo } from '../components/icons'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { professorDojoPath } from '../platform/routes'
import {
  createFinanceEntry,
  deleteFinanceEntry,
  getFinanceCatalog,
  getFinanceSummary,
  listFinanceEntries,
  updateFinanceEntry,
  type FinanceScope,
  type LedgerCategory,
  type LedgerEntry,
  type LedgerKind,
  type FinanceSummary,
} from '../services/finance.service'

const emptyForm = {
  kind: 'INCOME' as LedgerKind,
  category: 'mensualidad',
  title: '',
  amount: '',
  occurredOn: todayKey(),
  dueOn: '',
  paid: true,
}

function todayKey() {
  return new Date().toISOString().slice(0, 10)
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7)
}

function formatDay(value: string) {
  return new Date(`${value}T12:00:00.000Z`).toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
  })
}

export default function DojoFinance() {
  const { dojoId } = useParams()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<FinanceSummary | null>(null)
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [incomeCats, setIncomeCats] = useState<LedgerCategory[]>([])
  const [expenseCats, setExpenseCats] = useState<LedgerCategory[]>([])
  const [scope, setScope] = useState<FinanceScope>('dojo')
  const [month, setMonth] = useState(currentMonth())
  const [kindFilter, setKindFilter] = useState<'' | LedgerKind>('')
  const [form, setForm] = useState(emptyForm)

  const categories = form.kind === 'INCOME' ? incomeCats : expenseCats

  const load = async (nextScope = scope, nextMonth = month, nextKind = kindFilter) => {
    if (!dojoId) return
    setLoading(true)
    setError(null)
    try {
      const query = {
        scope: nextScope,
        month: nextMonth,
        ...(nextKind ? { kind: nextKind } : {}),
      }
      const [sum, list, catalog] = await Promise.all([
        getFinanceSummary(dojoId, query),
        listFinanceEntries(dojoId, query),
        incomeCats.length
          ? Promise.resolve({ income: incomeCats, expense: expenseCats })
          : getFinanceCatalog(dojoId),
      ])
      setSummary(sum)
      setEntries(list.items)
      setIncomeCats(catalog.income)
      setExpenseCats(catalog.expense)
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la contabilidad.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dojoId])

  const onCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!dojoId) return
    const amountCents = Number(form.amount)
    if (!Number.isInteger(amountCents) || amountCents < 1) {
      setError('El monto debe ser un entero en pesos.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await createFinanceEntry(dojoId, {
        kind: form.kind,
        category: form.category,
        title: form.title.trim(),
        amountCents,
        occurredOn: form.occurredOn,
        dueOn: form.dueOn || undefined,
        paid: form.paid,
      })
      setForm(prev => ({ ...emptyForm, kind: prev.kind, category: prev.category }))
      await load()
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudo guardar el movimiento.')
    } finally {
      setSaving(false)
    }
  }

  const markPaid = async (entry: LedgerEntry) => {
    if (!dojoId) return
    setError(null)
    try {
      await updateFinanceEntry(dojoId, entry.id, { status: 'PAID' })
      await load()
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudo marcar como pagado.')
    }
  }

  const remove = async (entry: LedgerEntry) => {
    if (!dojoId) return
    if (!window.confirm(`¿Borrar “${entry.title}”?`)) return
    setError(null)
    try {
      await deleteFinanceEntry(dojoId, entry.id)
      await load()
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudo borrar.')
    }
  }

  const kpis = summary?.kpis
  const canOrg = Boolean(summary?.organization)
  const subtitle = useMemo(() => {
    if (!summary) return 'Ingresos, gastos, vencimientos y KPIs.'
    if (scope === 'organization' && summary.organization) {
      return `${summary.organization.name} · sedes que enseñas`
    }
    return `${summary.dojo.name} · anota lo que entra y sale. Dojirapp no cobra al alumno.`
  }, [scope, summary])

  if (loading && !summary) {
    return (
      <div className="stack">
        <PageHeader title="Contabilidad" subtitle="Ingresos, gastos y fechas de pago." />
        <LoadingCard message="Cargando caja…" />
      </div>
    )
  }

  return (
    <div className="stack">
      <PageHeader
        title="Contabilidad"
        subtitle={subtitle}
        action={
          <Link className="link" to={dojoId ? professorDojoPath(dojoId) : '/professor'}>
            ← Volver
          </Link>
        }
      />

      <div className="actionBar">
        <label className="fieldLabel">
          Mes
          <input
            className="input"
            type="month"
            value={month}
            onChange={e => {
              setMonth(e.target.value)
              void load(scope, e.target.value, kindFilter)
            }}
          />
        </label>
        {canOrg ? (
          <div className="actionBar" role="tablist" aria-label="Sede u organización">
            <button
              type="button"
              className={`button ${scope === 'dojo' ? '' : 'ghost'}`}
              onClick={() => {
                setScope('dojo')
                void load('dojo', month, kindFilter)
              }}
            >
              Esta sede
            </button>
            <button
              type="button"
              className={`button ${scope === 'organization' ? '' : 'ghost'}`}
              onClick={() => {
                setScope('organization')
                void load('organization', month, kindFilter)
              }}
            >
              Organización
            </button>
          </div>
        ) : null}
      </div>

      {error ? <div className="alert error">{error}</div> : null}

      {summary?.notices.map(item => (
        <div key={item.title} className={`alert ${item.tone === 'warning' ? 'warning' : 'success'}`}>
          <strong>{item.title}.</strong> {item.text}
        </div>
      ))}

      {kpis ? (
        <div className="stat-grid">
          <StatCard label="Ingresos del mes" value={formatClp(kpis.incomePaidCents)} accent="success" />
          <StatCard label="Gastos del mes" value={formatClp(kpis.expensePaidCents)} />
          <StatCard
            label="Saldo del mes"
            value={formatClp(kpis.balanceCents)}
            accent={kpis.balanceCents < 0 ? 'warning' : 'success'}
          />
          <StatCard
            label="Vencidos"
            value={kpis.overdueCount}
            hint={kpis.overdueCents ? formatClp(kpis.overdueCents) : 'Al día'}
            accent={kpis.overdueCount ? 'warning' : 'default'}
          />
          <StatCard
            label="Alumnos"
            value={kpis.studentCap != null ? `${kpis.students} / ${kpis.studentCap}` : kpis.students}
          />
          <StatCard
            label="Asistencia"
            value={`${kpis.attendanceAvg}%`}
            hint={`${kpis.pendingExams} examen${kpis.pendingExams === 1 ? '' : 'es'} pendiente${kpis.pendingExams === 1 ? '' : 's'}`}
          />
        </div>
      ) : null}

      <div className="grid-2">
        <div className="card">
          <h3>Registrar movimiento</h3>
          <p className="muted">
            Mensualidad, examen, arriendo o el plan. Lo anotas cuando entra o sale, con fecha de
            pago si aplica.
          </p>
          <form className="form" onSubmit={e => void onCreate(e)} style={{ marginTop: 14 }}>
            <div className="formGrid">
              <label className="fieldLabel">
                Tipo
                <select
                  className="input"
                  value={form.kind}
                  onChange={e => {
                    const kind = e.target.value as LedgerKind
                    const nextCats = kind === 'INCOME' ? incomeCats : expenseCats
                    setForm(prev => ({
                      ...prev,
                      kind,
                      category: nextCats[0]?.id ?? prev.category,
                    }))
                  }}
                >
                  <option value="INCOME">Ingreso</option>
                  <option value="EXPENSE">Gasto</option>
                </select>
              </label>
              <label className="fieldLabel">
                Categoría
                <select
                  className="input"
                  value={form.category}
                  onChange={e => setForm(prev => ({ ...prev, category: e.target.value }))}
                >
                  {categories.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                Título
                <input
                  className="input"
                  value={form.title}
                  onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))}
                  required
                  maxLength={120}
                  placeholder="Ej. Mensualidad septiembre · Ana"
                />
              </label>
              <label className="fieldLabel">
                Monto (CLP)
                <input
                  className="input"
                  type="number"
                  min={1}
                  step={1}
                  value={form.amount}
                  onChange={e => setForm(prev => ({ ...prev, amount: e.target.value }))}
                  required
                />
              </label>
              <label className="fieldLabel">
                Fecha
                <input
                  className="input"
                  type="date"
                  value={form.occurredOn}
                  onChange={e => setForm(prev => ({ ...prev, occurredOn: e.target.value }))}
                  required
                />
              </label>
              <label className="fieldLabel">
                Vence
                <input
                  className="input"
                  type="date"
                  value={form.dueOn}
                  onChange={e => setForm(prev => ({ ...prev, dueOn: e.target.value }))}
                />
              </label>
            </div>
            <label className="fieldLabel" style={{ marginTop: 12 }}>
              <input
                type="checkbox"
                checked={form.paid}
                onChange={e => setForm(prev => ({ ...prev, paid: e.target.checked }))}
              />{' '}
              Ya está pagado / cobrado
            </label>
            <button className="button" type="submit" disabled={saving} style={{ marginTop: 14 }}>
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </form>
        </div>

        <div className="card">
          <h3>Próximos vencimientos</h3>
          {!summary?.upcoming.length ? (
            <p className="muted" style={{ marginTop: 10 }}>
              No hay fechas de pago en los próximos 14 días.
            </p>
          ) : (
            <ul className="content-list" style={{ marginTop: 10 }}>
              {summary.upcoming.map(item => (
                <li key={item.id}>
                  <span>
                    {item.title}
                    <span className="content-listItemMeta" style={{ marginLeft: 8 }}>
                      {formatDay(item.dueOn)} · {formatClp(item.amountCents)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {summary?.plan.nextChargeOn ? (
            <p className="muted" style={{ marginTop: 14 }}>
              Plan {summary.plan.name}: próximo cobro estimado el {formatDay(summary.plan.nextChargeOn)}.
            </p>
          ) : null}
        </div>
      </div>

      <div className="card">
        <div className="dojo-cardHeader">
          <div>
            <h3>Movimientos del mes</h3>
            <p className="muted">Por cobrar y por pagar siguen pendientes hasta que los marques.</p>
          </div>
          <div className="actionBar">
            <button
              className={`button ${kindFilter === '' ? '' : 'ghost'}`}
              type="button"
              onClick={() => {
                setKindFilter('')
                void load(scope, month, '')
              }}
            >
              Todos
            </button>
            <button
              className={`button ${kindFilter === 'INCOME' ? '' : 'ghost'}`}
              type="button"
              onClick={() => {
                setKindFilter('INCOME')
                void load(scope, month, 'INCOME')
              }}
            >
              Ingresos
            </button>
            <button
              className={`button ${kindFilter === 'EXPENSE' ? '' : 'ghost'}`}
              type="button"
              onClick={() => {
                setKindFilter('EXPENSE')
                void load(scope, month, 'EXPENSE')
              }}
            >
              Gastos
            </button>
          </div>
        </div>

        {!entries.length ? (
          <EmptyState
            icon={<IconDojo />}
            title="Caja vacía este mes"
            description="Registra la primera mensualidad o el arriendo. El saldo y los avisos se arman con esos movimientos."
          />
        ) : (
          <div className="tableWrap" style={{ marginTop: 12 }}>
            <table className="dataTable">
              <thead>
                <tr>
                  <th>Fecha</th>
                  {scope === 'organization' ? <th>Sede</th> : null}
                  <th>Movimiento</th>
                  <th>Monto</th>
                  <th>Estado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {entries.map(item => (
                  <tr key={item.id}>
                    <td>{formatDay(item.occurredOn)}</td>
                    {scope === 'organization' ? <td>{item.dojo.name}</td> : null}
                    <td>
                      {item.title}
                      <div className="muted">
                        {item.kind === 'INCOME' ? 'Ingreso' : 'Gasto'} · {item.categoryLabel}
                        {item.dueOn ? ` · vence ${formatDay(item.dueOn)}` : ''}
                      </div>
                    </td>
                    <td>{formatClp(item.amountCents)}</td>
                    <td>
                      {item.status === 'PAID' ? (
                        <span className="pill pill-ready">Pagado</span>
                      ) : item.overdue ? (
                        <span className="pill pill-inactive">Vencido</span>
                      ) : item.status === 'CANCELLED' ? (
                        <span className="muted">Anulado</span>
                      ) : (
                        <span className="pill">Pendiente</span>
                      )}
                    </td>
                    <td>
                      {item.status === 'PENDING' ? (
                        <button className="button ghost" type="button" onClick={() => void markPaid(item)}>
                          Marcar pagado
                        </button>
                      ) : null}
                      <button className="button ghost" type="button" onClick={() => void remove(item)}>
                        Borrar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
