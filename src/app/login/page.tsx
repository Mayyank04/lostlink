import React from 'react';
import { Metadata } from 'next';
import { AuthSplitShell } from '@/components/auth/AuthSplitShell';
import { StudentLoginForm } from '@/components/auth/StudentLoginForm';

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in to your verified campus lost-and-found account on LostLink.',
};

export default function StudentLoginPage() {
  return (
    <AuthSplitShell>
      <StudentLoginForm />
    </AuthSplitShell>
  );
}
