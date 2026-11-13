import { professorDojoPath } from './routes';

export type SchoolToolGroupId =
  | 'ensenanza'
  | 'alumnos'
  | 'finanzas'
  | 'comunicacion'
  | 'equipamiento'
  | 'administracion';

export type SchoolTool = {
  key: string;
  group: SchoolToolGroupId;
  label: string;
  description: string;
  to: string;
  aliases: string;
};

export const SCHOOL_TOOL_GROUPS: ReadonlyArray<{
  id: SchoolToolGroupId;
  label: string;
  description: string;
}> = [
  { id: 'ensenanza', label: 'Enseñanza y clases', description: 'Preparar clases, enseñar y evaluar.' },
  { id: 'alumnos', label: 'Alumnos y familias', description: 'Inscripciones, seguimiento y documentos.' },
  { id: 'finanzas', label: 'Finanzas', description: 'Mensualidades, caja y presupuesto.' },
  { id: 'comunicacion', label: 'Comunicación', description: 'Eventos, encuestas y página pública.' },
  { id: 'equipamiento', label: 'Equipamiento', description: 'Material, préstamos y reparaciones.' },
  { id: 'administracion', label: 'Administración', description: 'Equipo, plan y actividad de la escuela.' },
];

export function schoolToolsPath(dojoId: string, group?: SchoolToolGroupId): string {
  const base = `${professorDojoPath(dojoId)}/herramientas`;
  return group ? `${base}?grupo=${group}` : base;
}

/** Navigation only. The existing routes and API retain their permission checks. */
export function getSchoolTools(dojoId: string, canManage: boolean): SchoolTool[] {
  const base = `/dojos/${dojoId}`;
  const panel = professorDojoPath(dojoId);
  const definitions: Array<SchoolTool & { managerOnly?: boolean }> = [
    { key: 'espacios', group: 'ensenanza', label: 'Espacios y reemplazos', description: 'Reservar salas y tatamis y asignar docentes por período.', to: `${base}/espacios`, aliases: 'suplencias instructores reservas sala recinto disponibilidad coincidencias' },
    { key: 'reportes', group: 'administracion', label: 'Reportes y continuidad', description: 'Exportar asistencia, revisar pausas y retiros confirmados.', to: `${base}/reportes`, aliases: 'informes excel csv faltas no asistentes desercion bajas vacaciones individuales' },
    { key: 'informes-programados', group: 'administracion', label: 'Informes programados', description: 'Consultar resúmenes semanales y mensuales de la escuela.', to: `${base}/informes-programados`, aliases: 'reportes resumen asistencia inscripciones semanal mensual', managerOnly: true },
    { key: 'funciones', group: 'administracion', label: 'Asignación de funciones', description: 'Asignar coordinación, auditoría y jueces por vigencia.', to: `${base}/funciones`, aliases: 'perfiles permisos usuarios roles tatami', managerOnly: true },
    { key: 'historial', group: 'administracion', label: 'Importar historial', description: 'Revisar e incorporar asistencias y pagos anteriores.', to: `${base}/historial/importar`, aliases: 'excel csv planillas carga historica', managerOnly: true },
    { key: 'banco', group: 'finanzas', label: 'Conciliación bancaria', description: 'Comparar una cartola con cobros pendientes y confirmar coincidencias.', to: `${base}/conciliacion-bancaria`, aliases: 'cartola banco transferencias csv excel conciliacion', managerOnly: true },
    { key: 'asistencia', group: 'ensenanza', label: 'Asistencia', description: 'Pasar lista, consultar llegadas QR y revisar las clases.', to: `${base}/attendance`, aliases: 'lista presentes ausentes registro llegadas qr codigo escanear qr' },
    { key: 'cierre-jornada', group: 'ensenanza', label: 'Cierre de jornada', description: 'Revisar listas, borradores y la preparación de la próxima clase.', to: `${base}/cierre-jornada`, aliases: 'pendientes cierre diario listas preparar clase' },
    { key: 'incidentes-clase', group: 'ensenanza', label: 'Incidentes de clase', description: 'Registrar hechos, medidas y seguimiento con acceso restringido.', to: `${base}/incidentes-clase`, aliases: 'seguridad convivencia registro incidentes seguimiento', managerOnly: true },
    { key: 'tatami', group: 'ensenanza', label: 'Modo tatami', description: 'Pasar lista en pantalla grande.', to: `${base}/attendance?tatami=1`, aliases: 'asistencia pantalla entrenamiento' },
    { key: 'horario', group: 'ensenanza', label: 'Horario y grupos', description: 'Organizar clases, vacaciones y recesos.', to: `${base}/horario`, aliases: 'calendario dias horas sesiones vacaciones recesos feriados crear grupo agregar grupo' },
    { key: 'planes', group: 'ensenanza', label: 'Planes de clase', description: 'Preparar objetivos, ejercicios y tiempos.', to: `${base}/planes-de-clase`, aliases: 'planificacion ejercicios entrenamiento' },
    { key: 'ciclos', group: 'ensenanza', label: 'Ciclos de entrenamiento', description: 'Planificar varias semanas.', to: `${base}/gestion/ciclos`, aliases: 'planificacion temporada plantillas' },
    { key: 'grados', group: 'ensenanza', label: 'Grados y requisitos', description: 'Definir los requisitos de cada grado.', to: `${base}/grados`, aliases: 'cinturones cintas kyu dan programa' },
    { key: 'examenes', group: 'ensenanza', label: 'Exámenes y evaluación', description: 'Convocar, evaluar y registrar resultados.', to: `${base}/exams`, aliases: 'examen teoria teorica alternativas cuestionarios preguntas diploma ascenso' },
    { key: 'material', group: 'ensenanza', label: 'Material de estudio', description: 'Compartir contenidos con alumnos y familias. Los PDF se agregan mediante un enlace.', to: `${panel}/material`, aliases: 'videos pdf documentos aprendizaje biblioteca subir pdf agregar pdf publicar pdf' },
    { key: 'alumnos', group: 'alumnos', label: 'Listado de alumnos', description: 'Consultar y administrar los perfiles.', to: `${panel}/alumnos`, aliases: 'estudiantes matricula fichas apoderados padres' },
    { key: 'inscripciones', group: 'alumnos', label: 'Inscripciones', description: 'Revisar las solicitudes de ingreso.', to: `${base}/inscripciones`, aliases: 'formulario nuevos estudiantes matricula admision registro', managerOnly: true },
    { key: 'conversion', group: 'alumnos', label: 'Conversión de inscripciones', description: 'Revisar el avance desde la solicitud hasta la matrícula.', to: `${base}/inscripciones/conversion`, aliases: 'matricula postulantes clase de prueba admision', managerOnly: true },
    { key: 'renovacion', group: 'alumnos', label: 'Renovación de matrícula', description: 'Consultar quién continuará la próxima temporada.', to: `${base}/inscripciones/renovacion`, aliases: 'matricula anual continuidad ratificacion temporada', managerOnly: true },
    { key: 'seguimiento', group: 'alumnos', label: 'Seguimiento de alumnos', description: 'Revisar ausencias y acompañar a las familias.', to: `${base}/seguimiento`, aliases: 'inactivos contacto retencion cuidado casos' },
    { key: 'grupos', group: 'alumnos', label: 'Cambios de grupo', description: 'Revisar las solicitudes de las familias.', to: `${base}/gestion/grupos`, aliases: 'traslados horario cupos solicitudes' },
    { key: 'documentos', group: 'alumnos', label: 'Documentos de alumnos', description: 'Revisar entregas y vencimientos.', to: `${base}/gestion/documentos`, aliases: 'certificados archivos renovacion ficha medica', managerOnly: true },
    { key: 'autorizaciones', group: 'alumnos', label: 'Autorizaciones', description: 'Consultar las firmas y permisos.', to: `${base}/consents`, aliases: 'consentimientos lesiones fotografia imagen participacion firma' },
    { key: 'libreta', group: 'alumnos', label: 'Libreta de budo', description: 'Registrar seminarios y cursos.', to: `${base}/libreta`, aliases: 'historial trayectoria actividades' },
    { key: 'torneos', group: 'alumnos', label: 'Torneos', description: 'Registrar la participación y los resultados.', to: `${base}/torneos`, aliases: 'competencias campeonato medallas competicion' },
    { key: 'mensualidades', group: 'finanzas', label: 'Mensualidades', description: 'Configurar cuotas, convenios y descuentos.', to: `${base}/mensualidades`, aliases: 'pagos cobros deuda planes becas beneficios' },
    { key: 'pases', group: 'finanzas', label: 'Pases de clases', description: 'Asignar pases individuales o por lote y revisar sus saldos.', to: `${base}/pases`, aliases: 'bonos paquetes clases prepagadas vencimiento anular acciones por lote', managerOnly: true },
    { key: 'caja', group: 'finanzas', label: 'Caja', description: 'Consultar cobros, gastos y la proyección a 30 días.', to: `${base}/finance`, aliases: 'pagos movimientos conciliacion saldo efectivo flujo proyeccion vencimientos' },
    { key: 'presupuestos', group: 'finanzas', label: 'Presupuestos', description: 'Comparar lo planificado con lo realizado.', to: `${base}/gestion/presupuestos`, aliases: 'proyeccion costos ingresos gastos anual' },
    { key: 'sedes', group: 'finanzas', label: 'Comparar escuelas', description: 'Comparar matrícula, asistencia y caja.', to: `${base}/gestion/sedes`, aliases: 'sedes sucursales comparacion indicadores', managerOnly: true },
    { key: 'eventos', group: 'comunicacion', label: 'Eventos', description: 'Publicar encuentros y fechas importantes.', to: `${panel}/eventos`, aliases: 'calendario seminarios actividades avisos' },
    { key: 'encuestas', group: 'comunicacion', label: 'Encuestas a las familias', description: 'Consultar opiniones y revisar resultados.', to: `${base}/gestion/encuestas`, aliases: 'satisfaccion preguntas respuestas opiniones formularios', managerOnly: true },
    { key: 'pagina', group: 'comunicacion', label: 'Página pública', description: 'Presentar la escuela y recibir clases de prueba.', to: `${base}/pagina`, aliases: 'sitio web contacto admision prueba visitantes', managerOnly: true },
    { key: 'inventario', group: 'equipamiento', label: 'Inventario y préstamos', description: 'Registrar el material disponible y prestado.', to: `${base}/gestion/inventario`, aliases: 'stock equipos implementos devoluciones existencias' },
    { key: 'mantenimiento', group: 'equipamiento', label: 'Mantenimiento', description: 'Registrar reparaciones, responsables y costos.', to: `${base}/gestion/mantenimiento`, aliases: 'averias arreglos revisiones incidencias historial equipos' },
    { key: 'estadisticas', group: 'administracion', label: 'Estadísticas', description: 'Revisar la asistencia y el avance.', to: `${base}/stats`, aliases: 'reportes informes indicadores progreso' },
    { key: 'equipo', group: 'administracion', label: 'Equipo docente', description: 'Administrar los instructores de la escuela.', to: `${base}/equipo`, aliases: 'profesores personal permisos docentes', managerOnly: true },
    { key: 'plan', group: 'administracion', label: 'Plan de Dojirapp', description: 'Consultar el cupo y el pago de la suscripción.', to: `${base}/plan`, aliases: 'facturacion cuenta licencia capacidad suscripcion', managerOnly: true },
    { key: 'actividad', group: 'administracion', label: 'Registro de actividad', description: 'Consultar quién hizo cada cambio.', to: `${base}/actividad`, aliases: 'historial auditoria movimientos acciones' },
    { key: 'importacion', group: 'administracion', label: 'Importar alumnos', description: 'Incorporar varios alumnos desde un archivo.', to: `${base}/importar-alumnos`, aliases: 'importacion excel csv planilla carga masiva' },
  ];
  return definitions.filter(tool => canManage || !tool.managerOnly);
}

export function normalizeToolSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function matchesSchoolTool(tool: SchoolTool, search: string): boolean {
  const group = SCHOOL_TOOL_GROUPS.find(item => item.id === tool.group);
  const content = normalizeToolSearch(`${tool.label} ${tool.description} ${tool.aliases} ${group?.label ?? ''}`);
  return normalizeToolSearch(search).split(/\s+/).filter(Boolean).every(word => content.includes(word));
}
