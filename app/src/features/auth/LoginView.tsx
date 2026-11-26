import React, { useState } from 'react';
import { Logo } from '../../components/brand/Logo';
import { useDesktopWindow, WindowControls } from '../../components/layout/windowChrome';
import { Button, Icon, Input } from '../../components/ui';
import { apiFetch, ApiError } from '../../services/api/client';
import { useI18n } from '../../services/i18n';
import { useOptionalTheme } from '../../services/theme/ThemeContext';
import type { AuthAccount } from '../startup/boot';
import styles from './Auth.module.css';

type AuthMode = 'signin' | 'signup';

interface AuthResponse {
  ok?: boolean;
  user?: AuthAccount | null;
}

export function LoginView({
  defaultMode = 'signin',
  localMode = false,
  onSuccess,
}: {
  defaultMode?: AuthMode;
  localMode?: boolean;
  onSuccess: (user?: AuthAccount | null) => void;
}) {
  const { t } = useI18n();
  const themeCtx = useOptionalTheme();
  const win = useDesktopWindow();
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const switchMode = (next: AuthMode) => {
    if (busy || next === mode) return;
    setMode(next);
    setError('');
  };

  const canSubmit =
    mode === 'signup'
      ? Boolean(displayName.trim() && email.trim() && password.length >= 8)
      : Boolean(password);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !canSubmit) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'signup') {
        const res = await apiFetch<AuthResponse>('/api/signup', {
          method: 'POST',
          body: {
            display_name: displayName.trim(),
            email: email.trim(),
            password,
          },
          timeoutMs: 15_000,
        });
        setPassword('');
        onSuccess(res?.user ?? null);
      } else {
        const payload = email.trim() ? { email: email.trim(), password } : { password };
        const res = await apiFetch<AuthResponse>('/api/login', {
          method: 'POST',
          body: payload,
          timeoutMs: 15_000,
        });
        setPassword('');
        onSuccess(res?.user ?? null);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : mode === 'signup'
            ? t('Gagal membuat akun. Coba lagi.')
            : t('Gagal masuk. Coba lagi.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const themeIcon = themeCtx
    ? themeCtx.theme === 'system'
      ? 'laptop'
      : themeCtx.resolvedTheme === 'dark'
        ? 'moon'
        : 'sun'
    : 'sun';
  const themeTitle = themeCtx
    ? themeCtx.theme === 'system'
      ? t('Tema: Otomatis (Mengikuti Sistem)')
      : themeCtx.theme === 'dark'
        ? t('Tema: Gelap')
        : t('Tema: Terang')
    : '';

  return (
    <div className={styles.shell}>
      <header
        className={styles.topBar}
        data-chrome={win ? '' : undefined}
        data-platform={win?.platform}
        aria-label={win ? t('Bilah judul aplikasi') : undefined}
        onMouseDown={win?.onDragMouseDown}
      >
        <div className={styles.brand}>
          <Logo variant="mark" tile size={34} />
          <span className={styles.brandName}>stuby</span>
        </div>

        <div className={styles.topRight}>
          {themeCtx && (
            <button
              type="button"
              onClick={themeCtx.toggleTheme}
              className={styles.roundBtn}
              aria-label={themeTitle}
              title={themeTitle}
            >
              <Icon name={themeIcon} size={17} />
            </button>
          )}
          {win && <WindowControls win={win} />}
        </div>
      </header>

      <main className={styles.screen} aria-labelledby="login-title">
        <div className={styles.bento}>
          <aside className={styles.showcase} aria-hidden="false">
            <div className={styles.showcaseBrand}>
              <span className={styles.pandaTile}>
                <Logo variant="mark" tile size={64} />
              </span>
              <span className={styles.wordmark}>stuby</span>
            </div>

            <p className={styles.tagline}>{t('Ruang belajar pribadimu, cepat dan siap offline.')}</p>

            <ul className={styles.pillars}>
              <li className={styles.pillar}>
                <span className={`${styles.pillarIcon} ${styles.pillarLeaf}`} aria-hidden="true">
                  <Icon name="book" size={18} />
                </span>
                <span>{t('Data belajar tersimpan di perangkat')}</span>
              </li>
              <li className={styles.pillar}>
                <span className={`${styles.pillarIcon} ${styles.pillarSun}`} aria-hidden="true">
                  <Icon name="shield" size={18} />
                </span>
                <span>{t('Akun terpisah & aman dengan Argon2id')}</span>
              </li>
              <li className={styles.pillar}>
                <span className={`${styles.pillarIcon} ${styles.pillarCream}`} aria-hidden="true">
                  <Icon name="globe" size={18} />
                </span>
                <span>{t('Metadata sinkronisasi siap untuk Supabase')}</span>
              </li>
            </ul>
          </aside>

          <form className={styles.card} onSubmit={submit} noValidate>
            <div className={styles.cardTop}>
              <div className={styles.mobileBrand}>
                <Logo variant="mark" tile size={40} />
                <span className={styles.mobileWordmark}>stuby</span>
              </div>
              <span className={styles.syncPill}>
                <Icon name="shield" size={14} aria-hidden="true" />
                {localMode ? t('Lokal · Siap Supabase') : t('Siap sinkronisasi cloud')}
              </span>
            </div>

            <div className={styles.modeTabs} role="tablist" aria-label={t('Pilih mode akun')}>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                className={styles.modeTab}
                onClick={() => switchMode('signin')}
              >
                {t('Masuk')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={styles.modeTab}
                onClick={() => switchMode('signup')}
              >
                {t('Daftar')}
              </button>
            </div>

            <div className={styles.heading}>
              <h1 id="login-title" className={styles.title}>
                {mode === 'signup' ? t('Buat akun Stuby') : t('Masuk ke Stuby')}
              </h1>
              <p className={styles.lead}>
                {mode === 'signup'
                  ? t('Akun disimpan di database lokal perangkat ini dan siap disinkronkan ke Supabase nanti.')
                  : t('Masuk dengan akun lokalmu untuk membuka ruang belajar pribadimu.')}
              </p>
            </div>

            <div className={styles.fields}>
              {mode === 'signup' && (
                <Input
                  label={t('Nama lengkap')}
                  type="text"
                  autoComplete="name"
                  placeholder={t('Nama panggilan atau nama lengkap')}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  icon="user"
                  data-autofocus
                  autoFocus
                />
              )}

              <Input
                label={t('Email')}
                type="email"
                autoComplete="email"
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                icon="globe"
              />

              <Input
                label={t('Kata sandi')}
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? t('Minimal 8 karakter') : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={error || undefined}
                icon="lock"
                data-autofocus={mode === 'signin' ? '' : undefined}
                autoFocus={mode === 'signin'}
              />
            </div>

            <Button type="submit" variant="primary" size="lg" fullWidth loading={busy} disabled={!canSubmit}>
              {mode === 'signup' ? t('Buat akun & mulai') : t('Masuk')}
            </Button>

            <p className={styles.fine}>
              {mode === 'signup'
                ? t('Kata sandi di-hash dengan Argon2id di perangkat ini. Data bisa disinkronkan ke cloud kapan saja nanti.')
                : t('Kata sandi diverifikasi langsung di server lokal Stuby dan tidak pernah disimpan dalam bentuk teks.')}
            </p>
          </form>
        </div>
      </main>
    </div>
  );
}
