import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { reportError } from '../platform/errorReporter';
import { isStaleBundleError, reloadForNewBundle } from '../platform/staleBundle';

type Props = { children: ReactNode };
type State = { error: Error | null; reloading: boolean };

class Boundary extends Component<Props, State> {
  state: State = { error: null, reloading: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isStaleBundleError(error) && reloadForNewBundle()) {
      this.setState({ reloading: true });
      return;
    }
    console.error('Pantalla con error', error, info.componentStack);
    reportError(error);
  }

  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    if (reloading) {
      return (
        <div className="card screenError" role="status">
          <h2>Actualizando Dojirapp…</h2>
          <p className="muted">Hay una versión nueva. Vuelve en un segundo.</p>
        </div>
      );
    }
    return (
      <div className="card screenError" role="alert">
        <h2>No pudimos abrir esta pantalla</h2>
        <p className="muted">
          Puede ser la señal o una versión nueva de la app. Prueba otra vez; tus datos están a
          salvo.
        </p>
        <div className="row">
          <button className="button" type="button" onClick={() => window.location.reload()}>
            Reintentar
          </button>
          <button
            className="button secondary"
            type="button"
            onClick={() => window.location.assign('/')}
          >
            Ir al inicio
          </button>
        </div>
      </div>
    );
  }
}

/** Keeps one broken screen from blanking the whole app; resets when you move to another one. */
export default function ScreenErrorBoundary({ children }: Props) {
  const { pathname } = useLocation();
  return <Boundary key={pathname}>{children}</Boundary>;
}
