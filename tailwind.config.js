/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    './components/**/*.tsx',
    './app/**/*.tsx',
    './content/**/*.tsx',
  ],
  blocklist: ['backdrop-filter', 'filter', 'resize', 'outline'],
  theme: {
    extend: {
      fontFamily: {
        // Inter for Latin, native system CJK sans-serif fonts first, with locally bundled Noto Sans SC as final per-glyph fallback.
        sans: [
          "var(--font-inter)", "PingFang SC", "Hiragino Sans GB", "Source Han Sans SC",
          "Noto Sans CJK SC", "Microsoft YaHei", "ui-sans-serif", "system-ui", "sans-serif",
          "Noto Sans SC Variable",
        ],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
      },
      // Inter needs tighter tracking as it gets larger; Chinese text gets none.
      letterSpacing: {
        tight: "var(--tracking-tight)",
        display: "var(--tracking-display)",
      },
      // Latin display headings can stay tight; CJK display headings need extra leading when wrapped.
      lineHeight: {
        display: "var(--leading-display)",
      },
      colors: {
        border: "hsl(var(--border))",
        rule: {
          DEFAULT: "hsl(var(--rule))",
          subtle: "hsl(var(--rule-subtle))",
          strong: "hsl(var(--rule-strong))",
        },
        input: "hsl(var(--input))",
        "control-border": "hsl(var(--control-border))",
        "control-surface": "hsl(var(--control-surface))",
        "code-surface": "hsl(var(--code-surface))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        "body-foreground": "hsl(var(--body-foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        "destructive-ink": "hsl(var(--destructive-ink))",
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        "accent-ink": "hsl(var(--accent-ink))",
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        "control-subtle": "var(--shadow-control-subtle)",
        "control-outline": "var(--shadow-control-outline)",
        control: "var(--shadow-control)",
        surface: "var(--shadow-surface)",
        media: "var(--shadow-media)",
        avatar: "var(--shadow-avatar)",
        header: "var(--shadow-header)",
        drawer: "var(--shadow-drawer)",
        "switch-track": "var(--shadow-switch-track)",
        "switch-thumb": "var(--shadow-switch-thumb)",
      },
    },
  },
  plugins: [],
}
