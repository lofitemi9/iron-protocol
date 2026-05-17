import { InputHTMLAttributes, TextareaHTMLAttributes } from 'react'

const fieldStyle: React.CSSProperties = {
  background: 'rgba(8,12,28,0.88)',
  backdropFilter: 'blur(12px)',
  WebkitBackdropFilter: 'blur(12px)',
  border: '1px solid rgba(200,160,72,0.16)',
  borderRadius: '10px',
  color: 'rgba(150,174,202,0.9)',
  fontFamily: 'inherit',
  fontWeight: 500,
  width: '100%',
  transition: 'border-color 0.2s, box-shadow 0.2s',
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
}

export function Input({ label, error, className = '', style, ...props }: InputProps) {
  return (
    <div className="w-full">
      {label && (
        <label
          className="block text-xs font-bold mb-1.5 tracking-wider uppercase"
          style={{ color: 'rgba(200,160,72,0.55)', letterSpacing: '0.10em' }}
        >
          {label}
        </label>
      )}
      <input
        className={`px-3 py-2.5 text-sm outline-none ${className}`}
        style={{ ...fieldStyle, ...style }}
        onFocus={e => {
          e.currentTarget.style.borderColor = '#C8A048'
          e.currentTarget.style.boxShadow = '0 0 0 3px rgba(200,160,72,0.12), 0 0 16px rgba(200,160,72,0.08)'
        }}
        onBlur={e => {
          e.currentTarget.style.borderColor = 'rgba(200,160,72,0.16)'
          e.currentTarget.style.boxShadow = 'none'
        }}
        {...props}
      />
      {error && <p className="text-xs mt-1" style={{ color: '#C86070' }}>{error}</p>}
    </div>
  )
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  error?: string
}

export function Textarea({ label, error, className = '', style, ...props }: TextareaProps) {
  return (
    <div className="w-full">
      {label && (
        <label
          className="block text-xs font-bold mb-1.5 tracking-wider uppercase"
          style={{ color: 'rgba(200,160,72,0.55)', letterSpacing: '0.10em' }}
        >
          {label}
        </label>
      )}
      <textarea
        className={`px-3 py-2.5 text-sm outline-none ${className}`}
        style={{ ...fieldStyle, ...style }}
        onFocus={e => {
          e.currentTarget.style.borderColor = '#C8A048'
          e.currentTarget.style.boxShadow = '0 0 0 3px rgba(200,160,72,0.12), 0 0 16px rgba(200,160,72,0.08)'
        }}
        onBlur={e => {
          e.currentTarget.style.borderColor = 'rgba(200,160,72,0.16)'
          e.currentTarget.style.boxShadow = 'none'
        }}
        {...props}
      />
      {error && <p className="text-xs mt-1" style={{ color: '#C86070' }}>{error}</p>}
    </div>
  )
}

export default Input
