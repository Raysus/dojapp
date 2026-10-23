import type { Dispatch, SetStateAction, FormEvent } from 'react';
import { Sheet } from '../AppUi';

import type { EventForm } from './EventFormState';

export default function EventFormSheet({
  eventForm,
  setEventForm,
  onSaveEvent,
  closeEventForm,
  savingEvent,
  formError,
  editingEventId,
}: {
  eventForm: EventForm;
  setEventForm: Dispatch<SetStateAction<EventForm>>;
  onSaveEvent: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  closeEventForm: () => void;
  savingEvent: boolean;
  formError: string | null;
  editingEventId: string | null;
}) {
  return (
    <Sheet
      title={editingEventId ? 'Editar evento' : 'Nuevo evento'}
      onClose={closeEventForm}
    >
      <form className="form" onSubmit={(e) => void onSaveEvent(e)}>
        {formError ? (
          <div className="alert error" style={{ marginBottom: 12 }}>
            {formError}
          </div>
        ) : null}
        <div className="formGrid">
          <label className="fieldLabel">
            Título
            <input
              className="input"
              value={eventForm.title}
              onChange={(e) =>
                setEventForm({ ...eventForm, title: e.target.value })
              }
              required
            />
          </label>
          <label className="fieldLabel">
            Fecha
            <input
              className="input"
              type="date"
              value={eventForm.date}
              onChange={(e) =>
                setEventForm({ ...eventForm, date: e.target.value })
              }
              required
            />
          </label>
          <label className="fieldLabel">
            Hora (opcional)
            <input
              className="input"
              type="time"
              value={eventForm.time}
              onChange={(e) =>
                setEventForm({ ...eventForm, time: e.target.value })
              }
            />
          </label>
          <label className="fieldLabel">
            Lugar (opcional)
            <input
              className="input"
              value={eventForm.place}
              onChange={(e) =>
                setEventForm({ ...eventForm, place: e.target.value })
              }
            />
          </label>
        </div>
        <label
          className="fieldLabel"
          style={{ marginTop: 12, display: 'block' }}
        >
          Detalle (opcional)
          <textarea
            className="input"
            rows={3}
            value={eventForm.body}
            onChange={(e) =>
              setEventForm({ ...eventForm, body: e.target.value })
            }
          />
        </label>
        <button
          className="button block large"
          type="submit"
          disabled={savingEvent}
          style={{ marginTop: 14 }}
        >
          {savingEvent
            ? 'Guardando…'
            : editingEventId
              ? 'Guardar cambios'
              : 'Publicar evento'}
        </button>
      </form>
    </Sheet>
  );
}
