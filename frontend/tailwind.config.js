/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#05070d",
        panel: "#0a0f1c",
        edge: "#12203a",
        neon: "#22d3ee",
        buy: "#22c55e",
        sell: "#ef4444",
        wait: "#eab308",
        dim: "#64748b",
      },
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
