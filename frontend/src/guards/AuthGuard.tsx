import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { qrLoginReturn } from '../platform/qrLoginReturn';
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
    const qrReturnTo = qrLoginReturn(location.pathname + location.search + location.hash);
    return <Navigate to="/login" state={qrReturnTo ? { qrReturnTo } : undefined} replace />;
  }

  return children;
}
