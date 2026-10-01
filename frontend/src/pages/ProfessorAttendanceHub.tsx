import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { ActionRow } from '../components/AppUi';
import { IconCheck, IconDojo } from '../components/icons';
import { getMyDojos } from '../services/dojos.service';
import { getCurrentDojo } from '../platform/currentDojo';

type Dojo = { id: string; name: string };

export default function ProfessorAttendanceHub() {
  const [dojos, setDojos] = useState<Dojo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getMyDojos()
      .then(data => setDojos(data ?? []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingCard message="Cargando escuelas…" />;
  if (dojos.length === 1) return <Navigate to={`/dojos/${dojos[0].id}/attendance`} replace />;

  const lastId = getCurrentDojo()?.id;

  return (
    <div className="screen">
      <PageHeader title="Asistencia" subtitle="Elige la escuela donde vas a pasar lista." />

      {dojos.length === 0 ? (
        <EmptyState
          icon={<IconDojo />}
          title="No tienes escuelas asignadas"
          description="Pide a un administrador que te asigne a una escuela."
        />
      ) : (
        <div className="actionList">
          {dojos.map(dojo => (
            <ActionRow
              key={dojo.id}
              to={`/dojos/${dojo.id}/attendance`}
              icon={<IconCheck />}
              tone={dojo.id === lastId ? 'gold' : 'default'}
              title={dojo.name}
              detail={dojo.id === lastId ? 'Última abierta · Pasar lista' : 'Pasar lista'}
            />
          ))}
        </div>
      )}
    </div>
  );
}
