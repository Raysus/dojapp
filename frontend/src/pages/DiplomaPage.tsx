import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { APP_NAME } from '../brand';
import { diplomaUrl, formatCertificateCode, formatDiplomaDate, formatFolio } from '../platform/diploma';
import { getCertificate, type CertificateView } from '../services/gradeRules.service';
import '../styles/diploma.css';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; cert: CertificateView }
  | { kind: 'missing' }
  | { kind: 'error' };

export default function DiplomaPage() {
  const { code = '' } = useParams();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let alive = true;
    getCertificate(code)
      .then(cert => alive && setState({ kind: 'ready', cert }))
      .catch(e => {
        if (!alive) return;
        const status = axios.isAxiosError(e) ? e.response?.status : undefined;
        setState({ kind: status === 404 ? 'missing' : 'error' });
      });
    return () => {
      alive = false;
    };
  }, [code]);

  const studentName = state.kind === 'ready' ? state.cert.studentName : null;
  useEffect(() => {
    if (studentName) document.title = `Diploma ${studentName} · ${APP_NAME}`;
  }, [studentName]);

  if (state.kind === 'loading') {
    return (
      <main className="diplomaPage">
        <p className="diplomaPage-status">Verificando diploma…</p>
      </main>
    );
  }

  if (state.kind !== 'ready') {
    return (
      <main className="diplomaPage">
        <div className="diplomaPage-status" role="alert">
          <h1>{state.kind === 'missing' ? 'Diploma no encontrado' : 'No pudimos verificar'}</h1>
          <p>
            {state.kind === 'missing'
              ? `No hay un diploma con el código ${formatCertificateCode(code)}. Revisa que esté bien escrito.`
              : 'Revisa tu conexión e inténtalo de nuevo.'}
          </p>
          <Link to="/">Ir a {APP_NAME}</Link>
        </div>
      </main>
    );
  }

  const { cert } = state;
  const folio = formatFolio(cert.number);
  const issued = formatDiplomaDate(cert.issuedAt);

  return (
    <main className="diplomaPage">
      <div className="diplomaPage-bar no-print">
        <span className="diplomaPage-verified" role="status">
          ✓ Diploma verificado · emitido por {cert.dojoName}
        </span>
        <button className="button" type="button" onClick={() => window.print()}>
          Imprimir o guardar PDF
        </button>
      </div>

      <article className="diploma" aria-label={`Diploma de ${cert.studentName}`}>
        <div className="diploma-frame">
          <header className="diploma-head">
            {cert.organizationName ? <div className="diploma-org">{cert.organizationName}</div> : null}
            <div className="diploma-dojo">{cert.dojoName}</div>
          </header>

          <p className="diploma-kicker">Diploma de grado</p>
          <p className="diploma-lead">Se certifica que</p>
          <h1 className="diploma-name">{cert.studentName}</h1>
          <p className="diploma-lead">aprobó el examen y obtuvo el grado de</p>
          <p className="diploma-grade">{cert.grade}</p>
          {cert.styleName ? <p className="diploma-style">{cert.styleName}</p> : null}

          <footer className="diploma-foot">
            <div className="diploma-sign">
              <span className="diploma-signLine" />
              <span>{cert.signedBy ?? 'Sensei'}</span>
              <small>Examinador</small>
            </div>
            <div className="diploma-meta">
              {issued ? <span>{issued}</span> : null}
              {folio ? <span>{folio}</span> : null}
              <span>Código {formatCertificateCode(cert.code)}</span>
              <small>Verifica en {diplomaUrl(cert.code)}</small>
            </div>
          </footer>
        </div>
      </article>
    </main>
  );
}
