// The registry's design tokens: the one source for the StyleX variables (src/tokens.stylex.ts) and
// the Design Tokens Community Group JSON (tokens/dist). Edit here, then run `bun run tokens`.
//
// Three tiers:
// - primitive: raw scales, never used by components directly
// - semantic: roles (surface, text, border, accent, danger, focus ring, ...) in separate groups, so a
//   theme can swap color without touching density or radius
// - component: only where a component needs a knob the semantic set lacks (none yet)
//
// Every text color passes WCAG AA (4.5:1) on every surface, in both schemes and every theme,
// and the focus ring passes 3:1: run the contrast check after changing one.
//
// Colors carry a light and a dark value; the generated CSS uses `light-dark()`, so the page's
// `color-scheme` (the system's, or an explicit override) picks one.

export const primitive = {
	gray: {
		0: "#ffffff",
		25: "#fbfbfc",
		50: "#f7f7f8",
		100: "#f0f0f2",
		150: "#e9e9ec",
		200: "#e3e3e7",
		300: "#d2d3d8",
		400: "#a8aab1",
		500: "#7d7f87",
		600: "#5c5e66",
		700: "#3a3c42",
		750: "#2e3035",
		800: "#232428",
		850: "#1e1f23",
		875: "#1c1d21",
		900: "#17181b",
		925: "#0f1011",
		950: "#08090a",
		1000: "#000000",
	},
	indigo: { 400: "#8b9cff", 500: "#6b7bff", 600: "#4f5fe8" },
	red: { 400: "#f07171", 600: "#cf3b3b" },
	orange: { 400: "#f2994a", 600: "#c46512" },
	yellow: { 400: "#f2c94c", 600: "#a67c00" },
	green: { 400: "#4cb782", 600: "#23845a" },
	blue: { 400: "#5e9eff", 600: "#2f6fde" },
	violet: { 400: "#c792ea", 600: "#8e4fc1" },
	periwinkle: { 400: "#6e7bf2", 600: "#5160d6" },
} as const

const g = primitive.gray

/** A color with its light and dark values. */
export type Pair = { readonly light: string; readonly dark: string }
const pair = (light: string, dark: string): Pair => ({ light, dark })

export const semantic = {
	color: {
		// zinc neutrals: white panels on a near-white app, gray wells for nested content
		app: pair("#fafafa", "#09090b"),
		panel: pair("#ffffff", "#111113"),
		raised: pair("#f7f7f8", "#18181b"),
		overlay: pair("#ffffff", "#18181b"),
		hover: pair("#f4f4f5", "#1f1f23"),
		selected: pair("#efeff1", "#27272a"),
		line: pair("#ececef", "#232327"),
		lineStrong: pair("#e2e2e6", "#303036"),
		controlLine: pair("#86868d", "#7c7c85"),
		fg: pair("#18181b", "#fafafa"),
		muted: pair("#5c5c66", "#a1a1aa"),
		faint: pair("#66666f", "#9a9aa3"),
		accent: pair("#18181b", "#fafafa"),
		accentFg: pair("#ffffff", "#18181b"),
		focusRing: pair("#71717a", "#a1a1aa"),
		danger: pair("#c4302b", "#f87171"),
		warning: pair("#a34a0b", "#fb923c"),
		caution: pair("#875c05", "#facc15"),
		info: pair("#1d4ed8", "#60a5fa"),
		success: pair("#13723a", "#4ade80"),
		done: pair("#4f46e5", "#a5b4fc"),
		neutral: pair("#66666f", "#a1a1aa"),
		agent: pair("#6d3fd6", "#c4b5fd"),
	},
	font: {
		sans: '"Inter Variable", "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
		mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
		xs: "11px",
		sm: "13px",
		base: "14px",
		lg: "16px",
		xl: "20px",
		xxl: "26px",
	},
	space: { px: "1px", xxs: "2px", xs: "4px", sm: "6px", md: "8px", lg: "12px", xl: "16px", xxl: "24px" },
	radius: { sm: "6px", md: "8px", lg: "12px", xl: "16px", full: "9999px" },
	shadow: {
		// a hairline ring plus a soft drop, so a card reads as lifted without a heavy border
		sm: pair("0 1px 2px rgb(24 24 27 / 0.05)", "0 1px 2px rgb(0 0 0 / 0.5)"),
		md: pair(
			"0 0 0 1px rgb(24 24 27 / 0.04), 0 1px 2px rgb(24 24 27 / 0.04), 0 4px 12px -2px rgb(24 24 27 / 0.06)",
			"0 0 0 1px rgb(255 255 255 / 0.06), 0 1px 2px rgb(0 0 0 / 0.4), 0 4px 12px -2px rgb(0 0 0 / 0.5)",
		),
		lg: pair(
			"0 0 0 1px rgb(24 24 27 / 0.05), 0 8px 16px -4px rgb(24 24 27 / 0.08), 0 24px 48px -12px rgb(24 24 27 / 0.16)",
			"0 0 0 1px rgb(255 255 255 / 0.08), 0 8px 16px -4px rgb(0 0 0 / 0.4), 0 24px 48px -12px rgb(0 0 0 / 0.7)",
		),
	},
	motion: { fast: "100ms", base: "150ms", slow: "250ms", ease: "cubic-bezier(0.2, 0, 0, 1)" },
} as const

// The example apps start from the same neutrals and status colors; each theme swaps only what
// gives it an identity (the accent, a warmer paper).
const applicationColor = semantic.color

/**
 * The themes the registry ships. A theme overrides whole token values (StyleX themes replace a
 * group's values, they don't merge) and says which scheme it starts in.
 */
export const themes = {
	/** the issue tracker example: dense and dark, a lime accent */
	tracker: {
		scheme: "dark",
		color: {
			...applicationColor,
			accent: pair("#47730e", "#b9e65f"),
			accentFg: pair("#ffffff", "#0f1011"),
			focusRing: pair("#47730e", "#b9e65f"),
		},
		font: {},
	},
	/** the document workspace example: light, warm, roomier type */
	workspace: {
		scheme: "light",
		color: {
			...applicationColor,
			app: pair("#fbfaf8", "#191919"),
			panel: pair("#ffffff", "#1f1f1f"),
			accent: pair("#1868b7", "#529cca"),
			focusRing: pair("#1868b7", "#529cca"),
		},
		font: { sm: "12px", base: "15px", lg: "17px", xl: "22px", xxl: "32px" },
	},
	/** the automation builder example: bright orange accent on a neutral canvas */
	builder: {
		scheme: "system",
		color: {
			...applicationColor,
			accent: pair("#ae4603", "#ff8a3d"),
			accentFg: pair("#ffffff", "#0f1011"),
			focusRing: pair("#ae4603", "#ff8a3d"),
		},
		font: {},
	},
} as const
