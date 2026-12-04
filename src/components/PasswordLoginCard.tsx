import React, { useState } from 'react';
import { Eye, EyeOff, Lock, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface PasswordLoginCardProps {
  badge?: string;
  badgeIcon?: React.ReactNode;
  title: string;
  subtitle: string;
  theme?: 'light' | 'dark' | 'cream';
  allowRegister?: boolean;
  registerTabLabel?: string;
  loginTabLabel?: string;
  defaultLogin?: string;
  loginLabel?: string;
  loginPlaceholder?: string;
  verifyEmailOnRegister?: boolean;
  hideNameOnRegister?: boolean;
  footer?: React.ReactNode;
}

export function PasswordLoginCard({
  badge,
  badgeIcon,
  title,
  subtitle,
  theme = 'cream',
  allowRegister = true,
  registerTabLabel = 'Ro‘yxatdan o‘tish',
  loginTabLabel = 'Kirish',
  defaultLogin = '',
  loginLabel = 'Login yoki Email',
  loginPlaceholder = 'Masalan: burger1 yoki admin@food.uz',
  verifyEmailOnRegister = false,
  hideNameOnRegister = false,
  footer,
}: PasswordLoginCardProps) {
  const { signInWithPassword, registerWithPassword, authError, clearAuthError } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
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
      setLocalError('Login yoki emailni kiriting.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithPassword(loginInput, password);
      } else {
        await registerWithPassword(
          hideNameOnRegister ? 'Super Admin' : name,
          loginInput,
          password,
          verifyEmailOnRegister,
        );
      }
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
          {badge && (
            <div
              className={`flex items-center gap-2 text-xs font-bold mb-1.5 ${
                isDark ? 'text-emerald-400' : 'text-[#254432]'
              }`}
            >
              {badgeIcon}
              <span>{badge}</span>
            </div>
          )}
          <h1 className="text-2xl font-extrabold">{title}</h1>
          <p
            className={`text-sm mt-2 leading-relaxed ${
              isDark ? 'text-slate-300' : 'text-[#5B685E]'
            }`}
          >
            {subtitle}
          </p>
        </div>

        {allowRegister && (
          <div
            className={`grid grid-cols-2 p-1 rounded-xl ${
              isDark ? 'bg-slate-900 border border-slate-700' : 'bg-slate-100'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setLocalError(null);
                clearAuthError();
              }}
              className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                mode === 'login'
                  ? isDark
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-[#254432] shadow-sm'
                  : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {loginTabLabel}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setLocalError(null);
                clearAuthError();
              }}
              className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                mode === 'register'
                  ? isDark
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-[#254432] shadow-sm'
                  : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {registerTabLabel}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && !hideNameOnRegister && (
            <div>
              <label className={labelClass}>Ismingiz</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Masalan: Jasur Alimov"
                className={inputClass}
              />
            </div>
          )}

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
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kamida 6 ta belgi"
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
            <p
              className={`text-xs rounded-xl p-3 border ${
                isDark
                  ? 'text-red-200 bg-red-950/60 border-red-800/80'
                  : 'text-red-700 bg-red-50 border-red-200'
              }`}
            >
              {displayError}
            </p>
          )}

          <button type="submit" disabled={submitting} className={buttonClass}>
            {mode === 'login' ? <Lock className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
            {submitting
              ? 'Tekshirilmoqda...'
              : mode === 'login'
                ? 'Tizimga kirish'
                : registerTabLabel}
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
