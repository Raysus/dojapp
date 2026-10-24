import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DojoTeamPage from './DojoTeamPage'
import * as team from '../services/team.service'

vi.mock('../services/team.service', () => ({
  listTeam: vi.fn(),
  addInstructor: vi.fn(),
  resendInstructorInvite: vi.fn(),
  removeInstructor: vi.fn(),
}))

const sensei: team.TeamMember = {
  id: 'u1',
  name: 'Paola',
  email: 'paola@dojo.cl',
  role: 'PROFESSOR',
  signedIn: true,
}
const instructor: team.TeamMember = {
  id: 'u2',
  name: 'Ana',
  email: 'ana@dojo.cl',
  role: 'INSTRUCTOR',
  signedIn: false,
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/dojos/d1/equipo']}>
      <Routes>
        <Route path="/dojos/:dojoId/equipo" element={<DojoTeamPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DojoTeamPage', () => {
  beforeEach(() => {
    vi.mocked(team.listTeam).mockReset().mockResolvedValue([sensei, instructor])
    vi.mocked(team.addInstructor).mockReset()
    vi.mocked(team.removeInstructor).mockReset().mockResolvedValue(undefined)
  })

  it('invites a new instructor', async () => {
    vi.mocked(team.addInstructor).mockResolvedValue({ id: 'u3', invitation: 'sent' })
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: '+ Instructor' }))
    await userEvent.type(screen.getByLabelText('Nombre'), 'Diego')
    await userEvent.type(screen.getByLabelText('Correo'), 'diego@dojo.cl')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar al equipo' }))

    expect(team.addInstructor).toHaveBeenCalledWith('d1', { name: 'Diego', email: 'diego@dojo.cl' })
    expect(await screen.findByText('Instructor agregado. Se envió un correo para crear su contraseña.')).toBeInTheDocument()
  })

  it('lets the sensei remove instructors but not themselves', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderPage()

    expect(await screen.findByText('Ana')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Quitar' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Reenviar invitación' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Quitar' }))

    expect(team.removeInstructor).toHaveBeenCalledWith('d1', 'u2')
    expect(await screen.findByText('Ana ya no es parte del equipo.')).toBeInTheDocument()
  })
})
