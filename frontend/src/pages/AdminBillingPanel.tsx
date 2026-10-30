import { useSelectionReset } from '../hooks/useSelectionReset';
import PaymentFinanceReport from '../components/PaymentFinanceReport'
import { useEffect, useState } from 'react'
import { formatPlanPrice } from '../brand'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import {
  assignDojoPlan,
  listAdminBillingDojos,
  listAdminBillingInquiries,
  listAdminDemoLeads,
  listAdminPlans,
  type AdminDemoLead,
  type AdminDojoBilling,
  type PublicBillingPlan,
} from '../services/billing.service'

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })

export default function AdminBillingPanel() {
  const [dojos, setDojos] = useState<AdminDojoBilling[]>([])
  const [plans, setPlans] = useState<PublicBillingPlan[]>([])
  const [inquiries, setInquiries] = useState<Awaited<ReturnType<typeof listAdminBillingInquiries>>>([])
  const [demoLeads, setDemoLeads] = useState<AdminDemoLead[]>([])
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

  const load = async () => {

    try {
      const [d, p, i, leads] = await Promise.all([
        listAdminBillingDojos(),
        listAdminPlans(),
        listAdminBillingInquiries(),
        listAdminDemoLeads(),
      ])
      setDojos(d)
      setPlans(p)
      setInquiries(i)
      setDemoLeads(leads)
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar facturación.')
    }
  }

  useSelectionReset([], () => {
    setError(null);
  });
  useEffect(() => {
    void Promise.resolve().then(load)
  }, [])

  const onAssign = async (dojoId: string, planId: string) => {
    setSavingId(dojoId)
    setError(null)
    try {
      await assignDojoPlan(dojoId, planId)
      await load()
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No se pudo cambiar el plan.')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <section className="stack">
      <PaymentFinanceReport />
      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="card">
        <h2>Planes publicados</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          Mismo criterio: todas las funciones; el precio sigue el tamaño de la lista.
        </p>
        <div className="tableWrap" style={{ marginTop: 14 }}>
          <table className="dataTable">
            <thead>
              <tr>
                <th>Plan</th>
                <th>Cupo</th>
                <th>Precio / mes</th>
              </tr>
            </thead>
            <tbody>
              {plans.map(plan => (
                <tr key={plan.slug}>
                  <td data-label="Plan">{plan.name}</td>
                  <td data-label="Cupo">{plan.maxActiveStudents ?? 'A medida'}</td>
                  <td data-label="Precio / mes">{formatPlanPrice(plan.priceCents, plan.requiresQuote)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Suscripciones por escuela</h2>
        <div className="tableWrap" style={{ marginTop: 14 }}>
          <table className="dataTable">
            <thead>
              <tr>
                <th>Escuela</th>
                <th>Alumnos</th>
                <th>Plan</th>
              </tr>
            </thead>
            <tbody>
              {dojos.map(dojo => {
                const currentId = dojo.subscription?.plan.id ?? ''
                return (
                  <tr key={dojo.id}>
                    <td data-label="Escuela">
                      {dojo.name}
                      <div className="muted">{dojo.style?.name}</div>
                    </td>
                    <td data-label="Alumnos">
                      {dojo._count.memberships}
                      {dojo.subscription?.plan.maxActiveStudents != null
                        ? ` / ${dojo.subscription.plan.maxActiveStudents}`
                        : ''}
                    </td>
                    <td data-label="Plan">
                      <select
                        className="input"
                        value={currentId}
                        disabled={savingId === dojo.id || plans.every(p => !p.id)}
                        onChange={e => void onAssign(dojo.id, e.target.value)}
                      >
                        {plans.map(plan => (
                          <option key={plan.slug} value={plan.id ?? ''}>
                            {plan.name}
                          </option>
                        ))}
                      </select>
                      {dojo.subscription?.provider === 'MERCADOPAGO' ? (
                        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                          {dojo.subscription.endsAt
                            ? `Mercado Pago · cancelado, termina el ${new Date(dojo.subscription.endsAt).toLocaleDateString('es-CL')}`
                            : dojo.subscription.status === 'PAST_DUE'
                              ? 'Mercado Pago · cobro rechazado'
                              : 'Mercado Pago · pago automático'}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Solicitudes</h2>
        {inquiries.length === 0 ? (
          <p className="muted" style={{ marginTop: 12 }}>
            Nadie ha pedido un plan todavía.
          </p>
        ) : (
          <ul className="content-list" style={{ marginTop: 12 }}>
            {inquiries.map(row => (
              <li key={row.id}>
                <div className="content-listItemTitle">
                  {row.dojoName} · {row.planSlug}
                </div>
                <div className="content-listItemMeta">
                  {row.name} · {row.email}
                  {row.style ? ` · ${row.style}` : ''}
                </div>
                {row.message ? <p className="muted">{row.message}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <h2>Visitas a la demo</h2>
        <p className="muted" style={{ marginTop: 6 }}>
          Contacta solo a quienes autorizaron recibir correos. Los registros se eliminan automáticamente tras 12 meses sin nuevas visitas.
        </p>
        {demoLeads.length === 0 ? (
          <p className="muted" style={{ marginTop: 12 }}>
            Aún no hay visitas registradas a la escuela de ejemplo.
          </p>
        ) : (
          <div className="tableWrap" style={{ marginTop: 14 }}>
            <table className="dataTable">
              <thead>
                <tr>
                  <th>Persona</th>
                  <th>Escuela</th>
                  <th>Visitas</th>
                  <th>Última</th>
                  <th>Acepta correos</th>
                </tr>
              </thead>
              <tbody>
                {demoLeads.map(lead => (
                  <tr key={lead.id}>
                    <td data-label="Persona">
                      {lead.name}
                      <div className="muted">{lead.email}</div>
                    </td>
                    <td data-label="Escuela">{lead.dojoName ?? '—'}</td>
                    <td data-label="Visitas">{lead.visits}</td>
                    <td data-label="Última visita">
                      {formatDate(lead.lastVisitAt)}
                      <div className="muted">como {lead.lastRole}</div>
                    </td>
                    <td data-label="Acepta correos">{lead.contactOk ? 'Sí' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
