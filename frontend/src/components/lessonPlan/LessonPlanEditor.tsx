import { useState, type FormEvent } from 'react';
import { BLOCK_KINDS, BLOCK_LABEL, moveBlock, starterBlocks, sumMinutes } from '../../platform/lessonPlan';
import type { BlockKind, LessonBlock, LessonPlanInput } from '../../services/lessonPlans.service';
import PlanBar from './PlanBar';

type Props = {
  initial?: LessonPlanInput;
  saving?: boolean;
  onSave: (value: LessonPlanInput) => void;
  onCancel: () => void;
};

export default function LessonPlanEditor({ initial, saving, onSave, onCancel }: Props) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [focus, setFocus] = useState(initial?.focus ?? '');
  const [blocks, setBlocks] = useState<LessonBlock[]>(initial?.blocks ?? starterBlocks());

  const patch = (index: number, next: Partial<LessonBlock>) =>
    setBlocks(prev => prev.map((b, i) => (i === index ? { ...b, ...next } : b)));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = blocks
      .filter(b => b.minutes > 0)
      .map(b => ({ ...b, minutes: Math.round(b.minutes), notes: b.notes.trim() }));
    if (!clean.length) return;
    onSave({ title: title.trim(), focus: focus.trim() || undefined, blocks: clean });
  };

  return (
    <form className="card stack lessonEditor" onSubmit={onSubmit}>
      <div className="formGrid">
        <label className="fieldLabel">
          Nombre del plan
          <input
            className="input"
            required
            minLength={2}
            maxLength={80}
            placeholder="Kihon y Heian Shodan"
            value={title}
            onChange={e => setTitle(e.target.value)}
          />
        </label>
        <label className="fieldLabel">
          Para quién
          <input
            className="input"
            maxLength={80}
            placeholder="Niños · kyu bajos · competidores"
            value={focus}
            onChange={e => setFocus(e.target.value)}
          />
        </label>
      </div>

      <PlanBar blocks={blocks} />

      <ol className="lessonBlocks">
        {blocks.map((block, index) => (
          <li key={index} className={`lessonBlock lessonBlock--${block.kind}`}>
            <select
              className="input"
              aria-label={`Tipo del bloque ${index + 1}`}
              value={block.kind}
              onChange={e => patch(index, { kind: e.target.value as BlockKind })}
            >
              {BLOCK_KINDS.map(k => (
                <option key={k} value={k}>
                  {BLOCK_LABEL[k]}
                </option>
              ))}
            </select>
            <label className="lessonBlock-minutes">
              <input
                className="input"
                type="number"
                min={1}
                max={180}
                inputMode="numeric"
                aria-label={`Minutos del bloque ${index + 1}`}
                value={Number.isFinite(block.minutes) ? block.minutes : ''}
                onChange={e => patch(index, { minutes: Number(e.target.value) })}
              />
              <span className="muted">min</span>
            </label>
            <input
              className="input lessonBlock-notes"
              maxLength={500}
              placeholder="Qué se trabaja: técnicas, kata, ejercicios…"
              aria-label={`Contenido del bloque ${index + 1}`}
              value={block.notes}
              onChange={e => patch(index, { notes: e.target.value })}
            />
            <div className="lessonBlock-actions">
              <button
                type="button"
                className="button ghost"
                aria-label="Subir bloque"
                disabled={index === 0}
                onClick={() => setBlocks(prev => moveBlock(prev, index, -1))}
              >
                ↑
              </button>
              <button
                type="button"
                className="button ghost"
                aria-label="Bajar bloque"
                disabled={index === blocks.length - 1}
                onClick={() => setBlocks(prev => moveBlock(prev, index, 1))}
              >
                ↓
              </button>
              <button
                type="button"
                className="button ghost"
                aria-label="Quitar bloque"
                disabled={blocks.length === 1}
                onClick={() => setBlocks(prev => prev.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </div>
          </li>
        ))}
      </ol>

      <div className="actionBar">
        <button
          type="button"
          className="button secondary"
          disabled={blocks.length >= 20}
          onClick={() => setBlocks(prev => [...prev, { kind: 'OTHER', minutes: 10, notes: '' }])}
        >
          + Bloque
        </button>
        <span className="muted">Total: {sumMinutes(blocks)} min</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="button ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button className="button" type="submit" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar plan'}
        </button>
      </div>
    </form>
  );
}
