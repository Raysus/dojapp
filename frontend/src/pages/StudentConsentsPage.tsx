import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import ConsentChoiceList from '../components/consents/ConsentChoiceList'
import EmptyState from '../components/ui/EmptyState'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { IconDojo } from '../components/icons'
import { apiErrorMessage } from '../utils/apiError'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { CONSENT_CATALOG, CONSENTS_UPDATED } from '../legal/consents'
import {
  getMyConsents,
  saveMyConsents,
  type MyConsentBlock,
} from '../services/consents.service'
import {
  changedDecisions,
  initialSelection,
  type ConsentSelection,
} from '../utils/consents'

type BlockForm = {
  selection: ConsentSelection
  saving: boolean
  error: string | null
  success: string | null
}

function formFor(block: MyConsentBlock): BlockForm {
  return {
    selection: initialSelection(block.consents),
    saving: false,
    error: null,
    success: null,
  }
}

export default function StudentConsentsPage() {
  const [blocks, setBlocks] = useState<MyConsentBlock[]>([])
  const [forms, setForms] = useState<Record<string, BlockForm>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    getMyConsents()
      .then(data => {
        if (!mounted) return
        setBlocks(data)
        setForms(Object.fromEntries(data.map(b => [b.dojoId, formFor(b)])))
      })
      .catch(err => {
        if (mounted) setError(getNetworkErrorMessage(err) ?? 'No se pudieron cargar tus autorizaciones.')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  const patch = (dojoId: string, next: Partial<BlockForm>) =>
    setForms(prev => ({ ...prev, [dojoId]: { ...prev[dojoId], ...next } }))

  const onSubmit = async (e: FormEvent, block: MyConsentBlock) => {
    e.preventDefault()
    if (block.requiresGuardian) return
    const form = forms[block.dojoId]
    const decisions = changedDecisions(block.consents, form.selection)
    if (!decisions.length) {
      patch(block.dojoId, { error: null, success: 'No hay cambios que guardar.' })
      return
    }
    patch(block.dojoId, { saving: true, error: null, success: null })
    try {
      const updated = await saveMyConsents({
        dojoId: block.dojoId,
        decisions,

      })
      if (updated) {
        setBlocks(prev => prev.map(b => (b.dojoId === updated.dojoId ? updated : b)))
        patch(block.dojoId, {
          ...formFor(updated),
          success: 'Respuestas guardadas. Puedes cambiarlas cuando quieras.',
        })
      } else {
        patch(block.dojoId, { saving: false })
      }
    } catch (err) {
      patch(block.dojoId, {
        saving: false,
        error: apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudieron guardar tus respuestas.',
      })
    }
  }

  if (loading) return <LoadingCard message="Cargando autorizaciones…" />

  return (
    <div className="stack">
      <PageHeader
        title="Autorizaciones"
        subtitle="Participación y lesiones son obligatorias para participar. Fotografía y uso de imagen es opcional y modificable en cualquier momento."
        back={{ to: '/student/gestiones', label: 'Gestiones' }}
      />

      {error ? <div className="alert error">{error}</div> : null}

      <div className="card muted" style={{ fontSize: 14 }}>
        Si el alumno es <strong>menor de 18 años</strong>, debe responder su padre, madre o
        tutor/a. Se guarda tanto si aceptas como si no aceptas, con la fecha. Textos vigentes
        desde el {CONSENTS_UPDATED} ·{' '}
        <Link className="link" to="/autorizaciones">
          ver todos los textos
        </Link>
        .
      </div>

      {!blocks.length && !error ? (
        <EmptyState
          icon={<IconDojo />}
          title="Sin escuela asignada"
          description="Cuando tu profesor te agregue a una escuela, aquí podrás responder sus autorizaciones."
        />
      ) : null}

      {blocks.map(block => {
        const form = forms[block.dojoId]
        if (!form) return null
        const answered = CONSENT_CATALOG.filter(def => form.selection[def.kind] !== undefined).length
        const changes = changedDecisions(block.consents, form.selection).length
        return (
          <form
            key={block.dojoId}
            className="card stack"
            onSubmit={e => void onSubmit(e, block)}
          >
            <div className="dojo-cardHeader">
              <h2 style={{ margin: 0 }}>{block.dojoName}</h2>
              {block.pendingCount ? (
                <span className="pill pill-consent-PENDING">
                  {block.pendingCount} por responder
                </span>
              ) : (
                <span className="pill pill-consent-GRANTED">{block.participation === 'SUSPENDED' ? 'Participación suspendida' : 'Al día'}</span>
              )}
            </div>

            {block.requiresGuardian && <p className="alert">Tu apoderado responde desde su cuenta en Mi familia → Gestiones → Autorizaciones.</p>}
            <ConsentChoiceList
              idPrefix={block.dojoId}
              current={block.consents}
              selection={form.selection}
              onChange={(kind, granted) =>
                patch(block.dojoId, {
                  selection: { ...form.selection, [kind]: granted },
                  success: null,
                })
              }
              disabled={form.saving}
              readOnly={block.requiresGuardian}
            />

            {!block.requiresGuardian && <p className="muted">Respondes a tu nombre. Retirar una autorización obligatoria suspende la participación en el dojo.</p>}

            {form.error ? <div className="alert error">{form.error}</div> : null}
            {form.success ? <div className="alert success">{form.success}</div> : null}

            <div className="consentSaveBar">
              <span className="muted">
                {answered} de {CONSENT_CATALOG.length} respondidas
              </span>
              {!block.requiresGuardian && <button className="button" type="submit" disabled={form.saving || !changes}>
                {form.saving ? 'Guardando…' : 'Guardar respuestas'}
              </button>}
            </div>
          </form>
        )
      })}
    </div>
  )
}
