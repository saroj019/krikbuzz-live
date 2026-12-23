'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from '@/hooks/useTheme';
import { useAuth } from '@/hooks/useAuth';
import type { ConnectionState } from '@/hooks/useLiveFeed';

export function Navbar({
  connectionState,
  onOpenAuth
}: {
  connectionState?: ConnectionState;
  onOpenAuth?: () => void;
}) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Link href="/" className="brand" aria-label="Krikbuzz Live home">
            <span className="brand-mark" aria-hidden="true">
              K
            </span>
            <span className="hide-xs">
              Krikbuzz <span className="brand-sub">Live</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Primary navigation">
            <Link href="/" className={`nav-link ${pathname === '/' ? 'active' : ''}`}>
              Live
            </Link>
            <Link
              href="/players"
              className={`nav-link ${pathname === '/players' ? 'active' : ''}`}
            >
              Players
            </Link>
            {user?.role === 'admin' && (
              <Link
                href="/admin"
                className={`nav-link ${pathname === '/admin' ? 'active' : ''}`}
              >
                Admin Studio
              </Link>
            )}
          </nav>
        </div>

        <div className="nav-actions">
          {connectionState && (
            <span
              className={`pill ${
                connectionState === 'live'
                  ? 'pill-ok'
                  : connectionState === 'reconnecting'
                    ? 'pill-warn'
                    : 'pill-muted'
              }`}
              role="status"
              aria-live="polite"
            >
              <span className="pulse-dot" aria-hidden="true" />
              <span className="hide-xs">
                {connectionState === 'live'
                  ? 'Synced'
                  : connectionState === 'reconnecting'
                    ? 'Reconnecting'
                    : connectionState === 'offline'
                      ? 'Offline'
                      : 'Connecting'}
              </span>
            </span>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>

          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="pill pill-muted hide-xs">
                {user.name}
                {user.role === 'admin' ? ' · Admin' : ''}
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>
                Log out
              </button>
            </div>
          ) : onOpenAuth ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAuth}>
              Sign in
            </button>
          ) : (
            <Link href="/login" className="btn btn-primary btn-sm">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
