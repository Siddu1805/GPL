import { describe, expect, it } from 'vitest'
import {
  validatePlayerPhoto,
  validatePlayerProfileInput,
  validateRegistrationInput,
  validateTeamLogo,
} from '../validators'

describe('validators', () => {
  it('validates registration fields', () => {
    expect(
      validateRegistrationInput({
        fullName: 'A',
        email: 'bad-email',
        password: '123',
      }),
    ).toBeTruthy()

    expect(
      validateRegistrationInput({
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        password: 'strongpassword',
      }),
    ).toBeNull()
  })

  it('validates player profile fields and required portrait', () => {
    expect(
      validatePlayerProfileInput({
        fullName: 'Virat',
        age: 24,
        playingRole: 'Batsman',
        hasPhoto: false,
      }),
    ).toContain('photograph')

    expect(
      validatePlayerProfileInput({
        fullName: 'Virat',
        age: 24,
        playingRole: 'All-Rounder',
        hasPhoto: true,
      }),
    ).toBeNull()
  })

  it('validates player photo and team logo file types and sizes', () => {
    const validJpg = new File(['abc'], 'portrait.jpg', { type: 'image/jpeg' })
    const badPdf = new File(['abc'], 'doc.pdf', { type: 'application/pdf' })
    const validSvg = new File(['<svg/>'], 'crest.svg', { type: 'image/svg+xml' })

    expect(validatePlayerPhoto(validJpg)).toBeNull()
    expect(validatePlayerPhoto(badPdf)).toBeTruthy()
    expect(validateTeamLogo(validSvg)).toBeNull()
  })
})
