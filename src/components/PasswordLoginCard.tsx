import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BackButton } from './BackButton';

interface PasswordLoginCardProps {
  badge?: string;
  badgeIcon?: React.ReactNode;
  title: string;
  subtitle: string;
  theme?: 'light' | 'dark' | 'cream';
  defaultLogin?: string;
  loginLabel?: string;
  loginPlaceholder?: string;
  backHref?: string;
  footer?: React.ReactNode;
}

export function PasswordLoginCard({
  badge,
  badgeIcon,
  title,
  subtitle,
  theme = 'cream',
  defaultLogin = '',
  loginLabel = 'Login',
  loginPlaceholder = 'Masalan: oshmarkaz',
  backHref = '#/',
  footer,
}: PasswordLoginCardProps) {
  const { signInWithPassword, authError, clearAuthError } = useAuth();
  const [loginInput, setLoginInput] = useState(defaultLogin);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const isDark = theme === 'dark';

  const cardBg = isDark
    ? 'bg-[#1E293B] border-slate-700 text-slate-100'
    : theme === 'cream'
      ? 'bg-[#FFFEFA] border-[#E7E0D5] text-[#26352B]'
      : 'bg-white border-slate-200 text-slate-900';

  const outerBg = isDark
    ? 'bg-[#0F172A]'
    : theme === 'cream'
      ? 'bg-[#F5F1E9]'
      : 'bg-slate-50';

  const inputClass = isDark
    ? 'w-full h-11 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500'
    : 'w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#254432]';

  const labelClass = isDark
    ? 'block text-xs font-semibold text-slate-300 mb-1.5'
    : 'block text-xs font-semibold text-slate-600 mb-1.5';

  const buttonClass = isDark
    ? 'w-full h-11 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2'
    : 'w-full h-11 rounded-xl bg-[#254432] text-white text-sm font-bold hover:bg-[#1B3325] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setLocalError(null);
    clearAuthError();

    if (!loginInput.trim()) {
      setLocalError('Loginni kiriting.');
      return;
    }
    if (password.length < 4) {
      setLocalError('Parol kamida 4 ta belgidan iborat bo‘lishi kerak.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithPassword(loginInput, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div className={`min-h-screen ${outerBg} flex items-center justify-center p-6`}>
      <div className={`${cardBg} border rounded-2xl p-8 max-w-md w-full space-y-5`}>
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            {badge ? (
              <div
                className={`flex items-center gap-2 text-xs font-bold ${
                  isDark ? 'text-emerald-400' : 'text-[#254432]'
                }`}
              >
                {badgeIcon}
                <span>{badge}</span>
              </div>
            ) : (
              <span />
            )}
            <BackButton theme={theme} fallbackHref={backHref} />
          </div>
          <h1 className="text-2xl font-extrabold">{title}</h1>
          <p
            className={`text-sm mt-2 leading-relaxed ${
              isDark ? 'text-slate-300' : 'text-[#5B685E]'
            }`}
          >
            {subtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className={labelClass}>{loginLabel}</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={loginInput}
              onChange={(e) => setLoginInput(e.target.value)}
              placeholder={loginPlaceholder}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Parol</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Parolingizni kiriting"
                className={`${inputClass} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className={`absolute right-3 top-1/2 -translate-y-1/2 p-1 ${
                  isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-400 hover:text-slate-700'
                }`}
                aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {displayError && (
            <div
              className={`text-xs rounded-xl p-3 border ${
                isDark
                  ? 'text-red-200 bg-red-950/60 border-red-800/80'
                  : 'text-red-700 bg-red-50 border-red-200'
              }`}
            >
              {displayError}
            </div>
          )}

          <button type="submit" disabled={submitting} className={buttonClass}>
            <Lock className="w-4 h-4" />
            {submitting ? 'Tekshirilmoqda...' : 'Tizimga kirish'}
          </button>
        </form>

        {footer && (
          <div
            className={`pt-3 border-t flex items-center justify-between text-xs ${
              isDark
                ? 'border-slate-700 text-slate-400'
                : 'border-[#E7E0D5] text-[#5B685E]'
            }`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
