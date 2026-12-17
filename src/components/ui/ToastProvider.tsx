import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

type ToastVariant = 'success' | 'error' | 'info'

interface ToastItem {
  id: string
  title: string
  description?: string
  variant: ToastVariant
}

interface ToastContextValue {
  toast: (opts: Omit<ToastItem, 'id'>) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback(
    (opts: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setItems((prev) => [...prev, { ...opts, id }])
      setTimeout(() => dismiss(id), 5000)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[90] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {items.map((item) => {
          const borderClass =
            item.variant === 'success'
              ? 'border-l-4 border-l-[#C7A35A] border-[#2E3033]'
              : item.variant === 'error'
                ? 'border-l-4 border-l-[#E53935] border-[#2E3033]'
                : 'border-l-4 border-l-[#F2F0E9] border-[#2E3033]'

          const Icon =
            item.variant === 'success'
              ? CheckCircle2
              : item.variant === 'error'
                ? AlertTriangle
                : Info

          const iconColor =
            item.variant === 'success'
              ? 'text-[#C7A35A]'
              : item.variant === 'error'
                ? 'text-[#E53935]'
                : 'text-[#F2F0E9]'

          return (
            <div
              key={item.id}
              className={`flex items-start gap-3 border bg-[#17181A]/95 p-4 shadow-2xl backdrop-blur-sm ${borderClass}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
              <div className="min-w-0 flex-1">
                <p className="font-condensed text-sm font-bold uppercase tracking-wider text-[#F2F0E9]">
                  {item.title}
                </p>
                {item.description && (
                  <p className="mt-1 text-xs leading-relaxed text-[#A3A096]">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="text-[#A3A096] transition-colors hover:text-[#F2F0E9]"
                aria-label="Close notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
