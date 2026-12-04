import { ArrowLeft } from 'lucide-react';
import { goBack } from '../lib/navigation';

interface BackButtonProps {
  fallbackHref?: string;
  onClick?: () => void;
  label?: string;
  theme?: 'light' | 'cream' | 'dark';
  className?: string;
}

export function BackButton({
  fallbackHref = '#/',
  onClick,
  label = 'Orqaga',
  theme = 'light',
  className = '',
}: BackButtonProps) {
  const themeClass =
    theme === 'dark'
      ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700 hover:text-white rounded-xl'
      : theme === 'cream'
        ? 'border-[#D8D1C4] bg-[#FFFEFA] text-[#26352B] hover:bg-[#EAE4D8] rounded-xl'
        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-lg';

  return (
    <button
      type="button"
      onClick={() => {
        if (onClick) onClick();
        else goBack(fallbackHref);
      }}
      className={`px-3 py-1.5 border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${themeClass} ${className}`}
      aria-label={label}
    >
      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
