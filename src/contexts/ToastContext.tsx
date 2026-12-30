import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, CheckCircle2, AlertCircle, Info } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextType {
  toast: {
    success: (message: string) => void;
    error: (message: string) => void;
    info: (message: string) => void;
  };
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

const AUTO_DISMISS_MS = 4000;

const iconFor = (kind: ToastKind) => {
  if (kind === 'success') return <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />;
  if (kind === 'error') return <AlertCircle size={16} className="text-red-500 shrink-0" />;
  return <Info size={16} className="text-brand-500 shrink-0" />;
};

const borderFor = (kind: ToastKind) => {
  if (kind === 'success') return 'border-emerald-500/30';
  if (kind === 'error') return 'border-red-500/30';
  return 'border-border';
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const push = useCallback((kind: ToastKind, message: string) => {
    const id = nextId.current++;
    setToasts(prev => [...prev, { id, kind, message }]);
    window.setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
  }, [dismiss]);

  const value = React.useMemo<ToastContextType>(() => ({
    toast: {
      success: (m: string) => push('success', m),
      error: (m: string) => push('error', m),
      info: (m: string) => push('info', m),
    },
  }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}

      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 w-[calc(100%-2rem)] max-w-md pointer-events-none">
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={`pointer-events-auto flex items-start gap-2.5 w-full bg-card/95 backdrop-blur-md border ${borderFor(t.kind)} rounded-xl px-4 py-3 shadow-2xl`}
              role="status"
            >
              <div className="mt-0.5">{iconFor(t.kind)}</div>
              <p className="flex-1 text-sm text-text-primary leading-snug break-words">{t.message}</p>
              <button
                onClick={() => dismiss(t.id)}
                className="p-0.5 text-text-muted hover:text-text-primary transition-colors shrink-0"
                aria-label="Dismiss"
              >
                <X size={14} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
