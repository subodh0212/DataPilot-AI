import type { Config } from "tailwindcss";

const themeUtilitySafelist = [
  "bg-slate-950",
  "bg-slate-900",
  "border-slate-800",
  "text-emerald-400",
  "bg-emerald-500/10",
  "border-emerald-500/20",
  "bg-slate-50",
  "bg-white",
  "border-slate-200",
  "text-emerald-600",
  "bg-emerald-50",
  "border-emerald-200"
];

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./context/**/*.{ts,tsx}"
  ],
  safelist: themeUtilitySafelist,
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif"
        ]
      },
      boxShadow: {
        "panel-dark": "0 20px 60px rgba(2, 6, 23, 0.35)",
        "panel-light": "0 20px 60px rgba(15, 23, 42, 0.08)"
      }
    }
  },
  plugins: []
};

export default config;
