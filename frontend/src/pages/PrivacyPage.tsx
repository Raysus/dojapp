import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { APP_NAME } from '../brand'
import { LEGAL, PRIVACY_RIGHTS } from '../legal/constants'
import { submitPrivacyRequest } from '../services/privacy.service'
import PublicShell from '../components/PublicShell'

export default function PrivacyPage() {
  useDocumentTitle()
  const [kind, setKind] = useState(PRIVACY_RIGHTS[0].id)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [detail, setDetail] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSending(true)
    setError(null)
    try {
      await submitPrivacyRequest({
        kind,
        name: name.trim(),
        email: email.trim(),
        detail: detail.trim() || undefined,
      })
      setSent(true)
      setName('')
      setEmail('')
      setDetail('')
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No se pudo enviar la solicitud.')
    } finally {
      setSending(false)
    }
  }

  return (
    <PublicShell current="privacy">
      <section className="publicHero">
        <p className="kicker">Legal · Chile</p>
        <h1>Privacidad</h1>
        <p>
          Cómo {APP_NAME} trata datos personales conforme a la {LEGAL.laws}. Actualizado:{' '}
          {LEGAL.updatedAt}.
        </p>
      </section>

      <article className="card stack privacyDoc">
        <h3>1. Responsable del tratamiento</h3>
        <p>
          <strong>{LEGAL.platformController}</strong> es responsable del tratamiento de los datos de
          cuentas de la plataforma, solicitudes de plan, visitas a la escuela de ejemplo, pedidos
          asociados a la app y registros técnicos de sesión.
        </p>
        <p>
          La <strong>escuela u organización</strong> que usa {APP_NAME} es responsable del tratamiento
          de los datos de sus alumnos y profesores (asistencia, grados, contenidos, caja y eventos)
          que carga en el sistema. En ese caso, el operador de {APP_NAME} actúa como encargado
          técnico del tratamiento bajo instrucción de la escuela.
        </p>
        <p>
          Contacto de privacidad:{' '}
          <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>. País: {LEGAL.country}.
          Identificación del responsable de la plataforma: {LEGAL.controllerName} (
          {LEGAL.controllerKind}), RUT {LEGAL.controllerRut}.
        </p>
        <p>
          Profesores e instructores: el{' '}
          <Link to="/acuerdo-dojo">acuerdo escuela ↔ encargado</Link> se acepta al usar la gestión
          de la escuela (registro electrónico de aceptación).
        </p>

        <h3>2. Datos que tratamos</h3>
        <ul>
          <li>Cuenta: nombre, correo, rol y contraseña (almacenada con hash irreversible).</li>
          <li>
            RUT del alumno: lo registra la escuela al inscribirlo. Sirve para identificar a la
            persona y no duplicar su cuenta entre escuelas, y para inscripciones a exámenes, torneos
            o federación y cobros de la escuela. Lo ven el propio titular y el staff de las escuelas
            donde está inscrito.
          </li>
          <li>
            Verificación en dos pasos, si la activas: la clave de tu app de autenticación (guardada
            cifrada) y tus códigos de recuperación (guardados solo como hash).
          </li>
          <li>Membresías a escuelas, grados, progreso de contenidos y llamados a examen.</li>
          <li>Asistencia registrada por el staff de la escuela.</li>
          <li>Eventos de la escuela publicados por el staff.</li>
          <li>Caja de la escuela (ingresos, gastos, vencimientos) ingresada por el profesor.</li>
          <li>Pedidos de tienda (si aplica): correo del comprador y detalle del pedido.</li>
          <li>Solicitudes de plan: nombre, escuela, correo, estilo y mensaje.</li>
          <li>
            Creación de una escuela: nombre y correo del sensei, contraseña (guardada solo como hash),
            nombre y arte marcial de la escuela, plan elegido, y la fecha y versión de los términos y del
            acuerdo con la escuela que aceptó.
          </li>
          <li>
            Pago del plan con Mercado Pago (si la escuela paga en línea): el correo de la cuenta de
            Mercado Pago que indica el profesor, el plan, y el monto, la fecha y el resultado de cada
            cobro. Los datos de la tarjeta se ingresan directamente en Mercado Pago; Dojirapp no los
            ve ni los guarda.
          </li>
          <li>
            Pago de mensualidades en línea (si la escuela conectó Mercado Pago): qué mensualidad se
            pagó, quién inició el pago, el monto y su resultado, y el acceso a la cuenta de Mercado
            Pago de la escuela (guardado cifrado). Tampoco vemos datos de tarjeta.
          </li>
          <li>
            Visitas a la escuela de ejemplo (demo): nombre, correo, escuela (opcional), con qué rol
            entraste, cuántas veces y la fecha de la última visita. Solo te escribimos si marcaste
            que aceptas recibir correos; puedes retirar ese permiso cuando quieras.
          </li>
          <li>
            Solicitudes de clase de prueba (si la escuela publica su página): nombre, correo o
            teléfono, edad, si la clase es para un hijo o hija, horario preferido y mensaje. Las ve
            solo el profesor de esa escuela, para responder. No se publican ni se usan para
            publicidad.
          </li>
          <li>Tokens de sesión (access/refresh) y registros técnicos necesarios para seguridad.</li>
          <li>
            Registro de accesos al sitio: dirección IP, fecha y hora, página visitada, navegador y
            país aproximado. Los enlaces con códigos de un solo uso (por ejemplo, restablecer
            contraseña) se guardan sin el código.
          </li>
          <li>Solicitudes de ejercicio de derechos (ARCO+).</li>
          <li>
            Autorizaciones del alumno (uso de imagen, avisos, torneos, declaración de riesgos):
            respuesta, fecha, versión del texto y, si aplica, nombre del tutor/a. Ver{' '}
            <Link to="/autorizaciones">autorizaciones</Link>.
          </li>
          <li>
            Mensualidad (si la escuela la usa): plan, convenio, monto de cada mes y si está pagada.
            Dojirapp no procesa pagos ni guarda datos de tarjetas.
          </li>
          <li>
            Ficha de salud y emergencia (opcional): contacto de emergencia y lo que la escuela
            necesita saber para entrenar con seguridad, como una lesión o un inhalador.
          </li>
        </ul>
        <p>
          La ficha de salud es un dato sensible. No es obligatoria y la escuela solo debe llenarla
          con la autorización del alumno o de su apoderado, que se da en la{' '}
          <Link to="/autorizaciones">declaración de riesgos</Link>. La ven solo el profesor y los
          instructores de esa escuela, también en la lista del tatami (guardada en el teléfono para
          funcionar sin señal). Si el alumno se traslada a otra escuela de su organización, la ficha
          lo acompaña. Se puede pedir verla, corregirla o borrarla en cualquier momento.
        </p>

        <h3>3. Finalidades y bases de licitud</h3>
        <ul>
          <li>
            <strong>Ejecución del servicio / relación contractual</strong> con la escuela o usuario:
            creación de la escuela, login, lista, asistencia, material, examen, caja y cupos del plan.
          </li>
          <li>
            <strong>Consentimiento</strong>: formularios de solicitud de plan, clase de prueba,
            acceso a la escuela de ejemplo y ejercicio de derechos; correos comerciales solo a quien
            los acepta aparte; cookies o analítica no esencial si se habilitan.
          </li>
          <li>
            <strong>Interés legítimo / seguridad</strong>: prevención de abuso, auditoría mínima y
            continuidad del servicio, sin menoscabar derechos del titular.
          </li>
          <li>
            <strong>Obligación legal</strong>: cuando una autoridad competente lo exija conforme a
            la ley chilena.
          </li>
        </ul>

        <h3>4. Menores de edad</h3>
        <p>
          {APP_NAME} puede usarse con alumnos menores. La escuela debe contar con la autorización del
          padre, madre o tutor legal antes de crear la cuenta o cargar datos del menor. No dirigimos
          marketing a niños.
        </p>

        <h3>5. Encargados y transferencias</h3>
        <p>
          Los datos se alojan en infraestructura del operador (servidor en Chile u otro proveedor
          contratado). Si se usan servicios de apoyo (correo, respaldo, analítica), se les exige
          confidencialidad y medidas de seguridad. Transferencias internacionales solo con
          salvaguardas adecuadas según la ley vigente.
        </p>
        <p>
          Encargados actuales: {LEGAL.subProcessors}. Resend (Estados Unidos) recibe solo el nombre
          y el correo del destinatario para enviar invitaciones y enlaces de contraseña; no se usa
          para publicidad.
        </p>
        <p>
          Cada semana se genera una copia de respaldo de la base de datos, cifrada con AES-256 antes
          de salir del servidor. Esa copia se guarda en el servidor y se envía (por Resend) al correo
          del operador, alojado en Google (Estados Unidos). Sin la clave, que conserva solo el
          operador, ni Resend ni Google pueden leer su contenido.
        </p>
        <p>
          Cloudflare (Estados Unidos) está delante del sitio para cifrar la conexión y bloquear
          ataques; por eso ve la dirección IP y las páginas que visitas, y no instala cookies.
        </p>
        <p>
          Cuando una escuela paga su plan en línea, Mercado Pago procesa el cobro. Recibe el correo
          que indica el profesor, el nombre del plan y el monto, y trata los datos de pago según su
          propia política de privacidad.
        </p>
        <p>
          Cuando un alumno o apoderado paga una mensualidad en línea, Mercado Pago recibe el correo de
          quien paga, el nombre del alumno, el mes, la escuela y el monto, y procesa el pago por cuenta
          de la escuela.
        </p>

        <h3>6. Conservación</h3>
        <ul>
          <li>Cuentas activas: mientras dure el servicio; tras baja, hasta {LEGAL.retentionAccountMonths} meses salvo obligación legal.</li>
          <li>Solicitudes de plan y derechos: hasta {LEGAL.retentionLeadMonths} meses.</li>
          <li>
            Historial de pagos del plan: mientras la escuela use el servicio y hasta{' '}
            {LEGAL.retentionAccountMonths} meses después.
          </li>
          <li>
            Pagos de mensualidades en línea: mientras exista la mensualidad en la Caja de la escuela.
            El acceso a Mercado Pago se borra cuando la escuela lo desconecta.
          </li>
          <li>
            Visitas a la escuela de ejemplo: {LEGAL.retentionDemoLeadMonths} meses desde la última
            visita, con borrado automático.
          </li>
          <li>Solicitudes de clase de prueba: 6 meses, con borrado automático. La escuela puede borrarlas antes.</li>
          <li>Registro de accesos al sitio (IP): {LEGAL.retentionAccessLogDays} días, con borrado automático.</li>
          <li>Otros registros técnicos de seguridad: hasta {LEGAL.retentionLogMonths} meses.</li>
          <li>
            Copias de respaldo cifradas: {LEGAL.retentionBackupServerDays} días en el servidor y hasta{' '}
            {LEGAL.retentionBackupMailMonths} meses en el correo del operador.
          </li>
        </ul>
        <p>Pasado el plazo, se eliminan o anonimizan en la medida técnica razonable.</p>

        <h3>7. Seguridad</h3>
        <p>
          Contraseñas con hash, verificación en dos pasos opcional para cada cuenta, control de
          acceso por roles, límite de intentos de inicio de sesión, tokens revocables, respaldos
          semanales cifrados y endurecimiento del servidor (HTTPS, cabeceras de seguridad, acceso
          solo a través de Cloudflare, administración solo con llave SSH, actualizaciones de
          seguridad automáticas y aviso si el sitio deja de responder). Ningún sistema es 100 %
          invulnerable; ante un incidente relevante avisaremos según la ley.
        </p>

        <h3>8. Cookies</h3>
        <p>
          Usamos almacenamiento local / sesión necesarios para autenticación y preferencias
          esenciales. No cargamos analítica de terceros en {APP_NAME} por defecto. Detalle en{' '}
          <Link to="/cookies">Cookies</Link>.
        </p>

        <h3>9. Tus derechos (ARCO+)</h3>
        <p>
          Puedes solicitar acceso, rectificación, cancelación, oposición, portabilidad y limitación
          del tratamiento. Responderemos en un plazo máximo de {LEGAL.responseDays} días corridos
          desde la solicitud válida. También puedes escribir a{' '}
          <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>. Si no quedas conforme,
          puedes reclamar ante la {LEGAL.agency} cuando se encuentre operativa, o ante los
          tribunales competentes.
        </p>

        <h3 id="derechos">10. Ejercer tus derechos aquí</h3>
        {sent ? (
          <p className="pill pill-ready" role="status">
            Solicitud recibida. Te contactaremos al correo indicado.
          </p>
        ) : (
          <form className="form" onSubmit={e => void onSubmit(e)}>
            {error ? (
              <div className="alert error" role="alert">
                {error}
              </div>
            ) : null}
            <label className="fieldLabel">
              Tipo de solicitud
              <select className="input" value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
                {PRIVACY_RIGHTS.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="fieldLabel">
              Nombre
              <input className="input" value={name} onChange={e => setName(e.target.value)} required minLength={2} />
            </label>
            <label className="fieldLabel">
              Correo
              <input
                className="input"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
            </label>
            <label className="fieldLabel">
              Detalle (opcional)
              <textarea
                className="input"
                rows={3}
                value={detail}
                onChange={e => setDetail(e.target.value)}
                placeholder="Cuenta, escuela u otra información que nos ayude a ubicarte"
              />
            </label>
            <p className="muted" style={{ fontSize: '0.9rem' }}>
              Al enviar, aceptas que tratemos estos datos solo para gestionar tu solicitud, según
              esta política.
            </p>
            <button className="button" type="submit" disabled={sending}>
              {sending ? 'Enviando…' : 'Enviar solicitud'}
            </button>
          </form>
        )}

        <p className="muted">
          También revisa los <Link to="/terminos">Términos de uso</Link>.{' '}
          <Link to="/">Volver al inicio</Link>
        </p>
      </article>
    </PublicShell>
  )
}
