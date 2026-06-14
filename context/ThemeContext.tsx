"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";

type Theme = "light" | "dark";

type ThemeTokens = {
  canvas: string;
  component: string;
  border: string;
  accentText: string;
  accentPanel: string;
  mutedText: string;
  primaryText: string;
  secondaryText: string;
  subtlePanel: string;
  shadow: string;
};

type ThemeContextValue = {
  theme: Theme;
  isDark: boolean;
  tokens: ThemeTokens;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
};

const THEME_STORAGE_KEY = "datapilot-ai-theme";

const themeTokens: Record<Theme, ThemeTokens> = {
  dark: {
    canvas: "bg-slate-950",
    component: "bg-slate-900",
    border: "border-slate-800",
    accentText: "text-emerald-400",
    accentPanel: "bg-emerald-500/10 border-emerald-500/20",
    mutedText: "text-slate-500",
    primaryText: "text-slate-100",
    secondaryText: "text-slate-300",
    subtlePanel: "bg-slate-900/70",
    shadow: "shadow-panel-dark"
  },
  light: {
    canvas: "bg-slate-50",
    component: "bg-white",
    border: "border-slate-200",
    accentText: "text-emerald-600",
    accentPanel: "bg-emerald-50 border-emerald-200",
    mutedText: "text-slate-500",
    primaryText: "text-slate-950",
    secondaryText: "text-slate-600",
    subtlePanel: "bg-white/80",
    shadow: "shadow-panel-light"
  }
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function getInitialTheme(): Theme {
  if (typeof window === "undefined") {
    return "dark";
  }

  const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);

  if (storedTheme === "light" || storedTheme === "dark") {
    return storedTheme;
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");

  useEffect(() => {
    setThemeState(getInitialTheme());
  }, []);

  useEffect(() => {
    const root = window.document.documentElement;

    root.classList.toggle("dark", theme === "dark");
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const setTheme = useCallback((nextTheme: Theme) => {
    setThemeState(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((currentTheme) =>
      currentTheme === "dark" ? "light" : "dark"
    );
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      isDark: theme === "dark",
      tokens: themeTokens[theme],
      setTheme,
      toggleTheme
    }),
    [setTheme, theme, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>
      <div
        className={`${themeTokens[theme].canvas} min-h-screen transition-colors duration-300`}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error("useTheme must be used inside ThemeProvider.");
  }

  return context;
}
