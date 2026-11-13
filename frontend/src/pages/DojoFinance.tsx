import { useSelectionReset } from '../hooks/useSelectionReset';
import { Link as ManagementLink } from 'react-router-dom'
import { getStudentsByDojo, type DojoStudentListItem } from '../services/students.service'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { formatClp } from '../brand'
import { Sheet } from '../components/AppUi'
import CashForecast from '../components/CashForecast'
import EmptyState from '../components/ui/EmptyState'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { IconWallet } from '../components/icons'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { apiErrorMessage } from '../utils/apiError'
import { schoolBack } from '../platform/routes'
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
  studentId: '',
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
  const [params] = useSearchParams()
  const requestedMonth = params.get('mes') ?? ''
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<FinanceSummary | null>(null)
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [incomeCats, setIncomeCats] = useState<LedgerCategory[]>([])
  const [expenseCats, setExpenseCats] = useState<LedgerCategory[]>([])
  const [scope, setScope] = useState<FinanceScope>('dojo')
  const [month, setMonth] = useState(() => /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : currentMonth())
  const [kindFilter, setKindFilter] = useState<'' | LedgerKind>('')
  const [form, setForm] = useState(emptyForm)
  const [students, setStudents] = useState<DojoStudentListItem[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [forecastRevision, setForecastRevision] = useState(0)

  const categories = form.kind === 'INCOME' ? incomeCats : expenseCats

  const load = async (nextScope = scope, nextMonth = month, nextKind = kindFilter) => {
    if (!dojoId) return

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
      setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la caja.')
    } finally {
      setLoading(false)
    }
  }

  useSelectionReset([dojoId], () => {
    setLoading(true);
    setError(null);
  });
  useEffect(() => {
    void Promise.resolve().then(() => load())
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
        ...((form.kind === 'INCOME' && ['inscripcion', 'examen'].includes(form.category) && form.studentId) ? { studentId: form.studentId } : {}),
        category: form.category,
        title: form.title.trim(),
        amountCents,
        occurredOn: form.occurredOn,
        dueOn: form.dueOn || undefined,
        paid: form.paid,
      })
      setForm(prev => ({ ...emptyForm, kind: prev.kind, category: prev.category }))
      setFormOpen(false)
      setForecastRevision(value => value + 1)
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
      setForecastRevision(value => value + 1)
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
      setForecastRevision(value => value + 1)
      await load()
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo borrar.')
    }
  }

  const kpis = summary?.kpis
  const canOrg = Boolean(summary?.organization)
  const subtitle = useMemo(() => {
    if (!summary) return 'Ingresos, gastos y movimientos de la escuela.'
    if (scope === 'organization' && summary.organization) {
      return `${summary.organization.name} · sedes donde formas parte del equipo docente.`
    }
    return 'Ingresos, gastos y movimientos de la escuela.'
  }, [scope, summary])

  const openForm = (kind: LedgerKind) => {
    const cats = kind === 'INCOME' ? incomeCats : expenseCats
    setForm(prev => ({
      ...emptyForm,
      kind,
      category: prev.kind === kind ? prev.category : cats[0]?.id ?? prev.category,
    }))
    setError(null)
    setFormOpen(true)
  }
  useEffect(() => {
    if (!formOpen || !dojoId) return
    let active = true
    getStudentsByDojo(dojoId).then(rows => { if (active) setStudents(rows) }).catch(() => { if (active) setStudents([]) })
    return () => { active = false }
  }, [formOpen, dojoId])
  const closeForm = useCallback(() => setFormOpen(false), [])

  const header = (
    <PageHeader
      title="Caja"
      subtitle={subtitle}
      back={schoolBack(dojoId)}
    />
  )

  if (loading && !summary) {
    return (
      <div className="stack">
        {header}
        <LoadingCard message="Cargando caja…" />
      </div>
    )
  }

  const kindFilters: Array<{ id: '' | LedgerKind; label: string }> = [
    { id: '', label: 'Todos' },
    { id: 'INCOME', label: 'Ingresos' },
    { id: 'EXPENSE', label: 'Gastos' },
  ]

  return (
    <div className="stack">
      <ManagementLink className="button secondary" to={`/dojos/${dojoId}/gestion/presupuestos`}>Ver presupuestos y comparación mensual</ManagementLink>
      {header}

      <div className="cashToolbar">
        <label className="cashMonth">
          <span className="muted">Mes</span>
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
          <div className="segmented" role="group" aria-label="Sede u organización">
            {(['dojo', 'organization'] as FinanceScope[]).map(item => (
              <button
                key={item}
                type="button"
                className={scope === item ? 'is-active' : undefined}
                aria-pressed={scope === item}
                onClick={() => {
                  setScope(item)
                  void load(item, month, kindFilter)
                }}
              >
                {item === 'dojo' ? 'Esta sede' : 'Organización'}
              </button>
            ))}
          </div>
        ) : null}
        <Link className="button secondary" to={`/dojos/${dojoId}/mensualidades`}>
          Mensualidades
        </Link>
        <button className="button cashAdd" type="button" onClick={() => openForm('INCOME')}>
          + Movimiento
        </button>
      </div>

      {error && !formOpen ? <div className="alert error">{error}</div> : null}

      {kpis ? (
        <section className="card cashBalance" aria-label="Saldo del mes">
          <span className="muted">Saldo del mes</span>
          <strong className={kpis.balanceCents < 0 ? 'is-negative' : undefined}>
            {kpis.balanceCents < 0
              ? `−${formatClp(-kpis.balanceCents)}`
              : formatClp(kpis.balanceCents)}
          </strong>
          <div className="cashBalance-split">
            <div>
              <span className="muted">Entró</span>
              <b className="is-income">{formatClp(kpis.incomePaidCents)}</b>
            </div>
            <div>
              <span className="muted">Salió</span>
              <b>{formatClp(kpis.expensePaidCents)}</b>
            </div>
          </div>
          {kpis.pendingIncomeCents || kpis.pendingExpenseCents || kpis.overdueCount ? (
            <p className="cashBalance-pending">
              {kpis.pendingIncomeCents ? `Por cobrar ${formatClp(kpis.pendingIncomeCents)}` : ''}
              {kpis.pendingIncomeCents && kpis.pendingExpenseCents ? ' · ' : ''}
              {kpis.pendingExpenseCents ? `Por pagar ${formatClp(kpis.pendingExpenseCents)}` : ''}
              {kpis.overdueCount ? (
                <span className="cashOverdue">
                  {' '}
                  {kpis.overdueCount} vencido{kpis.overdueCount === 1 ? '' : 's'} (
                  {formatClp(kpis.overdueCents)})
                </span>
              ) : null}
            </p>
          ) : null}
        </section>
      ) : null}

      {dojoId && <CashForecast dojoId={dojoId} scope={scope} revision={forecastRevision} />}

      {summary?.notices
        .filter(item => item.tone === 'warning')
        .map(item => (
          <div key={item.title} className="alert warning">
            <strong>{item.title}.</strong> {item.text}
          </div>
        ))}

      {summary?.upcoming.length || summary?.plan.nextChargeOn ? (
        <section className="card cashUpcoming">
          <h3>Próximos 14 días</h3>
          {summary.upcoming.length ? (
            <ul className="cashList">
              {summary.upcoming.map(item => (
                <li key={item.id}>
                  <span className="cashList-date">{formatDay(item.dueOn)}</span>
                  <span className="cashList-title">{item.title}</span>
                  <span className={`cashAmount ${item.kind === 'INCOME' ? 'is-income' : ''}`}>
                    {item.kind === 'INCOME' ? '+' : '−'}
                    {formatClp(item.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nada vence en los próximos 14 días.</p>
          )}
          {summary.plan.nextChargeOn ? (
            <p className="muted cashUpcoming-plan">
              Plan {summary.plan.name}: próximo cobro estimado el{' '}
              {formatDay(summary.plan.nextChargeOn)}.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="stack">
        <div className="cashMovesHead">
          <h3>Movimientos</h3>
          <div className="segmented" role="group" aria-label="Filtrar movimientos">
            {kindFilters.map(item => (
              <button
                key={item.id || 'all'}
                type="button"
                className={kindFilter === item.id ? 'is-active' : undefined}
                aria-pressed={kindFilter === item.id}
                onClick={() => {
                  setKindFilter(item.id)
                  void load(scope, month, item.id)
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {!entries.length ? (
          <EmptyState
            icon={<IconWallet />}
            title="Caja vacía este mes"
            description="Anota la primera mensualidad o el arriendo. El saldo y los avisos salen de esos movimientos."
            action={
              <button className="button" type="button" onClick={() => openForm('INCOME')}>
                + Movimiento
              </button>
            }
          />
        ) : (
          <ul className="cashMoves">
            {entries.map(item => (
              <li key={item.id} className={`cashMove ${item.status === 'CANCELLED' ? 'is-cancelled' : ''}`}>
                <div className="cashMove-main">
                  <span className="cashMove-title">{item.title}</span>
                  <span className="muted cashMove-meta">
                    {formatDay(item.occurredOn)} · {item.categoryLabel}
                    {scope === 'organization' ? ` · ${item.dojo.name}` : ''}
                    {item.dueOn && item.status === 'PENDING' ? ` · vence ${formatDay(item.dueOn)}` : ''}
                  </span>
                </div>
                <div className="cashMove-side">
                  <span className={`cashAmount ${item.kind === 'INCOME' ? 'is-income' : ''}`}>
                    {item.kind === 'INCOME' ? '+' : '−'}
                    {formatClp(item.amountCents)}
                  </span>
                  {item.status === 'PAID' ? (
                    <span className="pill pill-ready">Pagado</span>
                  ) : item.status === 'CANCELLED' ? (
                    <span className="pill">Anulado</span>
                  ) : item.overdue ? (
                    <span className="pill pill-inactive">Vencido</span>
                  ) : (
                    <span className="pill">Pendiente</span>
                  )}
                </div>
                <div className="cashMove-actions">
                  {item.status === 'PENDING' ? (
                    <button className="button secondary small" type="button" onClick={() => void markPaid(item)}>
                      {item.kind === 'INCOME' ? 'Marcar cobrado' : 'Marcar pagado'}
                    </button>
                  ) : null}
                  <button className="cashDelete" type="button" onClick={() => void remove(item)}>
                    Borrar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {formOpen ? (
        <Sheet title="Nuevo movimiento" onClose={closeForm}>
          <form className="stack" onSubmit={e => void onCreate(e)}>
            <div className="segmented" role="group" aria-label="Tipo">
              {(['INCOME', 'EXPENSE'] as LedgerKind[]).map(kind => (
                <button
                  key={kind}
                  type="button"
                  className={form.kind === kind ? 'is-active' : undefined}
                  aria-pressed={form.kind === kind}
                  onClick={() => {
                    const nextCats = kind === 'INCOME' ? incomeCats : expenseCats
                    setForm(prev => ({
                      ...prev,
                      kind,
                      category: nextCats[0]?.id ?? prev.category,
                    }))
                  }}
                >
                  {kind === 'INCOME' ? 'Entra (ingreso)' : 'Sale (gasto)'}
                </button>
              ))}
            </div>
            <label className="fieldLabel">
              Monto (CLP)
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={form.amount}
                onChange={e => setForm(prev => ({ ...prev, amount: e.target.value }))}
                required
              />
            </label>
            <label className="fieldLabel">
              Detalle
              <input
                className="input"
                value={form.title}
                onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))}
                required
                maxLength={120}
                placeholder={form.kind === 'INCOME' ? 'Ej. Mensualidad octubre · Ana' : 'Ej. Arriendo del gimnasio'}
              />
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
            {form.kind === 'INCOME' && ['inscripcion', 'examen'].includes(form.category) ? (
              <label className="fieldLabel">Alumno del cobro (opcional)
                <select className="input" value={form.studentId} onChange={e => setForm(prev => ({ ...prev, studentId: e.target.value }))}>
                  <option value="">Sin alumno asociado</option>
                  {students.map(student => <option key={student.id} value={student.id}>{student.name || 'Alumno'}</option>)}
                </select>
                <span className="muted">Al asociarlo, el alumno o su apoderado responsable lo verá en Pagos. Deja «Ya lo cobré» desmarcado para solicitar el pago.</span>
              </label>
            ) : null}
            <div className="formGrid">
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
                Vence (opcional)
                <input
                  className="input"
                  type="date"
                  value={form.dueOn}
                  onChange={e => setForm(prev => ({ ...prev, dueOn: e.target.value }))}
                />
              </label>
            </div>
            <label className="fieldLabel consentGuardian">
              <input
                type="checkbox"
                checked={form.paid}
                onChange={e => setForm(prev => ({ ...prev, paid: e.target.checked }))}
              />
              <span>{form.kind === 'INCOME' ? 'Ya lo cobré' : 'Ya lo pagué'}</span>
            </label>
            {error ? <div className="alert error">{error}</div> : null}
            <button className="button" type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar movimiento'}
            </button>
          </form>
        </Sheet>
      ) : null}
    </div>
  )
}
