import { useEffect } from 'react';
import { CheckCircle2, Info, X, AlertCircle } from 'lucide-react';
import type { AuthFeedback } from '../types';

interface AuthToastProps {
  feedback: AuthFeedback | null;
  onDismiss: () => void;
}

export function AuthToast({ feedback, onDismiss }: AuthToastProps) {
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [feedback, onDismiss]);

  if (!feedback) return null;

  const styles =
    feedback.type === 'success'
      ? 'border-emerald-400/35 bg-[#101C18]/95 text-emerald-100'
      : feedback.type === 'error'
      ? 'border-[#D995A7]/40 bg-[#231017]/95 text-[#FCE8ED]'
      : 'border-[#C9A461]/40 bg-[#1A1216]/95 text-[#F5ECE0]';

  const Icon =
    feedback.type === 'success'
      ? CheckCircle2
      : feedback.type === 'error'
      ? AlertCircle
      : Info;

  return (
    <div
      className="fixed bottom-5 right-5 z-50 w-[calc(100vw-2.5rem)] max-w-md"
      role={feedback.type === 'error' ? 'alert' : 'status'}
      aria-live="polite"
    >
      <div
        className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 text-sm shadow-2xl backdrop-blur-md ${styles}`}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="flex-1 leading-relaxed">{feedback.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md p-1 opacity-75 hover:opacity-100 transition-opacity cursor-pointer"
          aria-label="Fermer la notification"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
