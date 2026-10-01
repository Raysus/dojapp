import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import ConsentChoiceList from '../components/consents/ConsentChoiceList'
import EmptyState from '../components/ui/EmptyState'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { IconDojo } from '../components/icons'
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
  asGuardian: boolean
  signerName: string
  saving: boolean
  error: string | null
  success: string | null
}

function formFor(block: MyConsentBlock): BlockForm {
  const guardian = block.consents.find(c => c.signerIsGuardian && c.signerName)
  return {
    selection: initialSelection(block.consents),
    asGuardian: !!guardian,
    signerName: guardian?.signerName ?? '',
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
    const form = forms[block.dojoId]
    const decisions = changedDecisions(block.consents, form.selection)
    if (!decisions.length) {
      patch(block.dojoId, { error: null, success: 'No hay cambios que guardar.' })
      return
    }
    if (form.asGuardian && !form.signerName.trim()) {
      patch(block.dojoId, { error: 'Escribe el nombre del tutor/a que responde.', success: null })
      return
    }

    patch(block.dojoId, { saving: true, error: null, success: null })
    try {
      const updated = await saveMyConsents({
        dojoId: block.dojoId,
        decisions,
        signerIsGuardian: form.asGuardian,
        signerName: form.asGuardian ? form.signerName.trim() : undefined,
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
        error: getNetworkErrorMessage(err) ?? 'No se pudieron guardar tus respuestas.',
      })
    }
  }

  if (loading) return <LoadingCard message="Cargando autorizaciones…" />

  return (
    <div className="stack">
      <PageHeader
        title="Autorizaciones"
        subtitle="Uso de imagen, avisos y otras autorizaciones para tu escuela. Todas son voluntarias y puedes cambiarlas cuando quieras."
        back={{ to: '/student', label: 'Inicio' }}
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
                <span className="pill pill-consent-GRANTED">Al día</span>
              )}
            </div>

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
            />

            <label className="fieldLabel consentGuardian">
              <input
                type="checkbox"
                checked={form.asGuardian}
                onChange={e => patch(block.dojoId, { asGuardian: e.target.checked })}
                disabled={form.saving}
              />
              <span>Respondo como padre, madre o tutor/a del alumno</span>
            </label>
            {form.asGuardian ? (
              <label className="fieldLabel">
                Nombre del tutor/a
                <input
                  className="input"
                  value={form.signerName}
                  onChange={e => patch(block.dojoId, { signerName: e.target.value })}
                  maxLength={120}
                  required
                  autoComplete="name"
                />
              </label>
            ) : null}

            {form.error ? <div className="alert error">{form.error}</div> : null}
            {form.success ? <div className="alert success">{form.success}</div> : null}

            <div className="consentSaveBar">
              <span className="muted">
                {answered} de {CONSENT_CATALOG.length} respondidas
              </span>
              <button className="button" type="submit" disabled={form.saving || !changes}>
                {form.saving ? 'Guardando…' : 'Guardar respuestas'}
              </button>
            </div>
          </form>
        )
      })}
    </div>
  )
}
