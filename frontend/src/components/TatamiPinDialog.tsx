const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;

export default function TatamiPinDialog({
  mode,
  pin,
  error,
  onDigit,
  onBackspace,
  onCancel,
}: {
  mode: 'setup' | 'exit';
  pin: string;
  error: string | null;
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="tatamiPin" role="dialog" aria-modal="true" aria-labelledby="tatami-pin-title">
      <div className="tatamiPinCard">
        <h2 id="tatami-pin-title">{mode === 'setup' ? 'Código para salir' : 'Salir de la lista'}</h2>
        <p className="muted">
          {mode === 'setup'
            ? 'Elige 4 números. Los pides para salir, así nadie abre la caja ni la cuenta.'
            : 'Escribe el código de esta clase para volver a la app.'}
        </p>
        <p className="tatamiPinDots" aria-live="polite">
          {Array.from({ length: 4 }, (_, index) => (index < pin.length ? '●' : '○')).join(' ')}
        </p>
        {error ? (
          <p className="alert error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="pinPad">
          {DIGITS.map(digit => (
            <button key={digit} type="button" className="pinKey" onClick={() => onDigit(digit)}>
              {digit}
            </button>
          ))}
          <button type="button" className="pinKey" onClick={onBackspace}>
            Borrar
          </button>
        </div>
        {mode === 'setup' ? (
          <button className="button ghost" type="button" onClick={onCancel}>
            Cancelar
          </button>
        ) : null}
      </div>
    </div>
  );
}
