import { useState } from "react";
import { useWorkflowPreference } from "../hooks/useWorkflowPreference";
import {
  detectImportColumns,
  mapImportSheet,
  type ImportColumn,
} from "../utils/recordImport";
import type { Sheet } from "../utils/spreadsheet";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
type Format = {
  id: string;
  name: string;
  columns: Partial<Record<ImportColumn, string>>;
};
const labels: Record<ImportColumn, string> = {
  date: "Fecha",
  rut: "RUT",
  email: "Correo",
  studentId: "ID del alumno",
  slotId: "ID de la clase",
  present: "Presente",
  late: "Tarde",
  amount: "Monto / abono",
  reference: "Referencia",
  title: "Concepto / descripción",
  category: "Categoría",
  period: "Período",
  debit: "Cargo",
  type: "Tipo de movimiento",
};
export default function ImportColumnMapper({
  sheet,
  kind,
  dojoId,
  onApply,
}: {
  sheet: Sheet;
  kind: "ATTENDANCE" | "PAYMENT" | "BANK";
  dojoId: string;
  onApply: (sheet: Sheet) => void;
}) {
  const pref = useWorkflowPreference(dojoId, "IMPORT_" + kind, {
      formats: [] as Format[],
    }),
    online = useNetworkStatus();
  const [mapping, setMapping] = useState<Partial<Record<ImportColumn, number>>>(
      () => detectImportColumns(sheet),
    ),
    [name, setName] = useState(""),
    [message, setMessage] = useState("");
  const fields = (
    kind === "BANK"
      ? ["date", "reference", "amount", "debit", "type", "title"]
      : kind === "ATTENDANCE"
        ? ["date", "rut", "email", "studentId", "slotId", "present", "late"]
        : [
            "date",
            "rut",
            "email",
            "studentId",
            "amount",
            "reference",
            "title",
            "category",
            "period",
          ]
  ) as ImportColumn[];
  const applyFormat = (id: string) => {
    const format = pref.data.formats.find((row) => row.id === id);
    if (!format) return;
    const next: Partial<Record<ImportColumn, number>> = {};
    let ambiguous = false;
    for (const [field, header] of Object.entries(format.columns)) {
      const matches = (sheet[0] ?? [])
        .map((value, index) => (value === header ? index : -1))
        .filter((i) => i >= 0);
      if (matches.length === 1) next[field as ImportColumn] = matches[0];
      else ambiguous = true;
    }
    setMapping(next);
    setMessage(
      ambiguous
        ? "El archivo cambió o contiene encabezados repetidos. Revisa las columnas antes de aplicar."
        : "Formato cargado. Revisa la correspondencia y aplícala al archivo.",
    );
  };
  const save = async () => {
    const columns: Format["columns"] = {};
    for (const field of fields) {
      const index = mapping[field];
      if (index === undefined) continue;
      const header = sheet[0]?.[index];
      if (
        !header ||
        (sheet[0] ?? []).filter((value) => value === header).length !== 1
      ) {
        setMessage(
          "Para guardar el formato, los encabezados seleccionados deben ser únicos y tener nombre.",
        );
        return;
      }
      columns[field] = header;
    }
    const ok = await pref.save({
      formats: [
        ...pref.data.formats,
        { id: crypto.randomUUID(), name: name.trim(), columns },
      ],
    });
    if (ok) {
      setName("");
      setMessage("Formato guardado en tu cuenta para futuras importaciones.");
    }
  };
  return (
    <details className="card stack">
      <summary>Revisar columnas y guardar formato</summary>
      <p>
        Indica qué contiene cada columna. Las fechas de Excel se reconocen con
        el calendario del archivo; las fechas de texto deben usar YYYY-MM-DD o
        DD/MM/YYYY.
      </p>
      {pref.error ? <p role="status">{pref.error}</p> : null}
      {message ? <p role="status">{message}</p> : null}
      {pref.data.formats.length ? (
        <label className="fieldLabel">
          Mis formatos guardados
          <select
            className="input"
            defaultValue=""
            onChange={(e) => applyFormat(e.target.value)}
          >
            <option value="">Seleccionar formato</option>
            {pref.data.formats.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {fields.map((field) => (
        <label key={field} className="fieldLabel">
          {labels[field]}
          <select
            className="input"
            value={mapping[field] ?? ""}
            onChange={(e) =>
              setMapping({
                ...mapping,
                [field]:
                  e.target.value === "" ? undefined : Number(e.target.value),
              })
            }
          >
            <option value="">No usar columna</option>
            {(sheet[0] ?? []).map((header, index) => (
              <option key={index} value={index}>
                {header || "Sin encabezado"} · columna {index + 1}
              </option>
            ))}
          </select>
          {mapping[field] !== undefined ? (
            <small>Ejemplo: {sheet[1]?.[mapping[field]!] || "Vacío"}</small>
          ) : null}
        </label>
      ))}
      <button
        className="button secondary"
        type="button"
        onClick={() => onApply(mapImportSheet(sheet, mapping, kind))}
      >
        Aplicar columnas al archivo
      </button>
      <label className="fieldLabel">
        Nombre para guardar este formato
        <input
          className="input"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <button
        className="button ghost"
        type="button"
        disabled={
          !pref.ready ||
          pref.saving ||
          !online ||
          !name.trim() ||
          pref.data.formats.length >= 10
        }
        onClick={() => void save()}
      >
        Guardar formato personal
      </button>
      {pref.data.formats.map((row) => (
        <button
          className="button ghost small"
          type="button"
          key={row.id}
          disabled={pref.saving || !online}
          onClick={() => {
            if (window.confirm(`¿Eliminar el formato ${row.name}?`))
              void pref.save({
                formats: pref.data.formats.filter((f) => f.id !== row.id),
              });
          }}
        >
          Eliminar formato {row.name}
        </button>
      ))}
    </details>
  );
}
