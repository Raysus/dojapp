type TatamiRow = { userId: string; name: string; present: boolean; late: boolean };

export default function TatamiBoard({
  date,
  items,
  loading,
  error,
  online,
  pendingSync,
  onMark,
  onExit,
}: {
  date: string;
  items: TatamiRow[];
  loading: boolean;
  error: string | null;
  online: boolean;
  pendingSync: boolean;
  onMark: (userId: string, status: 'present' | 'absent' | 'late') => void;
  onExit: () => void;
}) {
  const present = items.filter(item => item.present || item.late).length;

  return (
    <div className="tatamiBoard">
      <header className="tatamiHead">
        <div>
          <p className="muted">Lista de hoy</p>
          <h1>Asistencia</h1>
          <p>
            {date} · {present}/{items.length} presentes
          </p>
        </div>
        <button className="button secondary" type="button" onClick={onExit}>
          Salir
        </button>
      </header>

      {!online ? (
        <p className="pill">Sin conexión. La lista queda en el teléfono y se envía al volver.</p>
      ) : null}
      {pendingSync ? <p className="pill">Borrador pendiente de sincronizar</p> : null}
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? <p>Cargando alumnos…</p> : null}
      {!loading && items.length === 0 ? (
        <p>No hay alumnos en esta lista. Sal con el código para volver.</p>
      ) : null}

      <ul className="tatamiGrid">
        {items.map(item => (
          <li key={item.userId} className="tatamiCard">
            <p className="tatamiName">{item.name}</p>
            <div className="tatamiActions">
              <button
                type="button"
                className="tatamiBtn is-present"
                aria-pressed={item.present && !item.late}
                onClick={() => onMark(item.userId, 'present')}
              >
                Presente
              </button>
              <button
                type="button"
                className="tatamiBtn is-absent"
                aria-pressed={!item.present && !item.late}
                onClick={() => onMark(item.userId, 'absent')}
              >
                Ausente
              </button>
            </div>
            <button
              type="button"
              className="tatamiLate"
              aria-pressed={item.late}
              onClick={() => onMark(item.userId, 'late')}
            >
              Tarde
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
