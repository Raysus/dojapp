import { useCallback } from 'react';
import { useAuth } from '../auth/AuthContext';
import { getMyProfile } from '../services/users.service';
import { useAsyncResource } from './useAsyncResource';

export function useSchoolManager(dojoId?: string) {
  const userId = useAuth().user?.sub;
  const load = useCallback(async () => {
    const profile = await getMyProfile();
    return profile.id === userId && profile.dojos.some(dojo => dojo.id === dojoId && dojo.role === 'PROFESSOR');
  }, [dojoId, userId]);
  const { data } = useAsyncResource(load, !!dojoId && !!userId);
  return data === true;
}
