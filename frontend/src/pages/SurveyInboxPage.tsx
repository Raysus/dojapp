import { Link, useSearchParams } from "react-router-dom";
import { FamilySurveys } from "../components/FamilySurveys";
import PageHeader from "../components/ui/PageHeader";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

export default function SurveyInboxPage() {
  useDocumentTitle();
  const [params] = useSearchParams();
  const dojoId = params.get("dojo") ?? "";
  const valid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      dojoId,
    );
  return (
    <div className="stack">
      <PageHeader
        title="Encuestas de tu escuela"
        subtitle="Consulta y responde desde tu propia cuenta."
      />
      {valid ? (
        <FamilySurveys key={dojoId} dojoId={dojoId} />
      ) : (
        <section className="card stack">
          <p>
            El enlace no identifica una escuela válida. Abre las encuestas desde
            tu cuenta o solicita un enlace actualizado.
          </p>
        </section>
      )}
      <Link className="button secondary" to="/">
        Volver al inicio
      </Link>
    </div>
  );
}
