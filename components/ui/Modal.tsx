'use client'

import { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title?: string
  children: React.ReactNode
  width?: string
}

export default function Modal({ open, onClose, title, children, width = 'max-w-lg' }: ModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    if (open) document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50"
            style={{ background: 'rgba(3,6,14,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' }}
            onClick={onClose}
          />

          {/* Panel */}
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className={`w-full ${width} max-h-[90vh] overflow-y-auto p-6`}
              style={{
                background: 'rgba(5,8,20,0.92)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                border: '1px solid rgba(200,160,72,0.20)',
                borderRadius: '20px',
                boxShadow: '0 24px 80px rgba(0,0,0,0.88), 0 0 0 1px rgba(200,160,72,0.06), 0 0 50px rgba(200,160,72,0.05)',
              }}
              onClick={e => e.stopPropagation()}
            >
              {title && (
                <div className="flex items-center justify-between mb-5 pb-4" style={{ borderBottom: '1px solid rgba(200,160,72,0.12)' }}>
                  <h2
                    className="font-brand text-2xl tracking-wider"
                    style={{ color: '#C8A048', textShadow: '0 0 20px rgba(200,160,72,0.4), 0 0 50px rgba(200,160,72,0.12)' }}
                  >
                    {title.toUpperCase()}
                  </h2>
                  <button
                    onClick={onClose}
                    className="p-1.5 rounded-lg transition-colors"
                    style={{ color: 'rgba(130,160,200,0.5)', background: 'rgba(200,160,72,0.06)', border: '1px solid rgba(200,160,72,0.12)' }}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {children}
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  )
}
