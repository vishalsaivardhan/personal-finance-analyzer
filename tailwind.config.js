
/** @type {import('tailwindcss').Config} */

export default {
  darkMode: "class",

  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],

  theme: {
    extend: {
      colors: {
        surface: {
          canvas: "var(--surface-canvas)",
          card: "var(--surface-card)",
          subtle: "var(--surface-subtle)",
        },

        ink: {
          primary: "var(--ink-primary)",
          muted: "var(--ink-muted)",
        },

        accent: {
          DEFAULT: "var(--accent-primary)",
          hover: "var(--accent-hover)",
        },
      },

      boxShadow: {
        card: "0 8px 24px -8px rgba(14, 17, 18, 0.08)",
        "card-dark": "0 12px 32px -12px rgba(0, 0, 0, 0.65)",
        glow: "0 0 24px rgba(16, 185, 129, 0.15)",
      },

      animation: {
        "fade-in": "fadeIn 0.3s ease-out",
        "slide-up": "slideUp 0.3s ease-out",
        "pulse-soft": "pulse 2s ease-in-out infinite",
      },

      keyframes: {
        fadeIn: {
          "0%": {
            opacity: "0",
          },
          "100%": {
            opacity: "1",
          },
        },

        slideUp: {
          "0%": {
            opacity: "0",
            transform: "translateY(12px)",
          },
          "100%": {
            opacity: "1",
            transform: "translateY(0)",
          },
        },
      },

      transitionDuration: {
        400: "400ms",
        600: "600ms",
      },
    },
  },

  plugins: [],
};
