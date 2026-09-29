import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import TatamiBoard from './TatamiBoard';

const items = [
  {
    userId: 'a',
    name: 'Tomás Díaz',
    present: false,
    late: false,
    medicalNotes: 'Asma: inhalador en la mochila',
    emergencyName: 'Mamá · Carolina',
    emergencyPhone: '+56 9 1111 2222',
  },
  { userId: 'b', name: 'Ana Pérez', present: true, late: false },
];

function renderBoard() {
  return render(
    <TatamiBoard
      date="2026-09-29"
      className="Adultos · 19:30–21:00"
      items={items}
      loading={false}
      error={null}
      online={false}
      pendingSync={false}
      onMark={vi.fn()}
      onExit={vi.fn()}
    />,
  );
}

describe('TatamiBoard', () => {
  it('shows the class being taught', () => {
    renderBoard();
    expect(screen.getByRole('heading', { name: 'Adultos · 19:30–21:00' })).toBeInTheDocument();
    expect(screen.getByText(/1\/2 presentes/)).toBeInTheDocument();
  });

  it('opens health notes and a call button without internet', async () => {
    renderBoard();
    expect(screen.queryByRole('button', { name: /Salud y contacto de emergencia de Ana/ })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /Salud y contacto de emergencia de Tomás/ }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Asma: inhalador en la mochila');
    expect(screen.getByRole('link', { name: /Llamar a Mamá · Carolina/ })).toHaveAttribute(
      'href',
      'tel:+56911112222',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the class plan with its minute ranges', async () => {
    render(
      <TatamiBoard
        date="2026-09-29"
        items={items}
        loading={false}
        error={null}
        online={false}
        pendingSync={false}
        onMark={vi.fn()}
        onExit={vi.fn()}
        classPlan={{
          date: '2026-09-29',
          slotId: 's1',
          classMinutes: 90,
          history: [],
          plan: {
            id: 'p1',
            title: 'Heian Shodan',
            focus: null,
            totalMinutes: 30,
            updatedAt: '',
            timesUsed: 0,
            lastUsed: null,
            blocks: [
              { kind: 'WARMUP', minutes: 10, notes: '' },
              { kind: 'KATA', minutes: 20, notes: 'Heian Shodan por partes' },
            ],
          },
        }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('30 de 90 min · sobran 60');
    expect(dialog).toHaveTextContent('10–30′');
    expect(dialog).toHaveTextContent('Heian Shodan por partes');
  });

  it('hides the plan button when the class has no plan', () => {
    renderBoard();
    expect(screen.queryByRole('button', { name: 'Plan' })).toBeNull();
  });
});
