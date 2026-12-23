'use client';

import React from 'react';

export function LoadingCard({ lines = 4 }: { lines?: number }) {
  return (
    <div className="card" aria-busy="true" aria-label="Loading content">
      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {Array.from({ length: lines }).map((_, idx) => (
          <div
            key={idx}
            className="skeleton"
            style={{
              height: idx === 0 ? 22 : 14,
              width: idx === 0 ? '45%' : `${85 - idx * 8}%`
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon = '🏏'
}: {
  title: string;
  description: string;
  icon?: string;
}) {
  return (
    <div
      style={{
        padding: '28px 16px',
        textAlign: 'center',
        color: 'var(--text-muted)'
      }}
    >
      <div style={{ fontSize: '1.6rem', marginBottom: 6 }} aria-hidden="true">
        {icon}
      </div>
      <div style={{ fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
        {title}
      </div>
      <div style={{ fontSize: '0.84rem' }}>{description}</div>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="card" role="alert">
      <div
        className="card-body"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          textAlign: 'center',
          padding: '28px 18px'
        }}
      >
        <div style={{ fontSize: '1.5rem' }} aria-hidden="true">
          ⚠️
        </div>
        <div style={{ fontWeight: 700, color: 'var(--danger)' }}>Could not load live match</div>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', maxWidth: 420 }}>
          {message}
        </div>
        {onRetry && (
          <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
