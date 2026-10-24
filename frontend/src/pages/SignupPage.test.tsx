import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SignupPage from './SignupPage'
import * as auth from '../services/auth.service'
import * as billing from '../services/billing.service'
import * as setup from '../services/dojoSetup.service'

const login = vi.fn()
let currentUser: { sub: string; role: string; email: string } | null = null

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: currentUser, login, loading: false }),
}))

vi.mock('../components/PublicShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('../services/auth.service', () => ({
  listSignupStyles: vi.fn(),
  signupRequest: vi.fn(),
}))

vi.mock('../services/billing.service', () => ({
  listPublicPlans: vi.fn(),
}))

vi.mock('../services/dojoSetup.service', () => ({
  createMySchool: vi.fn(),
}))

const plan = (slug: string, name: string, priceCents: number, requiresQuote = false) => ({
  slug,
  name,
  description: null,
  maxActiveStudents: 10,
  priceCents,
  currency: 'CLP',
  requiresQuote,
  highlighted: false,
  features: [],
})

function Where() {
  const location = useLocation()
  return <p>Estás en {location.pathname + location.search}</p>
}

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/crear-escuela" element={<SignupPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function fillForm() {
  await userEvent.type(await screen.findByLabelText('Tu nombre'), 'Paola Riquelme')
  await userEvent.type(screen.getByLabelText('Correo'), 'paola@dojo.cl')
  await userEvent.type(screen.getByLabelText(/^Contraseña/), 'clave-segura')
  await userEvent.type(screen.getByLabelText('Nombre de la escuela'), 'Kaizen Ñuñoa')
  await userEvent.selectOptions(screen.getByLabelText(/^Arte marcial/), 'Karate')
  await userEvent.click(screen.getByRole('checkbox'))
}

describe('SignupPage', () => {
  beforeEach(() => {
    currentUser = null
    login.mockReset().mockReturnValue({ sub: 'u1', role: 'PROFESSOR' })
    vi.mocked(auth.signupRequest).mockReset()
    vi.mocked(auth.listSignupStyles).mockResolvedValue([{ id: 'style-1', name: 'Karate' }])
    vi.mocked(billing.listPublicPlans).mockResolvedValue([
      plan('dojo', 'Hajime', 0),
      plan('escuela', 'Escuela', 20900),
      plan('organizacion', 'Organización', 0, true),
    ])
  })

  it('creates the school on the chosen plan and sends the sensei to pay it', async () => {
    vi.mocked(auth.signupRequest).mockResolvedValue({
      access_token: 'a',
      refresh_token: 'r',
      dojoId: 'd1',
      next: 'checkout',
      planSlug: 'escuela',
    })
    renderPage('/crear-escuela?plan=escuela')

    await fillForm()
    expect(screen.queryByRole('option', { name: /Organización/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Crear escuela y pagar' }))

    expect(auth.signupRequest).toHaveBeenCalledWith({
      name: 'Paola Riquelme',
      email: 'paola@dojo.cl',
      password: 'clave-segura',
      dojoName: 'Kaizen Ñuñoa',
      styleId: 'style-1',
      acceptTerms: true,
      planSlug: 'escuela',
    })
    expect(login).toHaveBeenCalled()
    expect(await screen.findByText('Estás en /dojos/d1/plan?elegir=escuela')).toBeInTheDocument()
  })

  it('starts on the free plan and lands on the school panel', async () => {
    vi.mocked(auth.signupRequest).mockResolvedValue({
      access_token: 'a',
      refresh_token: 'r',
      dojoId: 'd1',
      next: 'setup',
      planSlug: 'dojo',
    })
    renderPage('/crear-escuela')

    await fillForm()
    expect(screen.getByText(/No requiere tarjeta/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Crear escuela' }))

    expect(await screen.findByText('Estás en /professor/dojos/d1')).toBeInTheDocument()
  })

  it('shows why the school could not be created', async () => {
    vi.mocked(auth.signupRequest).mockRejectedValue(
      Object.assign(new Error('conflict'), {
        isAxiosError: true,
        response: { status: 409, data: { message: 'Ese correo ya tiene una cuenta en Dojirapp.' } },
      }),
    )
    renderPage('/crear-escuela')

    await fillForm()
    await userEvent.click(screen.getByRole('button', { name: 'Crear escuela' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ese correo ya tiene una cuenta en Dojirapp.')
    expect(login).not.toHaveBeenCalled()
  })

  it('lets a signed-in professor open a school without a new account', async () => {
    currentUser = { sub: 'u1', role: 'PROFESSOR', email: 'sensei@dojo.cl' }
    vi.mocked(setup.createMySchool).mockResolvedValue({ dojoId: 'd2', next: 'setup', planSlug: 'dojo' })
    renderPage('/crear-escuela')

    await userEvent.type(await screen.findByLabelText('Nombre de la escuela'), 'Isshin Maipú')
    expect(screen.queryByLabelText('Tu nombre')).not.toBeInTheDocument()
    expect(screen.getByText('sensei@dojo.cl')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText(/^Arte marcial/), 'Karate')
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Crear escuela' }))

    expect(setup.createMySchool).toHaveBeenCalledWith({
      dojoName: 'Isshin Maipú',
      styleId: 'style-1',
      acceptTerms: true,
      planSlug: 'dojo',
    })
    expect(auth.signupRequest).not.toHaveBeenCalled()
    expect(login).not.toHaveBeenCalled()
    expect(await screen.findByText('Estás en /professor/dojos/d2')).toBeInTheDocument()
  })

  it('lists martial arts and asks for the style only when the art has several', async () => {
    vi.mocked(auth.listSignupStyles).mockResolvedValue([
      { id: 'shotokan', name: 'Shotokan', art: 'Karate' },
      { id: 'goju', name: 'Goju-ryu', art: 'Karate' },
      { id: 'judo', name: 'Judo', art: 'Judo' },
    ])
    renderPage('/crear-escuela')

    const art = await screen.findByLabelText(/^Arte marcial/)
    expect([...art.querySelectorAll('option')].map(option => option.textContent)).toEqual([
      'Elige uno',
      'Judo',
      'Karate',
    ])
    expect(screen.queryByLabelText('Estilo')).not.toBeInTheDocument()

    await userEvent.selectOptions(art, 'Karate')
    await userEvent.selectOptions(screen.getByLabelText('Estilo'), 'Shotokan')

    await userEvent.selectOptions(art, 'Judo')
    expect(screen.queryByLabelText('Estilo')).not.toBeInTheDocument()
  })

  it('does not offer a school to a student account', async () => {
    currentUser = { sub: 'u1', role: 'STUDENT', email: 'alumno@dojo.cl' }
    renderPage('/crear-escuela')

    expect(screen.getByText('alumno@dojo.cl')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a mi panel' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Nombre de la escuela')).not.toBeInTheDocument()
  })
})
