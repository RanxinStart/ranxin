/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{vue,js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--surface-canvas)',
        rail: 'var(--surface-rail)',
        raised: 'var(--surface-raised)',
        card: 'var(--surface-card)',
        inset: 'var(--surface-inset)',
        hover: 'var(--surface-hover)',
        fg: {
          1: 'var(--fg-1)',
          2: 'var(--fg-2)',
          3: 'var(--fg-3)',
          4: 'var(--fg-4)',
        },
        line: {
          1: 'var(--line-1)',
          2: 'var(--line-2)',
          3: 'var(--line-3)',
        },
        sakura: {
          DEFAULT: 'rgb(var(--sakura-rgb) / <alpha-value>)',
          deep: 'var(--sakura-deep)',
        },
        sky: 'rgb(var(--sky-rgb) / <alpha-value>)',
        gold: 'rgb(var(--gold-rgb) / <alpha-value>)',
        alert: 'rgb(var(--alert-rgb) / <alpha-value>)',
        ok: 'rgb(var(--ok-rgb) / <alpha-value>)',
        warn: 'rgb(var(--warn-rgb) / <alpha-value>)',
        paper: {
          DEFAULT: 'var(--paper)',
          soft: 'var(--paper-2)',
        },
      },
      fontFamily: {
        serif: 'var(--font-serif)',
        sans: 'var(--font-sans)',
        mono: 'var(--font-mono)',
      },
      borderRadius: {
        xs: 'var(--r-xs)',
        sm: 'var(--r-sm)',
        md: 'var(--r-md)',
        lg: 'var(--r-lg)',
        xl: 'var(--r-xl)',
        pill: 'var(--r-pill)',
      },
      boxShadow: {
        flat: 'var(--shadow-1)',
        lift: 'var(--shadow-2)',
        stage: 'var(--shadow-3)',
        glow: 'var(--glow-sakura)',
      },
      maxWidth: {
        content: 'var(--content-max)',
      },
      transitionTimingFunction: {
        out: 'var(--ease-out)',
        inout: 'var(--ease-in-out)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        breathe: {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.6s linear infinite',
        'fade-up': 'fade-up 260ms var(--ease-out) both',
        breathe: 'breathe 2.6s var(--ease-in-out) infinite',
      },
    },
  },
  plugins: [],
}
