'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ApiError, apiRequest } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import type { ChatMessage } from '@/lib/types';
import { EmptyState } from './StateView';

export function ChatPanel({
  matchId,
  messages,
  onRequireAuth
}: {
  matchId: string;
  messages: ChatMessage[];
  onRequireAuth: () => void;
}) {
  const { user, token } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setError(null);
    setSending(true);
    try {
      await apiRequest(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
        method: 'POST',
        token,
        body: JSON.stringify({ text: trimmed })
      });
      setText('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        setError(`Blocked by moderation: ${err.message}`);
      } else if (err instanceof ApiError && err.status === 429) {
        setError('Slow down! Limit is 5 messages every 10 seconds.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not send message.');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card" aria-label="Live fan chat">
      <div className="card-header">
        <h2 className="card-title">Fan Chat</h2>
        <span className="pill pill-muted">AI Moderated</span>
      </div>
      <div className="card-body">
        <div className="chat-messages" role="log" aria-live="polite">
          {messages.length === 0 ? (
            <EmptyState
              title="Stadium is warming up"
              description="Drop the first cheer for your team!"
              icon="💬"
            />
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`chat-bubble ${user?.id === m.user_id ? 'mine' : ''}`}
              >
                <div className="chat-author">{m.user_name}</div>
                <div>{m.text}</div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        {error && (
          <div className="alert alert-warning" style={{ marginBottom: 8 }} role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSend} className="inline-form">
          <label htmlFor="chat-input" className="sr-only">
            Chat message
          </label>
          <input
            id="chat-input"
            type="text"
            className="input"
            placeholder={user ? 'Cheer on the match...' : 'Sign in to chat live...'}
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            disabled={sending}
          />
          <button type="submit" className="btn btn-primary" disabled={sending}>
            {user ? (sending ? '...' : 'Send') : 'Sign in'}
          </button>
        </form>
      </div>
    </section>
  );
}
