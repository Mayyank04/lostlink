'use client';

import React from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-900 p-6 font-sans">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold tracking-tight">Service temporarily interrupted</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            LostLink could not render this screen. Refresh the page or try again in a moment.
          </p>
          {error.digest && (
            <p className="text-xs font-mono text-slate-500">Reference: {error.digest}</p>
          )}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59]"
            >
              Reload Application
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
