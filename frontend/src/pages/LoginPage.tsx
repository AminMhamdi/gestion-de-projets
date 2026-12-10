import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { loginSchema, type LoginInput } from '@gp/shared';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { homeFor } from '../auth/guards';
import { Alert } from '../components/Feedback';
import { Logo } from '../components/Layout';
import { SettingsMenu } from '../components/SettingsMenu';
import { Button, FieldShell, TextField } from '../components/ui';

export function LoginPage() {
  const { user, login, sessionMessage, clearSessionMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPwd, setShowPwd] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), mode: 'onTouched', defaultValues: { email: '', password: '' } });

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    clearSessionMessage();
    try {
      const u = await login(values);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== '/connexion' ? from : homeFor(u.role), { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Connexion impossible. Réessayez.');
    }
  });

  return (
    <div className="auth-page">
      <div className="auth-card glass">
        <div className="auth-card__settings">
          <SettingsMenu placement="down" />
        </div>
        <div className="brand">
          <Logo />
        </div>
        <h1 className="auth-title">Connexion</h1>
        <p className="auth-sub">Plateforme de gestion de projets et de tâches</p>
        <form className="stack" onSubmit={onSubmit} noValidate>
          {sessionMessage ? <Alert tone="warning">{sessionMessage}</Alert> : null}
          {serverError ? <Alert>{serverError}</Alert> : null}
          <TextField
            label="Adresse e-mail"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoFocus
            required
            error={errors.email?.message}
            {...register('email')}
          />
          <FieldShell label="Mot de passe" required error={errors.password?.message}>
            {({ id, describedBy }) => (
              <div style={{ position: 'relative' }}>
                <input
                  id={id}
                  className="input"
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="current-password"
                  aria-invalid={!!errors.password}
                  aria-describedby={describedBy}
                  style={{ paddingRight: 48 }}
                  {...register('password')}
                />
                <button
                  type="button"
                  className="btn btn--ghost btn--icon btn--sm"
                  style={{ position: 'absolute', right: 5, top: 5 }}
                  onClick={() => setShowPwd((s) => !s)}
                  aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            )}
          </FieldShell>
          <Button type="submit" variant="primary" block loading={isSubmitting} style={{ minHeight: 46, marginTop: 8 }}>
            {!isSubmitting ? <LogIn size={17} aria-hidden /> : null}
            Se connecter
          </Button>
        </form>
      </div>
    </div>
  );
}
