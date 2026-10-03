import { useRef, useState } from 'react'
import { FileUp, Loader2 } from 'lucide-react'

/**
 * Drag-and-drop upload target for documents.
 *
 * The visible dropzone is a `<label>` wired to a visually hidden file input, so
 * clicking, keyboard focus and screen readers all reach the same control
 * without a nested button. Dropped files go through the same `onFiles` callback
 * as a picked file, so validation is identical either way.
 */
export function DocumentUpload({
  onFiles,
  isUploading = false,
  disabled = false,
  label = 'Drop a file here, or browse',
  hint,
  accept = '.pdf,.png,.jpg,.jpeg,.tif,.tiff,.txt,.doc,.docx',
  compact = false,
}: {
  onFiles: (files: File[]) => void
  isUploading?: boolean
  disabled?: boolean
  label?: string
  hint?: string
  accept?: string
  compact?: boolean
}) {
  const [isDragging, setIsDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function reset() {
    setIsDragging(false)
    // Allows re-selecting the same file after a failed upload.
    if (inputRef.current) inputRef.current.value = ''
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault()
    reset()
    if (disabled || isUploading) return
    const files = Array.from(event.dataTransfer.files ?? [])
    if (files.length > 0) onFiles(files)
  }

  return (
    <label
      className={`dropzone${compact ? ' dropzone--compact' : ''}${
        isDragging ? ' is-dragging' : ''
      }${disabled ? ' is-disabled' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        if (!disabled && !isUploading) setIsDragging(true)
      }}
      onDragLeave={(event) => {
        // Only clear when the pointer genuinely leaves the zone, not when it
        // crosses a child element.
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          setIsDragging(false)
        }
      }}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        className="visually-hidden"
        multiple
        accept={accept}
        disabled={disabled || isUploading}
        aria-label={label}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          reset()
          if (files.length > 0) onFiles(files)
        }}
      />

      <span className="dropzone__icon" aria-hidden="true">
        {isUploading ? <Loader2 size={18} className="spin" /> : <FileUp size={18} />}
      </span>

      <span className="dropzone__label">{isUploading ? 'Uploading…' : label}</span>

      {hint ? <span className="dropzone__hint">{hint}</span> : null}
    </label>
  )
}
