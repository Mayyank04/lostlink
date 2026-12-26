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
      <head>
        <style>{`
          :root {
            --ge-bg: #f5f3eb;
            --ge-surface: #ffffff;
            --ge-border: #d7dfd4;
            --ge-ink: #171c19;
            --ge-muted: #4b5d53;
            --ge-subtle: #53655a;
            --ge-primary: #163d30;
            --ge-primary-hover: #102f25;
            --ge-primary-fg: #ffffff;
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --ge-bg: #111713;
              --ge-surface: #1a231e;
              --ge-border: #2a3830;
              --ge-ink: #eef3ec;
              --ge-muted: #aec0b5;
              --ge-subtle: #93a79a;
              --ge-primary: #daf69a;
              --ge-primary-hover: #c8ec79;
              --ge-primary-fg: #102f25;
            }
          }
          .ge-btn:hover { background-color: var(--ge-primary-hover); }
          .ge-btn:focus-visible { outline: 2px solid var(--ge-primary); outline-offset: 2px; }
        `}</style>
      </head>
      <body
        style={{
          minHeight: '100vh',
          margin: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--ge-bg)',
          color: 'var(--ge-ink)',
          padding: '24px',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        }}
      >
        <main
          style={{
            maxWidth: '28rem',
            width: '100%',
            backgroundColor: 'var(--ge-surface)',
            border: '1px solid var(--ge-border)',
            borderRadius: '16px',
            padding: '32px',
            textAlign: 'center',
          }}
        >
          <p
            style={{
              margin: '0 0 12px',
              fontSize: '15px',
              fontWeight: 800,
              letterSpacing: '-0.03em',
              color: 'var(--ge-ink)',
            }}
          >
            lostlink.
          </p>
          <h1
            style={{
              margin: '0 0 10px',
              fontSize: '22px',
              fontWeight: 800,
              letterSpacing: '-0.02em',
              lineHeight: 1.2,
            }}
          >
            Service temporarily interrupted
          </h1>
          <p
            style={{
              margin: '0 0 16px',
              fontSize: '14px',
              lineHeight: 1.6,
              color: 'var(--ge-muted)',
            }}
          >
            LostLink could not render this screen. Refresh the page or try again in a moment.
          </p>
          {error.digest && (
            <p
              style={{
                margin: '0 0 16px',
                fontSize: '12px',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                color: 'var(--ge-subtle)',
              }}
            >
              Reference: {error.digest}
            </p>
          )}
          <div style={{ paddingTop: '8px' }}>
            <button
              type="button"
              onClick={() => reset()}
              className="ge-btn"
              style={{
                minHeight: '44px',
                padding: '10px 20px',
                borderRadius: '12px',
                border: 'none',
                backgroundColor: 'var(--ge-primary)',
                color: 'var(--ge-primary-fg)',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reload application
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
