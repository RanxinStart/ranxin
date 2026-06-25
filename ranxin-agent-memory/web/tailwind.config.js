/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{vue,js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: 'var(--color-primary)',
          light: 'var(--color-primary-light)',
          deep: 'var(--color-primary-deep)',
        },
        secondary: {
          DEFAULT: 'var(--color-secondary)',
          light: 'var(--color-secondary-light)',
          deep: 'var(--color-secondary-deep)',
        },
        bg: {
          deepest: 'var(--color-bg-deepest)',
          deep: 'var(--color-bg-deep)',
          dark: 'var(--color-bg-dark)',
          panel: 'var(--color-bg-panel)',
          card: 'var(--color-bg-card)',
        },
        text: {
          primary: 'var(--color-text-primary)',
          white: 'var(--color-text-white)',
          muted: 'var(--color-text-muted)',
          'muted-2': 'var(--color-text-muted-2)',
          'muted-3': 'var(--color-text-muted-3)',
        },
        border: {
          purple: 'var(--color-border-purple)',
          'purple-2': 'var(--color-border-purple-2)',
          'purple-3': 'var(--color-border-purple-3)',
          'purple-4': 'var(--color-border-purple-4)',
          pink: 'var(--color-border-pink)',
          'pink-hover': 'var(--color-border-pink-hover)',
        },
      },
    },
  },
  plugins: [],
}
