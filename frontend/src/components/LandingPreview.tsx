import { useId, useState } from 'react'
import { DemoButton } from './DemoAccess'
import { getSchoolTools, matchesSchoolTool, normalizeToolSearch, SCHOOL_TOOL_GROUPS } from '../platform/schoolTools'
import type { SchoolToolGroupId } from '../platform/schoolTools'

const PROFILES = [ ['profesor', 'Profesor'], ['alumno', 'Alumno'], ['apoderado', 'Apoderado'] ] as const
const TEACHER_AREAS = [ ['inicio', 'Inicio'], ['clases', 'Clases'], ['alumnos', 'Alumnos'], ['finanzas', 'Finanzas'], ['mas', 'Más'] ] as const
const FAMILY_AREAS = [ ['inicio', 'Inicio'], ['clases', 'Clases'], ['progreso', 'Progreso'], ['gestiones', 'Gestiones'] ] as const
type Profile = typeof PROFILES[number][0]
type Area = typeof TEACHER_AREAS[number][0] | typeof FAMILY_AREAS[number][0]
const EXAMPLE_TOOLS = getSchoolTools('ejemplo', true)

function AttendanceExample() {
  const [present, setPresent] = useState(false)
  return <>
    <p className="landingPreview-eyebrow">CLASE INFANTIL · 18:00</p>
    <h2>Pasa lista en tu próxima clase.</h2>
    <p>Marca a Martín como presente y comprueba cómo se actualiza la lista.</p>
    <div className="landingPreview-row"><span><strong>Martín Soto</strong><small>Alumno de ejemplo</small></span><button type="button" className={present ? 'is-done' : undefined} aria-pressed={present} onClick={() => setPresent(!present)}>{present ? '✓ Presente' : 'Marcar presente'}</button></div>
    <div className="landingPreview-metric"><strong>{present ? '8' : '7'}<span> / 10</span></strong><span>alumnos presentes</span></div>
    <p className="landingPreview-feedback" role="status">{present ? 'Asistencia marcada solo en este ejemplo.' : 'Prueba marcar la asistencia de Martín.'}</p>
    <p className="landingPreview-note">También puedes preparar las listas para usarlas sin señal y enviarlas al reconectarte.</p>
  </>
}

function StudentsExample() {
  const id = useId()
  const [search, setSearch] = useState('')
  const students = ['Camila Rojas', 'Martín Soto', 'Isidora Soto'].filter(name => normalizeToolSearch(name).includes(normalizeToolSearch(search)))
  return <>
    <p className="landingPreview-eyebrow">ALUMNOS · LISTADO DE EJEMPLO</p>
    <h2>Encuentra a cada alumno.</h2>
    <p>Busca por nombre y consulta su ficha, su asistencia y su avance.</p>
    <label className="landingPreview-field" htmlFor={id}>Buscar alumno<input id={id} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Prueba con Martín" maxLength={80} /></label>
    <div className="landingPreview-list" aria-label="Alumnos de ejemplo">{students.map(name => <div className="landingPreview-row" key={name}><strong>{name}</strong><span className="landingPreview-badge">Activo</span></div>)}</div>
    <p className="landingPreview-feedback" role="status">{students.length ? `${students.length} alumnos en este ejemplo.` : 'No hay coincidencias. Prueba con otro nombre.'}</p>
  </>
}

function FeesExample({ profile }: { profile: Profile }) {
  const [changed, setChanged] = useState(false)
  if (profile === 'alumno') return <>
    <div className="landingPreview-row"><span><strong>Mensualidad actual</strong><small>Camila Rojas · Alumna adulta</small></span><strong>$30.000</strong></div>
    <button type="button" className="landingPreview-primary" aria-expanded={changed} onClick={() => setChanged(!changed)}>{changed ? 'Cerrar detalle' : 'Ver detalle del saldo'}</button>
    {changed ? <div className="landingPreview-report"><strong>Una mensualidad pendiente</strong><p>Consulta el cobro, el vencimiento y las opciones habilitadas por tu escuela.</p></div> : null}
    <p className="landingPreview-note">Cuando el alumno es menor, los pagos los gestiona su apoderado responsable.</p>
  </>
  const isTeacher = profile === 'profesor'
  const amount = changed ? (isTeacher ? '$20.000' : '$0') : '$30.000'
  return <>
    <div className="landingPreview-row"><strong>Martín</strong><span>{amount}</span></div>
    <div className="landingPreview-row"><strong>Isidora</strong><span>{changed && !isTeacher ? '$0' : '$30.000'}</span></div>
    <div className="landingPreview-total"><span>Saldo familiar</span><strong>{changed ? (isTeacher ? '$50.000' : '$0') : '$60.000'}</strong></div>
    <button type="button" className="landingPreview-primary" onClick={() => setChanged(!changed)}>{changed ? 'Reiniciar ejemplo' : isTeacher ? 'Simular un abono de $10.000' : 'Simular un pago familiar'}</button>
    <p className="landingPreview-feedback" role="status">{changed ? 'El saldo cambió solo en este ejemplo. No se realizó ningún pago.' : 'Montos ficticios. Este botón no hace cobros ni registra pagos.'}</p>
  </>
}

function ToolsExample() {
  const id = useId()
  const [group, setGroup] = useState<SchoolToolGroupId>('ensenanza')
  const [search, setSearch] = useState('')
  const tools = EXAMPLE_TOOLS.filter(tool => search.trim() ? matchesSchoolTool(tool, search) : tool.group === group)
  return <>
    <p className="landingPreview-eyebrow">MÁS · HERRAMIENTAS AGRUPADAS</p>
    <h2>Cada herramienta, en su lugar.</h2>
    <p>Herramientas de gestión organizadas en seis categorías.</p>
    <label className="landingPreview-field" htmlFor={`${id}-search`}>Buscar herramienta<input id={`${id}-search`} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Prueba: encuestas o mantenimiento" maxLength={80} /></label>
    {!search.trim() ? <label className="landingPreview-field" htmlFor={`${id}-group`}>Categoría<select id={`${id}-group`} value={group} onChange={event => setGroup(event.target.value as SchoolToolGroupId)}>{SCHOOL_TOOL_GROUPS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label> : null}
    <ul className="landingPreview-toolResults">{tools.slice(0, 3).map(tool => <li key={tool.key}><strong>{tool.label}</strong><span>{tool.description}</span></li>)}</ul>
    <p className="landingPreview-feedback" role="status">{tools.length ? `${tools.length} herramientas${tools.length > 3 ? '; se muestran tres en esta vista de ejemplo' : ''}.` : 'No hay coincidencias. Prueba con otra palabra.'}</p>
  </>
}

function FamilyClassesExample({ name }: { name: string }) {
  const [material, setMaterial] = useState(false)
  return <>
    <p className="landingPreview-eyebrow">CLASES · {name.toLocaleUpperCase('es')}</p>
    <h2>Clases y material de estudio.</h2>
    <p>Consulta el horario, la agenda y el material compartido por el profesor.</p>
    <div className="landingPreview-row"><span><strong>Próxima clase</strong><small>Grupo de ejemplo · Dojo Kaizen</small></span><strong>18:00</strong></div>
    <button type="button" className="landingPreview-primary" aria-expanded={material} onClick={() => setMaterial(!material)}>{material ? 'Cerrar material' : 'Ver material de ejemplo'}</button>
    {material ? <div className="landingPreview-report"><strong>Practicar el equilibrio</strong><p>Mantén una postura estable y escucha las indicaciones del profesor. Practica en un espacio despejado.</p></div> : <div className="landingPreview-placeholder">Horario, agenda y material en una misma sección.</div>}
  </>
}

function ProgressExample({ name }: { name: string }) {
  const id = useId()
  const [view, setView] = useState<'avance' | 'evaluacion' | 'informes'>('avance')
  const [answer, setAnswer] = useState('')
  const [reviewed, setReviewed] = useState(false)
  return <>
    <p className="landingPreview-eyebrow">PROGRESO · {name.toLocaleUpperCase('es')}</p>
    <h2>El avance, paso a paso.</h2>
    <div className="landingPreview-subnav" role="group" aria-label="Qué ver del progreso">{([['avance', 'Avance'], ['evaluacion', 'Evaluación'], ['informes', 'Informes']] as const).map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>
    {view === 'avance' ? <><div className="landingPreview-metric"><strong>8<span> / 10</span></strong><span>clases registradas</span></div><div className="landingPreview-report"><strong>Próximo objetivo</strong><p>Mejorar el equilibrio y practicar los desplazamientos.</p></div><p className="landingPreview-note">También puedes consultar las evaluaciones y los informes que el profesor haya publicado.</p></> : null}
    {view === 'informes' ? <div className="landingPreview-report"><strong>Último informe · Ejemplo</strong><p>Mejoró su equilibrio y participa con más confianza.</p><p>Próximo objetivo: practicar los desplazamientos.</p><p>El profesor decide cuándo compartir cada informe con la familia.</p></div> : null}
    {view === 'evaluacion' ? <><fieldset className="landingPreview-question"><legend>Pregunta de ejemplo: ¿qué ayuda a entrenar de forma segura?</legend>{[['escuchar', 'Escuchar las indicaciones del profesor.'], ['apurar', 'Hacer cada ejercicio lo más rápido posible.']].map(([value, label]) => <label key={value}><input type="radio" name={`${id}-answer`} value={value} checked={answer === value} onChange={() => { setAnswer(value); setReviewed(false) }} /><span>{label}</span></label>)}</fieldset><button type="button" className="landingPreview-primary" disabled={!answer} onClick={() => setReviewed(true)}>Revisar respuesta de ejemplo</button><p className="landingPreview-feedback" role="status">{reviewed ? answer === 'escuchar' ? 'Correcto. Esta respuesta es solo un ejemplo y no se guarda.' : 'La respuesta esperada es escuchar al profesor. Puedes intentarlo otra vez.' : 'Cada escuela decide si agrega una evaluación de alternativas.'}</p></> : null}
  </>
}

function FamilyManagementExample({ profile, name }: { profile: 'alumno' | 'apoderado'; name: string }) {
  const id = useId()
  const [view, setView] = useState('pagos')
  const [survey, setSurvey] = useState(false)
  return <>
    <p className="landingPreview-eyebrow">GESTIONES · {profile === 'apoderado' ? 'CUENTA FAMILIAR' : name.toLocaleUpperCase('es')}</p>
    <h2>Pagos, permisos y documentos.</h2>
    <label className="landingPreview-field" htmlFor={id}>Elige una gestión<select id={id} value={view} onChange={event => setView(event.target.value)}><option value="pagos">Pagos</option><option value="autorizaciones">Autorizaciones</option><option value="documentos">Documentos</option><option value="encuestas">Encuestas</option></select></label>
    {view === 'pagos' ? <FeesExample profile={profile} /> : null}
    {view === 'autorizaciones' ? <><div className="landingPreview-report"><strong>Permisos de {name}</strong><p>Participación en el dojo y riesgos de lesiones: obligatorios.</p><p>Fotografías y uso de imagen: opcional, se puede cambiar cuando lo necesites.</p></div><p className="landingPreview-note">El adulto responsable revisa y responde las autorizaciones de los menores desde su cuenta.</p></> : null}
    {view === 'documentos' ? <><div className="landingPreview-row"><span><strong>Certificado de ejemplo</strong><small>Entregado a la escuela</small></span><span className="landingPreview-badge">Vigente</span></div><p className="landingPreview-note">Consulta los documentos solicitados, su revisión y los que necesitan renovarse.</p></> : null}
    {view === 'encuestas' ? <><div className="landingPreview-report"><strong>¿Cómo podemos mejorar las clases?</strong><p>Las familias pueden responder las consultas del profesor desde su cuenta.</p></div><button type="button" className="landingPreview-primary" aria-expanded={survey} onClick={() => setSurvey(!survey)}>{survey ? 'Cerrar ejemplo' : 'Ver ejemplo de encuesta'}</button>{survey ? <p className="landingPreview-feedback">“¿Qué horario prefieres?” Una pregunta de alternativas, con un comentario opcional. Este ejemplo no envía respuestas.</p> : null}</> : null}
  </>
}

export default function LandingPreview() {
  const id = useId()
  const [profile, setProfile] = useState<Profile>('profesor')
  const [area, setArea] = useState<Area>('clases')
  const [child, setChild] = useState('Martín')
  const isTeacher = profile === 'profesor'
  const areas = isTeacher ? TEACHER_AREAS : FAMILY_AREAS
  const name = profile === 'apoderado' ? child : 'Camila'
  const profileLabel = PROFILES.find(([key]) => key === profile)?.[1]

  return <div className="landingPreview" aria-label="Ejemplo interactivo de la navegación de Dojirapp">
    <div className="landingPreview-top"><span className="landingPreview-brand">DOJIRAPP</span><span className="landingPreview-tag">Ejemplo interactivo</span></div>
    <div className="landingPreview-profiles" role="group" aria-label="Elige el perfil de ejemplo">{PROFILES.map(([key, label]) => <button type="button" key={key} aria-pressed={profile === key} onClick={() => { setProfile(key); setArea(key === 'profesor' ? 'clases' : 'inicio') }}>{label}</button>)}</div>
    <div className="landingPreview-context"><span>{isTeacher ? 'Mi escuela' : profile === 'apoderado' ? 'Mi familia' : 'Mi entrenamiento'}</span>{profile === 'apoderado' ? <label><span className="landingPreview-srOnly">Hijo del ejemplo</span><select value={child} onChange={event => setChild(event.target.value)}><option>Martín</option><option>Isidora</option></select></label> : <strong>{isTeacher ? 'Dojo Kaizen' : name}</strong>}</div>
    <div className={`landingPreview-nav${isTeacher ? ' landingPreview-nav--teacher' : ''}`} role="group" aria-label={`Secciones del perfil ${profileLabel?.toLocaleLowerCase('es')}`}>{areas.map(([key, label]) => <button type="button" key={key} aria-pressed={area === key} aria-controls={`${id}-content`} onClick={() => setArea(key)}>{label}</button>)}</div>
    <div className="landingPreview-content" id={`${id}-content`} key={`${profile}-${area}-${profile === 'apoderado' ? child : ''}`}>
      {isTeacher && area === 'inicio' ? <><p className="landingPreview-eyebrow">INICIO · TU JORNADA</p><h2>Clases y tareas del día.</h2><p>Consulta tu próxima clase y las gestiones pendientes desde Inicio.</p><div className="landingPreview-report"><span className="landingPreview-cardLabel">PRÓXIMA CLASE</span><div className="landingPreview-row"><span><strong>Grupo infantil</strong><small>10 alumnos · Plan preparado</small></span><strong>18:00</strong></div><button type="button" className="landingPreview-primary" onClick={() => setArea('clases')}>Ver la clase de ejemplo</button></div></> : null}
      {isTeacher && area === 'clases' ? <AttendanceExample /> : null}
      {isTeacher && area === 'alumnos' ? <StudentsExample /> : null}
      {isTeacher && area === 'finanzas' ? <><p className="landingPreview-eyebrow">FINANZAS · RESUMEN DE EJEMPLO</p><h2>Abonos y saldos claros.</h2><p>Mensualidades, caja y presupuesto en una misma sección.</p><FeesExample profile="profesor" /></> : null}
      {isTeacher && area === 'mas' ? <ToolsExample /> : null}
      {!isTeacher && area === 'inicio' ? <><p className="landingPreview-eyebrow">INICIO · {name.toLocaleUpperCase('es')}</p><h2>{profile === 'apoderado' ? 'Información de cada hijo.' : 'Tu entrenamiento, organizado.'}</h2><p>{profile === 'apoderado' ? 'Selecciona a cada hijo para consultar sus clases, su avance y sus gestiones desde tu cuenta.' : 'Consulta tu próxima clase y los contenidos compartidos por el profesor.'}</p><div className="landingPreview-row"><span><strong>Próxima clase</strong><small>Grupo de ejemplo · Dojo Kaizen</small></span><strong>18:00</strong></div><button type="button" className="landingPreview-primary" onClick={() => setArea('progreso')}>Ver avance de {name}</button><button type="button" className="landingPreview-inlineAction" onClick={() => setArea('gestiones')}>Ir a pagos y gestiones →</button></> : null}
      {!isTeacher && area === 'clases' ? <FamilyClassesExample name={name} /> : null}
      {!isTeacher && area === 'progreso' ? <ProgressExample name={name} /> : null}
      {!isTeacher && area === 'gestiones' ? <FamilyManagementExample profile={profile === 'alumno' ? 'alumno' : 'apoderado'} name={name} /> : null}
    </div>
    <div className="landingPreview-bottom"><span>Prueba los menús y botones. Los datos son ficticios y no se guardan.</span><DemoButton className="button secondary landingPreview-demo" label="Abrir escuela de ejemplo" /></div>
  </div>
}
