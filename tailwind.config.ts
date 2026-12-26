import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/features/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '1.25rem',
      screens: {
        '2xl': '1320px',
      },
    },
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // lostlink. 3.0 Warm Forest, Cream, Sage & Lime Brand Palette
        forest: {
          50: '#eef4f1',
          100: '#d8e6df',
          200: '#b3cdc1',
          300: '#84ad9b',
          400: '#558773',
          500: '#356a56',
          600: '#245241',
          700: '#163d30',
          800: '#102f25',
          900: '#0b221b',
          950: '#071611',
        },
        limeAccent: {
          DEFAULT: '#daf69a',
          hover: '#caee7d',
          ink: '#102f25',
        },
        'lime-accent': {
          DEFAULT: '#daf69a',
          hover: '#caee7d',
          ink: '#102f25',
        },
        surface: {
          DEFAULT: 'var(--ll-surface)',
          subtle: 'var(--ll-surface-subtle)',
          muted: 'var(--ll-surface-subtle)',
          elevated: 'var(--ll-surface-elevated)',
        },
        'border-strong': 'var(--ll-border-strong)',
        cream: {
          DEFAULT: '#f5f3eb',
          warm: '#eeeae0',
        },
        sage: {
          DEFAULT: '#e8ede5',
          border: '#d7dfd4',
          muted: '#52645a',
        },
        ink: {
          DEFAULT: '#171c19',
          muted: '#52645a',
          dark: '#eef3ec',
        },
        // Harmonized aliases so secondary routes inherit the warm forest palette cleanly
        brandTeal: {
          50: '#eef4f1',
          100: '#d8e6df',
          200: '#b3cdc1',
          300: '#84ad9b',
          400: '#558773',
          500: '#356a56',
          600: '#163d30',
          700: '#163d30',
          800: '#102f25',
          900: '#0b221b',
          950: '#071611',
        },
        brandBlue: {
          50: '#eef4f1',
          100: '#d8e6df',
          200: '#b3cdc1',
          300: '#84ad9b',
          400: '#558773',
          500: '#356a56',
          600: '#163d30',
          700: '#102f25',
          800: '#0b221b',
          900: '#071611',
          950: '#040e0b',
        },
        navy: {
          50: '#f5f3eb',
          100: '#e8ede5',
          200: '#d7dfd4',
          300: '#bcc8b8',
          400: '#82968a',
          500: '#52645a',
          600: '#3a4a41',
          700: '#2a3830',
          800: '#1a231e',
          900: '#111713',
          950: '#0a0e0c',
        },
        status: {
          lost: {
            bg: '#fef7e6',
            border: '#f7d996',
            text: '#b45309',
            badge: '#b45309',
          },
          found: {
            bg: '#ecf9f0',
            border: '#b8e6c6',
            text: '#15803d',
            badge: '#15803d',
          },
          matched: {
            bg: '#eef4f1',
            border: '#b3cdc1',
            text: '#163d30',
            badge: '#163d30',
          },
          pending: {
            bg: '#fef7e6',
            border: '#f7d996',
            text: '#b45309',
            badge: '#b45309',
          },
          returned: {
            bg: '#ecf9f0',
            border: '#b8e6c6',
            text: '#15803d',
            badge: '#15803d',
          },
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      boxShadow: {
        subtle: '0 1px 2px 0 rgb(22 61 48 / 0.05)',
        card: '0 6px 20px -6px rgb(22 61 48 / 0.08), 0 2px 6px -2px rgb(22 61 48 / 0.04)',
        hover: '0 14px 30px -10px rgb(22 61 48 / 0.12), 0 4px 10px -4px rgb(22 61 48 / 0.06)',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-down': {
          '0%': { transform: 'translateY(-8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        'slide-down': 'slide-down 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
