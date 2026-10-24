import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import ResetPasswordPage from './ResetPasswordPage';
const f = vi.hoisted(() => ({ check: vi.fn(), reset: vi.fn(), navigate: vi.fn() }));
vi.mock('../services/auth.service', () => ({ checkPasswordToken: f.check, resetPasswordRequest: f.reset }));
vi.mock('react-router-dom', async original => ({ ...await original<typeof import('react-router-dom')>(), useNavigate: () => f.navigate }));
vi.mock('../components/PublicShell', () => ({ default: ({children}: {children: React.ReactNode}) => <main>{children}</main> }));
beforeEach(() => { f.check.mockResolvedValue({ purpose: 'RESET', name: 'QA', email: 'qa@example.invalid' }); f.reset.mockResolvedValue({ email: 'qa@example.invalid' }); });
const view = (path = '/restablecer?token=disposable-qa') => render(<MemoryRouter initialEntries={[path]}><ResetPasswordPage /></MemoryRouter>);
async function submit(password = 'Valid-password-123', confirm = password) {
  view(); await screen.findByRole('button', { name: /Guardar contraseña|Crear contraseña/ });
  fireEvent.change(screen.getByLabelText(/Contraseña \(mín/), { target: { value: password } }); fireEvent.change(screen.getByLabelText('Repite la contraseña'), { target: { value: confirm } });
  fireEvent.submit(screen.getByRole('button', { name: /Guardar contraseña|Crear contraseña/ }).closest('form')!);
}
it('does not contact the API without a link and offers recovery', async () => {
  view('/restablecer'); expect(await screen.findByRole('alert')).toHaveTextContent('Falta el enlace'); expect(f.check).not.toHaveBeenCalled(); expect(screen.getByRole('link', { name: 'Pedir un enlace nuevo' })).toHaveAttribute('href','/recuperar');
});
it.each([['generic','El enlace no es válido o ya venció.'],['server','Enlace utilizado']])('blocks a %s invalid link', async (kind, text) => {
  f.check.mockRejectedValueOnce(kind === 'server' ? Object.assign(Error(), { isAxiosError: true, response: { data: { message: text } } }) : Error('expired')); view(); expect(await screen.findByRole('alert')).toHaveTextContent(text); expect(screen.queryByRole('button',{name:'Guardar contraseña'})).not.toBeInTheDocument();
});
it('validates length and confirmation without attempting a reset', async () => {
  await submit('short'); expect(await screen.findByRole('alert')).toHaveTextContent('al menos'); expect(f.reset).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Contraseña \(mín/),{target:{value:'Valid-password-123'}}); fireEvent.submit(screen.getByRole('button',{name:'Guardar contraseña'}).closest('form')!); expect(screen.getByRole('alert')).toHaveTextContent('no coinciden');
});
it.each(['RESET','INVITE'])('returns to login after a successful %s without keeping the token in the URL', async purpose => {
  f.check.mockResolvedValueOnce({ purpose, name:'QA', email:'qa@example.invalid' }); await submit(); await waitFor(()=>expect(f.navigate).toHaveBeenCalledWith('/login',{replace:true,state:{email:'qa@example.invalid',notice:purpose==='INVITE'?'Cuenta activada. Inicia sesión con tu correo y la contraseña que elegiste.':'Contraseña actualizada. Entra con la nueva.'}})); expect(f.reset).toHaveBeenCalledWith('disposable-qa','Valid-password-123');
});
it('keeps the form available after a save failure',async()=>{f.reset.mockRejectedValueOnce(Error('offline'));await submit();expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar');expect(screen.getByRole('button',{name:'Guardar contraseña'})).toBeEnabled();expect(f.navigate).not.toHaveBeenCalled();});
it('ignores token validation that completes after unmount',async()=>{let finish!: (value:{purpose:string;email:string})=>void;f.check.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));const instance=view();instance.unmount();await act(async()=>finish({purpose:'RESET',email:'qa@example.invalid'}));expect(f.navigate).not.toHaveBeenCalled();});
