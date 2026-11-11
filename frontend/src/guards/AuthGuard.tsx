import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { loginReturn } from '../platform/loginReturn';
import LoadingCard from '../components/ui/LoadingCard';
import type { JSX } from 'react';

type Props = {
  children: JSX.Element;
};

export default function AuthGuard({ children }: Props) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingCard />;

  if (!user) {
    const returnTo = loginReturn(location.pathname + location.search + location.hash);
    return <Navigate to="/login" state={returnTo ? { returnTo } : undefined} replace />;
  }

  return children;
}
