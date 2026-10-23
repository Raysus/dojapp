import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import AuthGuard from './AuthGuard';
import RoleGuard from './RoleGuard';
import { renderWithProviders, seedAuthToken } from '../test/test-utils';
function routes(
  role: 'PROFESSOR' | Array<'ADMIN' | 'PROFESSOR'>,
  authenticated: boolean,
) {
  const content = (
    <RoleGuard role={role}>
      <div>Gestión privada</div>
    </RoleGuard>
  );
  return (
    <Routes>
      <Route
        path="/private"
        element={authenticated ? <AuthGuard>{content}</AuthGuard> : content}
      />
      <Route path="/login" element={<div>Iniciar sesión</div>} />
      <Route path="/unauthorized" element={<div>Sin permiso</div>} />
    </Routes>
  );
}
describe('RoleGuard', () => {
  it('redirects an anonymous user to login', async () => {
    renderWithProviders(routes('PROFESSOR', false), { route: '/private' });
    expect(await screen.findByText('Iniciar sesión')).toBeInTheDocument();
  });
  it.each([{ role: 'PROFESSOR' }, { role: ['ADMIN', 'PROFESSOR'] }] as const)(
    'accepts a permitted professor (%j)',
    async ({ role }) => {
      seedAuthToken({
        sub: 'prof',
        email: 'prof@example.test',
        role: 'PROFESSOR',
      });
      renderWithProviders(
        routes(typeof role === 'string' ? role : [...role], true),
        { route: '/private' },
      );
      expect(await screen.findByText('Gestión privada')).toBeInTheDocument();
    },
  );
  it('rejects a student without rendering privileged content', async () => {
    seedAuthToken({
      sub: 'student',
      email: 'student@example.test',
      role: 'STUDENT',
    });
    renderWithProviders(routes('PROFESSOR', true), { route: '/private' });
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    expect(screen.queryByText('Gestión privada')).not.toBeInTheDocument();
  });
});
