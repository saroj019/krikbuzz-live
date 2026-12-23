'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { AuthForm } from '@/components/AuthForm';

export default function LoginPage() {
  const router = useRouter();

  return (
    <div className="app-shell">
      <Navbar />
      <main className="auth-page">
        <div className="auth-card">
          <AuthForm onSuccess={() => router.push('/')} />
        </div>
      </main>
    </div>
  );
}
