import type { ReviewRow } from '../services/recordImports.service'

const labels = { READY: 'Listo para guardar', EXISTING: 'Coincide con un registro', DUPLICATE: 'Ya importado', ERROR: 'Requiere corrección' }
export default function ImportReviewTable({ rows }: { rows: ReviewRow[] }) {
  return <div className="tableWrap"><table className="dataTable">
    <caption>Revisión de las filas del archivo</caption>
    <thead><tr><th>Fila</th><th>Fecha</th><th>Alumno o referencia</th><th>Estado</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.line}><td>{row.line}</td><td>{row.date}</td><td>{row.studentName ?? row.reference ?? 'Sin identificar'}{row.amountCents !== undefined ? <small className="recordImport-amount">${row.amountCents.toLocaleString('es-CL')}</small> : null}</td><td><strong>{labels[row.status]}</strong>{row.problems.map(problem => <p key={problem}>{problem}</p>)}</td></tr>)}</tbody>
  </table></div>
}
