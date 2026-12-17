import { AlertTriangle, X } from 'lucide-react'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md border border-[#2E3033] bg-[#17181A] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center border ${
                danger
                  ? 'border-[#E53935]/50 bg-[#E53935]/10 text-[#E53935]'
                  : 'border-[#C7A35A]/50 bg-[#C7A35A]/10 text-[#C7A35A]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <h3 className="font-display text-2xl tracking-wider text-[#F2F0E9]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-[#A3A096] transition-colors hover:text-[#F2F0E9]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-[#A3A096]">{description}</p>

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#252628] pt-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="border border-[#2E3033] bg-[#101112] px-4 py-2 font-condensed text-xs font-bold uppercase tracking-widest text-[#F2F0E9] transition-colors hover:border-[#A3A096] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-5 py-2 font-condensed text-xs font-bold uppercase tracking-widest transition-colors disabled:opacity-50 ${
              danger
                ? 'bg-[#E53935] text-[#F2F0E9] hover:bg-[#c62828]'
                : 'bg-[#C7A35A] text-[#101112] hover:bg-[#d6b673]'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
