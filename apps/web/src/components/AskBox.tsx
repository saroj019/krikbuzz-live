'use client';

import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'Who took the most wickets?',
  'What is the run rate?',
  'How many boundaries?'
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function AskBox({
  matchId,
  onRequireAuth
}: {
  matchId: string;
  onRequireAuth: () => void;
}) {
  const { user, token } = useAuth();
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [result, setResult] = useState<{ answer: string; grounded?: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    setVoiceSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const ask = async (q: string) => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const clean = q.trim();
    if (!clean) return;
    setQuestion(clean);
    setError(null);
    setAsking(true);
    try {
      const res = await apiRequest<{ answer: string; grounded?: boolean }>(
        `/api/matches/${encodeURIComponent(matchId)}/ask`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({ question: clean })
        }
      );
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to answer right now.');
    } finally {
      setAsking(false);
    }
  };

  const startVoiceAsk = () => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setError('Voice input is not supported in this browser.');
      return;
    }

    setError(null);
    const recognition = new Ctor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        ask(transcript.trim());
      }
    };
    recognition.onerror = (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setError('Could not capture voice. Please try typing your question.');
      }
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    try {
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setError('Microphone could not start. Check browser permissions.');
    }
  };

  return (
    <section className="card" aria-label="Ask the match AI assistant">
      <div className="card-header">
        <h2 className="card-title">Ask the Match</h2>
        <span className="pill pill-ok">{voiceSupported ? 'Voice + AI' : 'Grounded AI'}</span>
      </div>
      <div className="card-body">
        <div className="chip-row">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              className="chip"
              disabled={asking}
              onClick={() => ask(q)}
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
          className="inline-form"
        >
          <label htmlFor="ask-input" className="sr-only">
            Ask a question about this match
          </label>
          <input
            id="ask-input"
            type="text"
            className="input"
            placeholder={listening ? 'Listening...' : 'Ask from live match stats...'}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={asking}
          />
          {voiceSupported && (
            <button
              type="button"
              className={`icon-btn ${listening ? 'mic-active' : ''}`}
              onClick={startVoiceAsk}
              aria-label={listening ? 'Stop voice question' : 'Ask with voice'}
              aria-pressed={listening}
              title={listening ? 'Listening — tap to stop' : 'Ask with your voice'}
              style={{ flexShrink: 0 }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
              </svg>
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={asking}>
            {asking ? '...' : 'Ask'}
          </button>
        </form>

        {error && (
          <div className="alert alert-danger" style={{ marginTop: 10 }} role="alert">
            {error}
          </div>
        )}

        {result && (
          <div
            className={`alert ${result.grounded === false ? 'alert-warning' : 'alert-success'}`}
            style={{ marginTop: 10 }}
            role="status"
          >
            <div style={{ fontSize: '0.72rem', fontWeight: 700, opacity: 0.8, marginBottom: 3 }}>
              {result.grounded === false ? 'OUT OF SCOPE' : 'VERIFIED FROM MATCH DATA'}
            </div>
            {result.answer}
          </div>
        )}
      </div>
    </section>
  );
}
