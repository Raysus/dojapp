import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import BiometricLockCard from './BiometricLockCard'

describe('BiometricLockCard', () => {
  it('explains that the browser cannot use the fingerprint', () => {
    render(<BiometricLockCard />)
    expect(
      screen.getByText('Se activa en la app instalada. En el navegador no está disponible.'),
    ).toBeInTheDocument()
  })
})
