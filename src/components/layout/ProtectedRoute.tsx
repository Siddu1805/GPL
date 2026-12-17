import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import type { UserRole } from '../../types/gpl'
import { CardSkeleton } from '../ui/Skeleton'

export function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: UserRole[]
  children: ReactNode
}) {
  const { loading, user, profile } = useAuth()

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <CardSkeleton />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/auth" replace />
  }

  if (allowedRoles && profile && !allowedRoles.includes(profile.role)) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
