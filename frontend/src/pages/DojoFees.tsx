import PaymentFinanceReport from '../components/PaymentFinanceReport'
import PaymentReconciliation from '../components/PaymentReconciliation';
import FamilyPaymentManager from '../components/FamilyPaymentManager';
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatClp } from '../brand'
import { Sheet } from '../components/AppUi'
import OnlineFeesCard from '../components/OnlineFeesCard'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { useSchoolManager } from '../hooks/useSchoolManager'
import { schoolBack } from '../platform/routes'
import {
  assignStudentFee,
  createFeeAgreement,
  createFeePlan,
  deleteFeeAgreement,
  deleteFeePlan,
  generateDues,
  getFees,
  updateFeeAgreement,
  updateFeePlan,
  updateFeeSettings,
  type FeeAgreement,
  type FeeAgreementMode,
  type FeePlan,
  type FeesOverview,
} from '../services/fees.service'

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

const MODES: Array<{ id: FeeAgreementMode; label: string; field: string }> = [
  { id: 'PERCENT_OFF', label: '% de descuento', field: 'Descuento (%)' },
  { id: 'AMOUNT_OFF', label: '$ de descuento', field: 'Descuento (CLP)' },
  { id: 'FIXED_PRICE', label: 'Precio fijo', field: 'Precio al mes (CLP)' },
]

type PlanForm = { id: string | null; name: string; description: string; amount: string; isDefault: boolean }
type AgreementForm = { id: string | null; name: string; description: string; mode: FeeAgreementMode; value: string }

const emptyPlan: PlanForm = { id: null, name: '', description: '', amount: '', isDefault: false }
const emptyAgreement: AgreementForm = { id: null, name: '', description: '', mode: 'PERCENT_OFF', value: '' }

function monthLabel(period: string | null) {
  if (!period) return ''
  const [year, month] = period.split('-').map(Number)
  return `${MONTHS[month - 1]} ${year}`
}

function toAmount(value: string) {
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 ? n : null
}

export default function DojoFees() {
  const { dojoId } = useParams()
  const canManage = useSchoolManager(dojoId)
  const [data, setData] = useState<FeesOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [generalAmount, setGeneralAmount] = useState('')
  const [planForm, setPlanForm] = useState<PlanForm | null>(null)
  const [agreementForm, setAgreementForm] = useState<AgreementForm | null>(null)
  const [dueDay, setDueDay] = useState('')

  const load = useCallback(async () => {
    if (!dojoId) return
    try {
      const next = await getFees(dojoId)
      setData(next)
      setDueDay(String(next.settings.dueDay))
      setError(null)
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudieron cargar las mensualidades.')
    } finally {
      setLoading(false)
    }
  }, [dojoId])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const run = async (action: () => Promise<unknown>, done?: string) => {
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await action()
      await load()
      if (done) setNotice(done)
      return true
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudo guardar.')
      return false
    } finally {
      setSaving(false)
    }
  }

  const onCreateGeneral = (e: FormEvent) => {
    e.preventDefault()
    const amount = toAmount(generalAmount)
    if (!dojoId || amount == null || amount < 1) {
      setError('Escribe la mensualidad en pesos, sin puntos.')
      return
    }
    void run(
      () => createFeePlan(dojoId, { name: 'Mensualidad general', amountCents: amount, isDefault: true }),
      'Mensualidad general guardada.',
    )
  }

  const onSavePlan = async (e: FormEvent) => {
    e.preventDefault()
    if (!dojoId || !planForm) return
    const amount = toAmount(planForm.amount)
    if (amount == null) {
      setError('El precio debe ser un número en pesos, sin puntos.')
      return
    }
    const body = {
      name: planForm.name.trim(),
      description: planForm.description.trim() || undefined,
      amountCents: amount,
      isDefault: planForm.isDefault,
    }
    const ok = await run(() =>
      planForm.id ? updateFeePlan(dojoId, planForm.id, body) : createFeePlan(dojoId, body),
    )
    if (ok) setPlanForm(null)
  }

  const onSaveAgreement = async (e: FormEvent) => {
    e.preventDefault()
    if (!dojoId || !agreementForm) return
    const value = toAmount(agreementForm.value)
    if (value == null) {
      setError('Escribe un número entero, sin puntos.')
      return
    }
    const body = {
      name: agreementForm.name.trim(),
      description: agreementForm.description.trim() || undefined,
      mode: agreementForm.mode,
      value,
    }
    const ok = await run(() =>
      agreementForm.id
        ? updateFeeAgreement(dojoId, agreementForm.id, body)
        : createFeeAgreement(dojoId, body),
    )
    if (ok) setAgreementForm(null)
  }

  const removePlan = (plan: FeePlan) => {
    if (!dojoId || !window.confirm(`¿Borrar el plan “${plan.name}”? Sus alumnos pasan a la mensualidad general.`)) return
    void run(() => deleteFeePlan(dojoId, plan.id))
  }

  const removeAgreement = (agreement: FeeAgreement) => {
    if (!dojoId || !window.confirm(`¿Borrar el convenio “${agreement.name}”? Sus alumnos quedan sin convenio.`)) return
    void run(() => deleteFeeAgreement(dojoId, agreement.id))
  }

  const saveDueDay = () => {
    const day = Number(dueDay)
    if (!dojoId || !data || !Number.isInteger(day) || day < 1 || day > 31 || day === data.settings.dueDay) return
    void run(() => updateFeeSettings(dojoId, { dueDay: day }), 'Día de pago actualizado.')
  }

  const toggleAuto = (autoDues: boolean) => {
    if (!dojoId) return
    void run(() => updateFeeSettings(dojoId, { autoDues }))
  }

  const createThisMonth = () => {
    if (!dojoId || !data) return
    void run(async () => {
      const res = await generateDues(dojoId, data.period)
      setNotice(
        res.created
          ? `Se ${res.created === 1 ? 'registró' : 'registraron'} ${res.created} mensualidad${res.created === 1 ? '' : 'es'} de ${data.periodLabel} en la Caja.`
          : `Todos los alumnos ya tienen su mensualidad de ${data.periodLabel}.`,
      )
    })
  }

  const assign = (studentId: string, body: { planId?: string | null; agreementId?: string | null }) => {
    if (!dojoId) return
    void run(() => assignStudentFee(dojoId, studentId, body))
  }

  const header = (
    <PageHeader
      title="Mensualidades"
      subtitle="Cuánto cobra la escuela: la mensualidad general, otros planes y convenios."
      back={schoolBack(dojoId)}
    />
  )

  if (loading) {
    return (
      <div className="stack">
        {header}
        <LoadingCard message="Cargando mensualidades…" />
      </div>
    )
  }

  if (!data) {
    return (
      <div className="stack">
        {header}
        <div className="alert error">{error ?? 'No se pudieron cargar las mensualidades.'}</div>
      </div>
    )
  }

  const general = data.plans.find(p => p.isDefault) ?? null
  const pendingThisMonth = data.students.filter(s => s.dueStatus === 'PENDING').length
  const paidThisMonth = data.students.filter(s => s.dueStatus === 'PAID').length
  const withoutDue = data.students.filter(s => !s.dueStatus && s.amountCents).length
  const autoStarted = data.settings.duesFrom != null && data.settings.duesFrom <= data.period
  const activeMode = MODES.find(m => m.id === agreementForm?.mode) ?? MODES[0]

  return (
    <div className="stack">
      {header}
      {error && !planForm && !agreementForm ? <div className="alert error">{error}</div> : null}
      {notice ? <div className="alert success">{notice}</div> : null}
      {notice && notice.startsWith('Se registr') && <Link className="button secondary" to={`/dojos/${dojoId}/finance?mes=${data.period}`}>Ver los cobros de {data.periodLabel} en Caja</Link>}
      {!canManage && <p className="muted">Puedes consultar los valores, asignar planes existentes y generar cobros. El profesor responsable configura precios, convenios y pagos en línea.</p>}

      {!data.configured && canManage ? (
        <form className="card stack" onSubmit={onCreateGeneral}>
          <h3>¿Cuánto cuesta la mensualidad?</h3>
          <p className="muted">
            El precio que paga la mayoría. Después puedes sumar otros planes (por ejemplo, dos veces por
            semana o familiar) y convenios.
          </p>
          <label className="fieldLabel">
            Mensualidad general (CLP)
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={generalAmount}
              onChange={e => setGeneralAmount(e.target.value)}
              placeholder="Ej. 30000"
              required
            />
          </label>
          <button className="button" type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar mensualidad'}
          </button>
        </form>
      ) : null}

      {data.configured ? (
        <section className="stack">
          <div className="cashMovesHead">
            <h3>Planes y precios</h3>
            {canManage && <button className="button secondary small" type="button" onClick={() => setPlanForm(emptyPlan)}>
              + Plan
            </button>}
          </div>
          <ul className="cashMoves">
            {data.plans.map(plan => (
              <li key={plan.id} className="cashMove">
                <div className="cashMove-main">
                  <span className="cashMove-title">{plan.name}</span>
                  {plan.description ? <span className="muted cashMove-meta">{plan.description}</span> : null}
                </div>
                <div className="cashMove-side">
                  <span className="cashAmount">{formatClp(plan.amountCents)}</span>
                  {plan.isDefault ? <span className="pill pill-ready">General</span> : null}
                </div>
                {canManage && <div className="cashMove-actions">
                  <button
                    className="button secondary small"
                    type="button"
                    onClick={() =>
                      setPlanForm({
                        id: plan.id,
                        name: plan.name,
                        description: plan.description ?? '',
                        amount: String(plan.amountCents),
                        isDefault: plan.isDefault,
                      })
                    }
                  >
                    Editar
                  </button>
                  <button className="cashDelete" type="button" onClick={() => removePlan(plan)}>
                    Borrar
                  </button>
                </div>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.configured ? (
        <section className="stack">
          <div className="cashMovesHead">
            <h3>Convenios</h3>
            {canManage && <button
              className="button secondary small"
              type="button"
              onClick={() => setAgreementForm(emptyAgreement)}
            >
              + Convenio
            </button>}
          </div>
          {data.agreements.length ? (
            <ul className="cashMoves">
              {data.agreements.map(agreement => (
                <li key={agreement.id} className="cashMove">
                  <div className="cashMove-main">
                    <span className="cashMove-title">{agreement.name}</span>
                    {agreement.description ? (
                      <span className="muted cashMove-meta">{agreement.description}</span>
                    ) : null}
                  </div>
                  <div className="cashMove-side">
                    <span className="pill">{agreement.label}</span>
                  </div>
                  {canManage && <div className="cashMove-actions">
                    <button
                      className="button secondary small"
                      type="button"
                      onClick={() =>
                        setAgreementForm({
                          id: agreement.id,
                          name: agreement.name,
                          description: agreement.description ?? '',
                          mode: agreement.mode,
                          value: String(agreement.value),
                        })
                      }
                    >
                      Editar
                    </button>
                    <button className="cashDelete" type="button" onClick={() => removeAgreement(agreement)}>
                      Borrar
                    </button>
                  </div>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              Hermanos, becas o acuerdos con una empresa o institución. Un convenio puede ser un descuento
              sobre el plan o un precio fijo.
            </p>
          )}
        </section>
      ) : null}

      {data.configured ? (
        <section className="card stack">
          <h3>Cobro de cada mes</h3>
          <div className="formGrid">
            <label className="fieldLabel">
              Día de pago
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                value={dueDay}
                onChange={e => setDueDay(e.target.value)}
                onBlur={saveDueDay}
                readOnly={!canManage}
              />
            </label>
          </div>
          <label className="fieldLabel consentGuardian">
            <input
              type="checkbox"
              checked={data.settings.autoDues}
              onChange={e => toggleAuto(e.target.checked)}
              disabled={saving || !canManage}
            />
            <span>Registrar automáticamente las mensualidades en la Caja el día 1 de cada mes</span>
          </label>
          {data.settings.autoDues && data.settings.duesFrom && !autoStarted ? (
            <p className="muted">Empieza en {monthLabel(data.settings.duesFrom)}.</p>
          ) : null}
          <p className="muted">
            {monthLabel(data.period).replace(/^./, c => c.toUpperCase())}: {pendingThisMonth} por cobrar ·{' '}
            {paidThisMonth} pagadas
            {withoutDue ? ` · ${withoutDue} sin anotar` : ''}. Las marcas como pagadas en la{' '}
            <Link to={`/dojos/${dojoId}/finance`}>Caja</Link>.
          </p>
          {withoutDue ? (
            <button className="button secondary" type="button" onClick={createThisMonth} disabled={saving}>
              Generar cobros de {data.periodLabel}
            </button>
          ) : null}
        </section>
      ) : null}

      {dojoId && data ? <FamilyPaymentManager dojoId={dojoId} agreements={data.agreements} /> : null}
      {dojoId && canManage ? <><OnlineFeesCard dojoId={dojoId} /><PaymentReconciliation dojoId={dojoId} /><PaymentFinanceReport dojoId={dojoId} /></> : null}

      {data.configured && data.students.length ? (
        <section className="stack">
          <div className="cashMovesHead">
            <h3>Alumnos</h3>
          </div>
          <ul className="cashMoves">
            {data.students.map(student => (
              <li key={student.userId} className="cashMove">
                <div className="cashMove-main">
                  <span className="cashMove-title">{student.name}</span>
                </div>
                <div className="cashMove-side">
                  <span className="cashAmount">
                    {student.amountCents == null ? '—' : formatClp(student.amountCents)}
                  </span>
                  {student.amountCents === 0 ? <span className="pill">Sin cobro</span> : null}
                </div>
                <div className="cashMove-actions feeSelects">
                  <select
                    className="input"
                    aria-label={`Plan de ${student.name}`}
                    value={student.planId ?? ''}
                    onChange={e => assign(student.userId, { planId: e.target.value || null })}
                    disabled={saving}
                  >
                    <option value="">{general ? `${general.name} (${formatClp(general.amountCents)})` : 'General'}</option>
                    {data.plans
                      .filter(p => !p.isDefault)
                      .map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatClp(p.amountCents)})
                        </option>
                      ))}
                  </select>
                  <select
                    className="input"
                    aria-label={`Convenio de ${student.name}`}
                    value={student.agreementId ?? ''}
                    onChange={e => assign(student.userId, { agreementId: e.target.value || null })}
                    disabled={saving}
                  >
                    <option value="">Sin convenio</option>
                    {data.agreements.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.label})
                      </option>
                    ))}
                  </select>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {planForm ? (
        <Sheet title={planForm.id ? 'Editar plan' : 'Nuevo plan'} onClose={() => setPlanForm(null)}>
          <form className="stack" onSubmit={e => void onSavePlan(e)}>
            <label className="fieldLabel">
              Nombre
              <input
                className="input"
                value={planForm.name}
                onChange={e => setPlanForm({ ...planForm, name: e.target.value })}
                maxLength={60}
                required
                placeholder="Ej. 2 veces por semana"
              />
            </label>
            <label className="fieldLabel">
              Precio al mes (CLP)
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={planForm.amount}
                onChange={e => setPlanForm({ ...planForm, amount: e.target.value })}
                required
              />
            </label>
            <label className="fieldLabel">
              Detalle (opcional)
              <input
                className="input"
                value={planForm.description}
                onChange={e => setPlanForm({ ...planForm, description: e.target.value })}
                maxLength={200}
                placeholder="Ej. Martes y jueves, niños"
              />
            </label>
            {!data.plans.find(p => p.id === planForm.id)?.isDefault ? (
              <label className="fieldLabel consentGuardian">
                <input
                  type="checkbox"
                  checked={planForm.isDefault}
                  onChange={e => setPlanForm({ ...planForm, isDefault: e.target.checked })}
                />
                <span>Es la mensualidad general</span>
              </label>
            ) : null}
            {error ? <div className="alert error">{error}</div> : null}
            <button className="button" type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar plan'}
            </button>
          </form>
        </Sheet>
      ) : null}

      {agreementForm ? (
        <Sheet
          title={agreementForm.id ? 'Editar convenio' : 'Nuevo convenio'}
          onClose={() => setAgreementForm(null)}
        >
          <form className="stack" onSubmit={e => void onSaveAgreement(e)}>
            <label className="fieldLabel">
              Nombre
              <input
                className="input"
                value={agreementForm.name}
                onChange={e => setAgreementForm({ ...agreementForm, name: e.target.value })}
                maxLength={60}
                required
                placeholder="Ej. Hermanos, Beca, Convenio municipal"
              />
            </label>
            <div className="segmented" role="group" aria-label="Tipo de convenio">
              {MODES.map(mode => (
                <button
                  key={mode.id}
                  type="button"
                  className={agreementForm.mode === mode.id ? 'is-active' : undefined}
                  aria-pressed={agreementForm.mode === mode.id}
                  onClick={() => setAgreementForm({ ...agreementForm, mode: mode.id })}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <label className="fieldLabel">
              {activeMode.field}
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={agreementForm.mode === 'FIXED_PRICE' ? 0 : 1}
                max={agreementForm.mode === 'PERCENT_OFF' ? 100 : undefined}
                step={1}
                value={agreementForm.value}
                onChange={e => setAgreementForm({ ...agreementForm, value: e.target.value })}
                required
              />
            </label>
            <label className="fieldLabel">
              Detalle (opcional)
              <input
                className="input"
                value={agreementForm.description}
                onChange={e => setAgreementForm({ ...agreementForm, description: e.target.value })}
                maxLength={200}
                placeholder="Ej. Desde el segundo hermano"
              />
            </label>
            {error ? <div className="alert error">{error}</div> : null}
            <button className="button" type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar convenio'}
            </button>
          </form>
        </Sheet>
      ) : null}
    </div>
  )
}
