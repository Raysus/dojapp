import { useSearchParams } from 'react-router-dom';
import { ExamTheoryPanel } from '../components/ExamTheoryPanel';
import PageHeader from '../components/ui/PageHeader';
export default function TheoryDraftPage() {
  const [params] = useSearchParams();
  const dojo = params.get('dojo'),
    student = params.get('alumno');
  return (
    <div className="stack">
      <PageHeader
        title="Evaluación y borrador"
        subtitle="Prepara el cuestionario con conexión antes de salir. Solo la cuenta que lo preparó puede continuar las respuestas guardadas en este dispositivo."
      />
      {dojo && student ? (
        <ExamTheoryPanel dojoId={dojo} studentId={student} />
      ) : (
        <p>Abre el enlace desde la evaluación del alumno para elegir su cuestionario.</p>
      )}
    </div>
  );
}
