import type { PlayingRole } from '../types/gpl'

export const PLAYING_ROLES: PlayingRole[] = [
  'Batsman',
  'Bowler',
  'Wicket-Keeper',
  'All-Rounder',
]

const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5 MB
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const ALLOWED_LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']

export function validatePlayerPhoto(file: File): string | null {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
    return 'Profile photo must be a JPG, PNG, or WebP image.'
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Profile photo must be 5 MB or smaller.'
  }
  return null
}

export function validateTeamLogo(file: File): string | null {
  if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
    return 'Team logo must be a JPG, PNG, WebP, or SVG image.'
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Team logo must be 5 MB or smaller.'
  }
  return null
}

export function validateRegistrationInput(input: {
  fullName: string
  email: string
  password: string
}): string | null {
  if (input.fullName.trim().length < 2) {
    return 'Please enter your full name (at least 2 characters).'
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return 'Please enter a valid email address.'
  }
  if (input.password.length < 8) {
    return 'Password must be at least 8 characters long.'
  }
  return null
}

export function validatePlayerProfileInput(input: {
  fullName: string
  age: number
  playingRole: string
  hasPhoto: boolean
}): string | null {
  if (input.fullName.trim().length < 2) {
    return 'Full name must be at least 2 characters.'
  }
  if (!Number.isInteger(input.age) || input.age < 14 || input.age > 65) {
    return 'Age must be a whole number between 14 and 65.'
  }
  if (!PLAYING_ROLES.includes(input.playingRole as PlayingRole)) {
    return 'Please select a valid playing role.'
  }
  if (!input.hasPhoto) {
    return 'A player profile photograph is required.'
  }
  return null
}
