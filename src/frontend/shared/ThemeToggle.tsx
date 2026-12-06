import { useEffect, useState } from "react";

type Theme = "system" | "light" | "dark";
// index.html reads the same key before first paint, so a saved theme never flashes.
const KEY = "bond-pricing-theme";

function saved(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(saved);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
    try {
      if (theme === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, theme);
    } catch {
      // Storage blocked (private mode): the choice lasts for this page only.
    }
  }, [theme]);

  return (
    <label className="field">
      <span className="field__label">Theme</span>
      <select className="input" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
