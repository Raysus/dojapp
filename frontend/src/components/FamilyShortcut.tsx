import { useEffect, useState } from 'react';
import { getMyProfile } from '../services/users.service';
import { ActionRow } from './AppUi';
import { IconFamily } from './icons';

/** Entry to «Mi familia» for staff accounts that are also guardians of a student. */
export default function FamilyShortcut() {
  const [children, setChildren] = useState(0);

  useEffect(() => {
    let mounted = true;
    getMyProfile()
      .then(profile => mounted && setChildren(profile.children ?? 0))
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  if (!children) return null;
  return (
    <div className="actionList">
      <ActionRow
        to="/familia"
        icon={<IconFamily />}
        title="Mi familia"
        detail={`Eres apoderado/a de ${children === 1 ? 'un alumno' : `${children} alumnos`}.`}
      />
    </div>
  );
}
