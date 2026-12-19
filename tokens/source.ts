// The registry's design tokens: the one source for the StyleX variables (src/tokens.stylex.ts) and
// the Design Tokens Community Group JSON (tokens/dist). Edit here, then run `bun run tokens`.
//
// Three tiers:
// - primitive: raw scales, never used by components directly
// - semantic: color, status, type and spacing in separate groups, so a theme can swap color without
//   touching the rest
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

// The default stacks: the family group's sans and mono.
const sans = '"Inter Variable", "Inter", "Inter Fallback", ui-sans-serif, system-ui, -apple-system, sans-serif'
const mono = '"JetBrains Mono Variable", "JetBrains Mono", "JetBrains Mono Fallback", ui-monospace, SFMono-Regular, Menlo, monospace'

export const semantic = {
	color: {
		// zinc neutrals: white panels on a near-white app, gray wells for nested content
		app: pair("#fafafa", "#09090b"),
		panel: pair("#ffffff", "#111113"),
		/** the navigation column beside the page */
		sidebar: pair("#f4f4f5", "#0c0c0e"),
		raised: pair("#f7f7f8", "#18181b"),
		overlay: pair("#ffffff", "#18181b"),
		hover: pair("#f4f4f5", "#1f1f23"),
		selected: pair("#efeff1", "#27272a"),
		/** a row or ghost control held down: a step past hover, there at once */
		pressed: pair("#e9e9ec", "#2c2c30"),
		line: pair("#ececef", "#232327"),
		lineStrong: pair("#e2e2e6", "#303036"),
		controlLine: pair("#86868d", "#7c7c85"),
		fg: pair("#18181b", "#fafafa"),
		muted: pair("#5c5c66", "#a1a1aa"),
		faint: pair("#66666f", "#9a9aa3"),
		// the brand maroon: buttons, links, selection, toggles and the focus ring. Dark takes the same hue
		// (355) lighter, so text and icons in it read at 6:1 or more on every dark surface
		accent: pair("#7a2248", "#dd90ae"),
		accentFg: pair("#ffffff", "#2a0b18"),
		/** the accent held down, and its strong states */
		accentDeep: pair("#5e1a37", "#c97f9c"),
		focusRing: pair("#7a2248", "#dd90ae"),
		danger: pair("#a32824", "#fa9696"),
		warning: pair("#91420a", "#fb9a4a"),
		caution: pair("#785204", "#facc15"),
		info: pair("#1c4acd", "#7eb6fb"),
		success: pair("#116534", "#4ade80"),
		done: pair("#4f46e5", "#a5b4fc"),
		neutral: pair("#66666f", "#a1a1aa"),
		agent: pair("#643ac5", "#c4b5fd"),
		// The product's own color, where a marketing page wants one: an eyebrow's dot, a link, the plan
		// to pick, a call-to-action band. Text-safe on every surface. A theme's brand is its accent.
		brand: pair("#7a2248", "#dd90ae"),
		brandFg: pair("#ffffff", "#2a0b18"),
		/** the dimmed page behind a modal, a sheet or a drawer */
		scrim: pair("#00000066", "#00000066"),
		// Over a photo or video the frame decides what's behind, not the theme: white marks on a dark
		// backing read on any frame, in either scheme.
		/** text, icons and handles drawn over a photo or video */
		onMedia: pair("#ffffff", "#ffffff"),
		/** secondary text over a photo or video: a time, a caption's speaker */
		onMediaMuted: pair("#ffffffcc", "#ffffffcc"),
		/** the black a photo or video sits on, so its edges disappear */
		mediaStage: pair("#000000", "#000000"),
		/** the backing under a label, button or caption over a photo or video */
		mediaScrim: pair("#00000099", "#00000099"),
		/** a stronger backing: a caption cue, a held button, the fade under a player's controls */
		mediaScrimStrong: pair("#000000cc", "#000000cc"),
		/** a track, a divider or a hover fill over a photo or video */
		mediaWash: pair("#ffffff33", "#ffffff33"),
	},
	// A record's workflow status, as an issue tracker shows it. Record status is data the app defines
	// (a select field's choices); these are the colors its choices start from. Text-safe: each reads
	// at 4.5:1 on every surface, so a status can color its label as well as its glyph.
	status: {
		triage: pair("#a34a0b", "#fb923c"),
		backlog: pair("#66666f", "#9a9aa3"),
		todo: pair("#4b4b55", "#c4c4cc"),
		progress: pair("#875c05", "#facc15"),
		review: pair("#1d4ed8", "#60a5fa"),
		blocked: pair("#c4302b", "#f87171"),
		done: pair("#4f46e5", "#a5b4fc"),
		canceled: pair("#66666f", "#a1a1aa"),
	},
	// How urgent a record is, from urgent to no priority. Text-safe like `status`.
	priority: {
		urgent: pair("#c4302b", "#f87171"),
		high: pair("#a34a0b", "#fb923c"),
		medium: pair("#875c05", "#facc15"),
		low: pair("#1d4ed8", "#60a5fa"),
		none: pair("#66666f", "#9a9aa3"),
	},
	// A select choice's color (the domain's OptionTone), for pills, tags and labels. Text-safe; mix one
	// with the surface for a fill: `color-mix(in srgb, ${choice.green} 14%, ${color.panel})`.
	choice: {
		gray: pair("#66666f", "#a1a1aa"),
		red: pair("#c4302b", "#f87171"),
		orange: pair("#a34a0b", "#fb923c"),
		yellow: pair("#875c05", "#facc15"),
		green: pair("#13723a", "#4ade80"),
		blue: pair("#1d4ed8", "#60a5fa"),
		indigo: pair("#4f46e5", "#a5b4fc"),
		purple: pair("#6d3fd6", "#c4b5fd"),
	},
	// the type scale; the stacks are the family group's (font.sans and font.mono read them)
	font: {
		/** key boxes, counters and initials in tight spots */
		xxs: "10px",
		/** keys, tight counts */
		xs: "11px",
		/** meta: ids, dates, counts, chips, section labels */
		meta: "12px",
		/** the UI's own text: rows, menus, controls */
		sm: "13px",
		base: "14px",
		/** reading text: descriptions, documents, messages */
		prose: "15px",
		lg: "16px",
		xl: "20px",
		xxl: "24px",
	},
	space: { px: "1px", xxs: "2px", xs: "4px", sm: "6px", md: "8px", lg: "12px", xl: "16px", xxl: "24px" },
} as const

// Tints: a color role washed over whatever is behind it, at four strengths: a row or badge wash, a
// soft fill, a strong fill (a selected chip, a focus halo) and an edge for borders. Each is the
// role mixed with transparent, so it follows the role in every theme and scheme.
export const tintLevels = { wash: 8, soft: 14, strong: 22, edge: 40 } as const
type TintLevel = keyof typeof tintLevels
const everyLevel: ReadonlyArray<TintLevel> = ["wash", "soft", "strong", "edge"]
/** Each role's tints: every strength, but where a role only rings (focus) or marks (an agent). */
export const tintRoles: Readonly<Record<string, ReadonlyArray<TintLevel>>> = {
	fg: everyLevel,
	accent: everyLevel,
	focusRing: ["soft", "strong", "edge"],
	danger: everyLevel,
	warning: everyLevel,
	caution: everyLevel,
	info: everyLevel,
	success: everyLevel,
	agent: ["soft", "strong"],
}
/** Every tint by name, `dangerWash`: its role and how much of it. */
export const tints: Readonly<Record<string, { readonly role: string; readonly percent: number }>> = Object.fromEntries(
	Object.entries(tintRoles).flatMap(([role, levels]) =>
		levels.map((level) => [`${role}${level[0]!.toUpperCase()}${level.slice(1)}`, { role, percent: tintLevels[level] }] as const)),
)

/** Motion values for people who ask for reduced motion: no travel, no growth. */
export const reducedMotion = { move: "0ms", press: "1", pop: "1", shift: "0px" } as const

// ---- Design language roles ----------------------------------------------------------------------
//
// What a theme says beyond color and a few sizes: type by role, strokes, corners, elevation,
// density, icons and motion. Each group is its own set of StyleX variables, so a theme
// can replace one and keep the rest. Components take corners, lift, strokes, heights and icon lines
// from these roles (lint keeps them there), and colors, type and spacing from the semantic groups.
// The default's roles are the sizes the components were drawn at.

/** One step of the type scale: which family, its size, weight, line height and tracking. */
export type TypeRole = {
	readonly family: "sans" | "mono" | "serif"
	readonly size: string
	readonly weight: string
	readonly lineHeight: string
	readonly tracking: string
}
const typeRole = (family: TypeRole["family"], size: number, weight: number, lineHeight: number | string, tracking = 0): TypeRole => ({
	family,
	size: `${size}px`,
	weight: String(weight),
	lineHeight: typeof lineHeight === "number" ? `${lineHeight}px` : lineHeight,
	tracking: tracking === 0 ? "0px" : `${tracking}px`,
})

export const typeRoles = ["display", "pageTitle", "section", "cardTitle", "body", "control", "meta", "figure", "code"] as const
export type TypeRoleName = (typeof typeRoles)[number]
export type Typography = { readonly [K in TypeRoleName]: TypeRole }

const serif = '"Newsreader", "Newsreader Fallback", ui-serif, Georgia, Cambria, serif'
const grotesk = '"Space Grotesk", "Space Grotesk Fallback", ui-sans-serif, system-ui, sans-serif'
const groteskMono = '"Space Mono", "Space Mono Fallback", ui-monospace, Menlo, monospace'

/** The default lift: a hairline ring plus a soft drop, so a card reads as lifted without a heavy border. */
export const lift = {
	sm: pair("0 1px 2px rgb(24 24 27 / 0.05)", "0 1px 2px rgb(0 0 0 / 0.5)"),
	md: pair(
		"0 0 0 1px rgb(24 24 27 / 0.04), 0 1px 2px rgb(24 24 27 / 0.04), 0 4px 12px -2px rgb(24 24 27 / 0.06)",
		"0 0 0 1px rgb(255 255 255 / 0.06), 0 1px 2px rgb(0 0 0 / 0.4), 0 4px 12px -2px rgb(0 0 0 / 0.5)",
	),
	lg: pair(
		"0 0 0 1px rgb(24 24 27 / 0.05), 0 8px 16px -4px rgb(24 24 27 / 0.08), 0 24px 48px -12px rgb(24 24 27 / 0.16)",
		"0 0 0 1px rgb(255 255 255 / 0.08), 0 8px 16px -4px rgb(0 0 0 / 0.4), 0 24px 48px -12px rgb(0 0 0 / 0.7)",
	),
}

/**
 * A finger needs 44×44px. On a coarse pointer, control and row heights grow to at least this, so every
 * button, field and list row a theme sizes is big enough to tap; a theme's taller ones stay as they are.
 */
export const touchTarget = "44px"
export const touchRoles = { density: ["control", "field", "menuRow", "navRow", "row"] } as const

export const roles = {
	/**
	 * the fills a language shows off: its accent with the ink that reads on it, and four signal
	 * swatches. Fills, not text colors: a bright accent here can be darker as `color.accent`.
	 */
	signal: {
		accent: semantic.color.accent,
		onAccent: semantic.color.accentFg,
		success: semantic.color.success,
		warning: semantic.color.warning,
		danger: semantic.color.danger,
		info: semantic.color.info,
	},
	family: { sans, mono, serif },
	typography: {
		display: typeRole("sans", 32, 700, 38, -0.8),
		pageTitle: typeRole("sans", 24, 600, 32, -0.5),
		section: typeRole("sans", 15, 600, 22, -0.1),
		cardTitle: typeRole("sans", 15, 600, 20),
		body: typeRole("sans", 13, 450, 20),
		control: typeRole("sans", 13, 500, 18),
		meta: typeRole("sans", 12, 450, 16),
		figure: typeRole("sans", 30, 600, 36, -0.6),
		code: typeRole("mono", 12, 450, 18),
	} satisfies Typography as Typography,
	/** regular is a step past 400: small UI text on a variable sans reads firmer */
	weight: { regular: "450", medium: "500", semibold: "600", bold: "700" },
	/**
	 * line height as a multiple of the text's size, by what the text is: `solid` for one line sized to
	 * its glyphs (a badge, a count, a key), `title` for headings, `label` for controls, meta and short
	 * lines, `body` for UI text that wraps, `prose` for reading
	 */
	leading: { solid: "1", title: "1.25", label: "1.35", body: "1.5", prose: "1.6" },
	/**
	 * letter-spacing by what the text is: `display` for big numbers and hero titles, `title` for
	 * headings, `label` for small text, `caps` for small capitals and key boxes
	 */
	tracking: { display: "-0.02em", title: "-0.01em", label: "0.02em", caps: "0.04em" },
	/**
	 * `focus` is the focus ring's width; `focusGap` how far it sits outside a control (a row or a cell
	 * draws it inside, at minus the gap)
	 */
	stroke: { hairline: "1px", control: "1px", focus: "2px", focusGap: "2px" },
	corner: { tag: "6px", control: "8px", card: "12px", popover: "12px", modal: "12px", pill: "9999px" },
	/** five levels of lift, each with the ring or border that goes with it; `blur` and `opacity` make a material */
	elevation: {
		/** a control's lift: a button, a switch thumb, the chosen segment */
		control: lift.sm,
		card: lift.sm,
		/** floating chrome over content: a toolbar, a pinned hint, a jump button */
		raised: lift.md,
		/** short and close: three tight layers under a hairline ring */
		menu: pair(
			"0 0 0 1px rgb(24 24 27 / 0.06), 0 1px 1px rgb(24 24 27 / 0.04), 0 2px 5px rgb(24 24 27 / 0.06), 0 3px 8px rgb(24 24 27 / 0.08)",
			"0 0 0 1px rgb(255 255 255 / 0.08), 0 1px 1px rgb(0 0 0 / 0.125), 0 2px 5px rgb(0 0 0 / 0.125), 0 3px 8px rgb(0 0 0 / 0.125)",
		),
		/** the menu's layers with a long, faint drop: a dialog, the command menu, a peek */
		modal: pair(
			"0 0 0 1px rgb(24 24 27 / 0.06), 0 1px 1px rgb(24 24 27 / 0.04), 0 3px 12px rgb(24 24 27 / 0.06), 0 4px 40px rgb(24 24 27 / 0.1)",
			"0 0 0 1px rgb(255 255 255 / 0.08), 0 1px 1px rgb(0 0 0 / 0.125), 0 3px 12px rgb(0 0 0 / 0.125), 0 4px 40px rgb(0 0 0 / 0.1)",
		),
		/** the backdrop blur behind menus and modals */
		blur: "0px",
		/** how much of the surface shows through: 1 is solid */
		opacity: "1",
	},
	/**
	 * heights, smallest first: a chip (and a small control), a control (buttons, icon buttons, tab pills),
	 * a field (inputs, selects), a menu or picker option, a sidebar link, a row (group headers, settings,
	 * compact lists) and a record list's row; then the header row, the sidebar, the peek card, and the
	 * content and reading widths. On a coarse pointer control, field, menuRow, navRow and row grow to 44px.
	 */
	/** how a state looks beyond color: a disabled control's opacity, a pressed one's on a phone, and the place an item leaves while it's dragged */
	state: { disabled: "0.5", pressed: "0.6", dragged: "0.4" },
	density: {
		chip: "24px",
		control: "28px",
		field: "32px",
		menuRow: "32px",
		navRow: "28px",
		row: "36px",
		listRow: "44px",
		header: "44px",
		sidebar: "244px",
		peek: "416px",
		content: "1080px",
		prose: "656px",
	},
	icon: { size: "16px", stroke: "1.5px" },
	/**
	 * the language's motion: its curve, how long each kind of change takes, and how far things travel.
	 * Durations stay put for reduced motion, so fades still say what changed; the distances and `move`
	 * (anything that travels across the screen) drop to nothing.
	 */
	motion: {
		/** hover and color changes */
		fast: "100ms",
		/** how long a hover or keyboard highlight lingers once it moves on; it arrives at once */
		hover: "150ms",
		/** press feedback, tooltips, small fades */
		base: "150ms",
		/** menus and popovers opening */
		slow: "250ms",
		/** an overlay opening */
		enter: "150ms",
		/** an overlay closing: faster than it came, the person has already moved on */
		exit: "100ms",
		/** how quickly this language opens a menu */
		menu: "150ms",
		/** how quickly this language opens a dialog: long enough for `springSoft` to settle */
		modal: "250ms",
		/** a peek or side card sliding in: long enough for `spring` to settle */
		peek: "400ms",
		/** a toast rising into place */
		toast: "360ms",
		/** how long a toast stays before it leaves on its own */
		toastLife: "6000ms",
		/** a drawer or sheet sliding in */
		drawer: "400ms",
		/** something moving or turning on screen: a thumb, an indicator, a chevron */
		move: "200ms",
		/** color and hover */
		ease: "cubic-bezier(0.2, 0, 0, 1)",
		/** entering and leaving: starts fast, so the response feels immediate */
		easeOut: "cubic-bezier(0.23, 1, 0.32, 1)",
		/** moving between two places on screen */
		easeInOut: "cubic-bezier(0.77, 0, 0.175, 1)",
		/** drawers and sheets */
		easeDrawer: "cubic-bezier(0.32, 0.72, 0, 1)",
		/**
		 * a spring, as `spring(stiffness damping)` with a mass of 1: the browser gets it as a `linear()`
		 * curve, Native as the numbers. `spring` overshoots a hair (a peek, a side card); `springSoft` is
		 * critically damped (a dialog, a toast)
		 */
		spring: "spring(700 36)",
		springSoft: "spring(1300 72)",
		/** loops: one turn of a spinner, a live dot's pulse, a caret's blink, a light band crossing text */
		spin: "800ms",
		pulse: "1600ms",
		blink: "1000ms",
		sweep: "1600ms",
		/** the scale of a pressed button */
		press: "0.97",
		/** the scale a menu, popover or dialog grows from */
		pop: "0.96",
		/** how far an entering element travels */
		shift: "4px",
	},
} as const

type Widen<G> = { readonly [P in keyof G]: G[P] extends Pair ? Pair : G[P] extends string ? string : G[P] }
/** Every role group, with its values widened: what a theme or the editor fills in. */
export type RoleGroups = { readonly [K in keyof typeof roles]: K extends "typography" ? Typography : Widen<(typeof roles)[K]> }

/** Every value a language decides, from a few: surfaces and ink in both schemes, then the rest. */
type Palette = {
	readonly canvas: Pair
	readonly sidebar: Pair
	readonly card: Pair
	readonly raised: Pair
	readonly elevated: Pair
	readonly subtle: Pair
	readonly selected: Pair
	readonly hairline: Pair
	readonly lineStrong: Pair
	readonly controlLine: Pair
	readonly ink: Pair
	readonly inkMuted: Pair
	readonly faint: Pair
	readonly accent: Pair
	readonly accentInk: Pair
	readonly focus: Pair
}

/** The semantic colors from one palette. */
const paint = (p: Palette, color: Partial<Record<keyof typeof semantic.color, Pair>> = {}) => ({
	color: {
		...semantic.color,
		app: p.canvas,
		panel: p.card,
		sidebar: p.sidebar,
		raised: p.raised,
		overlay: p.elevated,
		hover: p.subtle,
		selected: p.selected,
		pressed: p.selected,
		accentDeep: pair(darken(p.accent.light), darken(p.accent.dark)),
		line: p.hairline,
		lineStrong: p.lineStrong,
		controlLine: p.controlLine,
		fg: p.ink,
		muted: p.inkMuted,
		faint: p.faint,
		accent: p.accent,
		accentFg: p.accentInk,
		focusRing: p.focus,
		// a language's brand is its accent, as text, unless it names its own
		brand: color.accent ?? p.accent,
		brandFg: color.accentFg ?? p.accentInk,
		...color,
	},
	signal: { accent: p.accent, onAccent: p.accentInk },
})

/** A color a step toward black: a theme's pressed accent. */
const darken = (hex: string, amount = 0.2) =>
	`#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount)).toString(16).padStart(2, "0")).join("")}`

/** A value both schemes share. */
const only = (hex: string) => pair(hex, hex)

/** A language's curve, and durations in ms for hover, a menu, a modal and a drawer. */
const motion = (easeOut: string, fast: number, menu: number, modal: number, drawer: number) =>
	({ easeOut, fast: `${fast}ms`, menu: `${menu}ms`, modal: `${modal}ms`, drawer: `${drawer}ms` })

/**
 * A language's heights from its row and control: a chip a step under the control, a field and a menu
 * option a step over it, sidebar links at the control's height and a record list a step over the row.
 */
const density = (row: number, control: number, sidebar: number, header: number, content: number, prose: number) => ({
	chip: `${control - 4}px`,
	control: `${control}px`,
	field: `${control + 4}px`,
	menuRow: `${control + 4}px`,
	navRow: `${control}px`,
	row: `${row}px`,
	listRow: `${row + 8}px`,
	header: `${header}px`,
	sidebar: `${sidebar}px`,
	// a record's peek card: a reading column's worth beside the list
	peek: "416px",
	content: `${content}px`,
	prose: `${prose}px`,
})

const corner = (tag: number, control: number, card: number, popover: number, modal: number) =>
	({ tag: `${tag}px`, control: `${control}px`, card: `${card}px`, popover: `${popover}px`, modal: `${modal}px`, pill: "9999px" })

/** The signature piece a language's sheet shows. */
export type Signature = "command-menu" | "status-row" | "balance-card" | "slash-menu" | "chat-composer" | "query-panel" | "launcher" | "task-card"

type ThemeEntry = {
	readonly label: string
	readonly summary: string
	readonly signature: Signature
	readonly scheme: "light" | "dark" | "system"
	readonly color: { readonly [K in keyof typeof semantic.color]: Pair }
	readonly font?: Partial<Widen<typeof semantic.font>>
	readonly space?: Partial<Widen<typeof semantic.space>>
} & { readonly [K in keyof RoleGroups]?: K extends "typography" ? Typography : Partial<RoleGroups[K]> }

/**
 * The themes the registry ships: ten design languages. A theme overrides whole token values (StyleX
 * themes replace a group's values, they don't merge) and says which scheme it starts in, what to call
 * it, and the piece of UI that shows its personality best.
 */
export const themes = {
	/** dark-native and dense: near-black surfaces, half-pixel lines, an indigo focus */
	midnight: {
		label: "Midnight",
		summary: "Dark-native and dense. Near-black surfaces, half-pixel lines, indigo focus and a variable sans with its own weight steps.",
		signature: "command-menu",
		scheme: "dark",
		...paint({
			canvas: pair("#fbfbfc", "#0b0c0f"),
			sidebar: pair("#f4f4f6", "#08090b"),
			card: pair("#ffffff", "#111216"),
			raised: pair("#f6f6f8", "#15161b"),
			elevated: pair("#ffffff", "#1a1b21"),
			subtle: pair("#f0f0f3", "#1b1c22"),
			selected: pair("#ededf1", "#23242c"),
			hairline: pair("#e7e7ec", "#202128"),
			lineStrong: pair("#dcdce3", "#2b2c35"),
			controlLine: pair("#85868f", "#7b7d88"),
			ink: pair("#16171c", "#eceef3"),
			inkMuted: pair("#5b5d68", "#9c9faa"),
			faint: pair("#62646f", "#9396a1"),
			accent: pair("#454eb8", "#929aff"),
			accentInk: pair("#ffffff", "#0b0c0f"),
			focus: pair("#4b55c8", "#8f97ff"),
		}),
		font: { xs: "11px", sm: "12px", base: "13px", lg: "15px", xl: "18px", xxl: "24px" },
		typography: {
			display: typeRole("sans", 32, 680, 38, -1.1),
			pageTitle: typeRole("sans", 22, 590, 28, -0.6),
			section: typeRole("sans", 17, 590, 24, -0.3),
			cardTitle: typeRole("sans", 15, 590, 20, -0.15),
			body: typeRole("sans", 13, 450, 20, -0.1),
			control: typeRole("sans", 13, 510, 18, -0.1),
			meta: typeRole("sans", 12, 510, 16),
			figure: typeRole("sans", 28, 590, 34, -0.8),
			code: typeRole("mono", 12, 450, 18),
		},
		weight: { regular: "450", medium: "510", semibold: "590", bold: "680" },
		stroke: { hairline: "0.5px", control: "1px", focus: "2px", focusGap: "2px" },
		corner: corner(4, 6, 8, 10, 12),
		elevation: {
			control: pair("0 1px 2px rgb(17 18 24 / 0.06)", "0 1px 2px rgb(0 0 0 / 0.4)"),
			card: pair("0 0 0 1px rgb(17 18 24 / 0.06), 0 1px 2px rgb(17 18 24 / 0.04)", "0 0 0 1px rgb(255 255 255 / 0.06), 0 1px 2px rgb(0 0 0 / 0.4)"),
			raised: pair("0 0 0 1px rgb(17 18 24 / 0.06), 0 2px 8px rgb(17 18 24 / 0.08)", "0 0 0 1px rgb(255 255 255 / 0.07), 0 2px 8px rgb(0 0 0 / 0.45)"),
			menu: pair("0 0 0 1px rgb(17 18 24 / 0.08), 0 4px 16px rgb(17 18 24 / 0.1)", "0 0 0 1px rgb(255 255 255 / 0.08), 0 4px 16px rgb(0 0 0 / 0.5)"),
			modal: pair("0 0 0 1px rgb(17 18 24 / 0.08), 0 16px 48px rgb(17 18 24 / 0.16)", "0 0 0 1px rgb(255 255 255 / 0.1), 0 16px 48px rgb(0 0 0 / 0.6)"),
			blur: "16px",
			opacity: "0.86",
		},
		density: density(36, 30, 244, 48, 1080, 680),
		icon: { size: "16px", stroke: "1.5px" },
		motion: motion("cubic-bezier(0.19, 1, 0.22, 1)", 100, 150, 250, 320),
	},
	/** pure black, white rings instead of shadows, one blue */
	ink: {
		label: "Ink",
		summary: "Pure black and white. One-pixel rings instead of shadows, a single blue for focus and action, wide pages and a tall header.",
		signature: "status-row",
		scheme: "dark",
		...paint({
			canvas: pair("#ffffff", "#000000"),
			sidebar: pair("#fafafa", "#000000"),
			card: pair("#ffffff", "#0a0a0a"),
			raised: pair("#fafafa", "#0f0f0f"),
			elevated: pair("#ffffff", "#111111"),
			subtle: pair("#f3f3f3", "#1a1a1a"),
			selected: pair("#eeeeee", "#222222"),
			hairline: pair("#eaeaea", "#1f1f1f"),
			lineStrong: pair("#dddddd", "#2e2e2e"),
			controlLine: pair("#858585", "#7a7a7a"),
			ink: pair("#0a0a0a", "#ededed"),
			inkMuted: pair("#5e5e5e", "#a1a1a1"),
			faint: pair("#666666", "#999999"),
			accent: pair("#0053c7", "#5197ff"),
			accentInk: pair("#ffffff", "#000000"),
			focus: pair("#0059d6", "#5197ff"),
		}),
		typography: {
			display: typeRole("sans", 40, 600, 48, -2),
			pageTitle: typeRole("sans", 24, 600, 32, -0.96),
			section: typeRole("sans", 20, 600, 28, -0.4),
			cardTitle: typeRole("sans", 16, 600, 24, -0.2),
			body: typeRole("sans", 14, 400, 20),
			control: typeRole("sans", 14, 500, 20),
			meta: typeRole("mono", 12, 400, 16),
			figure: typeRole("sans", 32, 600, 40, -1.2),
			code: typeRole("mono", 13, 400, 20),
		},
		stroke: { hairline: "1px", control: "1px", focus: "2px", focusGap: "2px" },
		corner: corner(4, 6, 8, 12, 12),
		elevation: {
			control: pair("0 0 0 0 rgb(0 0 0 / 0)", "0 0 0 0 rgb(0 0 0 / 0)"),
			card: pair("0 0 0 1px rgb(0 0 0 / 0.08)", "0 0 0 1px rgb(255 255 255 / 0.14)"),
			raised: pair("0 0 0 1px rgb(0 0 0 / 0.08), 0 4px 12px rgb(0 0 0 / 0.06)", "0 0 0 1px rgb(255 255 255 / 0.14), 0 4px 12px rgb(0 0 0 / 0.5)"),
			menu: pair("0 0 0 1px rgb(0 0 0 / 0.08), 0 8px 24px rgb(0 0 0 / 0.08)", "0 0 0 1px rgb(255 255 255 / 0.16), 0 8px 24px rgb(0 0 0 / 0.6)"),
			modal: pair("0 0 0 1px rgb(0 0 0 / 0.08), 0 24px 64px rgb(0 0 0 / 0.14)", "0 0 0 1px rgb(255 255 255 / 0.18), 0 24px 64px rgb(0 0 0 / 0.8)"),
			blur: "0px",
			opacity: "1",
		},
		density: density(40, 32, 284, 64, 1200, 720),
		icon: { size: "16px", stroke: "1.5px" },
		motion: motion("cubic-bezier(0.2, 0.8, 0.2, 1)", 120, 160, 220, 300),
	},
	/** white cards on a cool canvas, a vivid violet, figures first */
	slate: {
		label: "Slate",
		summary: "White cards on a cool gray canvas (a neutral one in the dark), a vivid violet, slate-tinted shadows and big tabular figures.",
		signature: "balance-card",
		scheme: "light",
		...paint({
			canvas: pair("#f5f7fb", "#0b0b0d"),
			sidebar: pair("#ffffff", "#0e0e11"),
			card: pair("#ffffff", "#131316"),
			raised: pair("#f8fafc", "#17171a"),
			elevated: pair("#ffffff", "#1a1a1e"),
			subtle: pair("#eef2f8", "#1c1c20"),
			selected: pair("#ecf0f6", "#232328"),
			hairline: pair("#e3e8f0", "#242429"),
			lineStrong: pair("#d5dce8", "#303036"),
			controlLine: pair("#7f8aa0", "#80808a"),
			ink: pair("#0e1a2e", "#f4f4f5"),
			inkMuted: pair("#4f5b72", "#a6a6af"),
			faint: pair("#58647b", "#9b9ba4"),
			accent: pair("#5440d0", "#a59cff"),
			accentInk: pair("#ffffff", "#0b0b0d"),
			focus: pair("#5a45e0", "#a59cff"),
		}),
		typography: {
			display: typeRole("sans", 34, 600, 40, -0.9),
			pageTitle: typeRole("sans", 24, 600, 32, -0.5),
			section: typeRole("sans", 18, 600, 26, -0.2),
			cardTitle: typeRole("sans", 15, 600, 22),
			body: typeRole("sans", 14, 400, 20),
			control: typeRole("sans", 14, 500, 20),
			meta: typeRole("sans", 12, 500, 16),
			figure: typeRole("sans", 36, 600, 44, -1),
			code: typeRole("mono", 13, 400, 20),
		},
		stroke: { hairline: "1px", control: "1px", focus: "2px", focusGap: "2px" },
		corner: corner(4, 6, 10, 10, 12),
		elevation: {
			control: pair("0 1px 1px rgb(0 0 0 / 0.06)", "0 1px 1px rgb(0 0 0 / 0.4)"),
			card: pair("0 0 0 1px rgb(50 50 93 / 0.05), 0 2px 5px rgb(50 50 93 / 0.09), 0 1px 1px rgb(0 0 0 / 0.04)", "0 0 0 1px rgb(255 255 255 / 0.06), 0 2px 5px rgb(0 0 0 / 0.4), 0 1px 1px rgb(0 0 0 / 0.3)"),
			raised: pair("0 0 0 1px rgb(50 50 93 / 0.06), 0 4px 10px rgb(50 50 93 / 0.1)", "0 0 0 1px rgb(255 255 255 / 0.07), 0 4px 10px rgb(0 0 0 / 0.45)"),
			menu: pair("0 0 0 1px rgb(50 50 93 / 0.06), 0 7px 14px rgb(50 50 93 / 0.1), 0 3px 6px rgb(0 0 0 / 0.07)", "0 0 0 1px rgb(255 255 255 / 0.08), 0 7px 14px rgb(0 0 0 / 0.45), 0 3px 6px rgb(0 0 0 / 0.35)"),
			modal: pair("0 0 0 1px rgb(50 50 93 / 0.06), 0 30px 60px rgb(50 50 93 / 0.22), 0 18px 36px rgb(0 0 0 / 0.1)", "0 0 0 1px rgb(255 255 255 / 0.1), 0 30px 60px rgb(0 0 0 / 0.6), 0 18px 36px rgb(0 0 0 / 0.4)"),
			blur: "0px",
			opacity: "1",
		},
		density: density(40, 36, 232, 60, 1200, 680),
		icon: { size: "16px", stroke: "1.75px" },
		motion: motion("cubic-bezier(0.25, 1, 0.5, 1)", 120, 180, 240, 320),
	},
	/** warm paper, umber hairlines, a calm blue, a narrow page */
	paper: {
		label: "Paper",
		summary: "Warm off-white paper, umber-tinted rings, a calm blue and a narrow page made for writing. Headings can switch to a serif.",
		signature: "slash-menu",
		scheme: "light",
		...paint({
			canvas: pair("#fbfaf7", "#191918"),
			sidebar: pair("#f7f6f2", "#202020"),
			card: pair("#ffffff", "#1f1f1e"),
			raised: pair("#f7f6f3", "#252524"),
			elevated: pair("#ffffff", "#262625"),
			subtle: pair("#f1efea", "#2a2a29"),
			selected: pair("#f0ede7", "#323231"),
			hairline: pair("#ebe8e1", "#2e2e2d"),
			lineStrong: pair("#e0dcd3", "#3a3a38"),
			controlLine: pair("#8c877d", "#858580"),
			ink: pair("#2c2a25", "#e9e7e2"),
			inkMuted: pair("#69655c", "#a8a59e"),
			faint: pair("#67635a", "#9f9c95"),
			accent: pair("#195aa3", "#84b7eb"),
			accentInk: pair("#ffffff", "#191918"),
			focus: pair("#1c64b5", "#69a7e6"),
		}),
		font: { sm: "12px", base: "15px", lg: "17px", xl: "22px", xxl: "32px" },
		typography: {
			display: typeRole("sans", 40, 700, 48, -0.8),
			pageTitle: typeRole("sans", 30, 700, 38, -0.4),
			section: typeRole("sans", 20, 600, 28),
			cardTitle: typeRole("sans", 16, 600, 24),
			body: typeRole("sans", 15, 400, 24),
			control: typeRole("sans", 14, 500, 20),
			meta: typeRole("sans", 12, 400, 16),
			figure: typeRole("sans", 28, 600, 34, -0.4),
			code: typeRole("mono", 13, 400, 20),
		},
		stroke: { hairline: "1px", control: "1px", focus: "2px", focusGap: "2px" },
		corner: corner(4, 6, 8, 10, 12),
		elevation: {
			control: pair("0 1px 2px rgb(84 72 49 / 0.06)", "0 1px 2px rgb(0 0 0 / 0.4)"),
			card: pair("0 0 0 1px rgb(84 72 49 / 0.08), 0 1px 2px rgb(84 72 49 / 0.06)", "0 0 0 1px rgb(255 255 255 / 0.07), 0 1px 2px rgb(0 0 0 / 0.4)"),
			raised: pair("0 0 0 1px rgb(84 72 49 / 0.09), 0 3px 8px rgb(84 72 49 / 0.1)", "0 0 0 1px rgb(255 255 255 / 0.08), 0 3px 8px rgb(0 0 0 / 0.45)"),
			menu: pair("0 0 0 1px rgb(84 72 49 / 0.1), 0 3px 6px rgb(84 72 49 / 0.08), 0 9px 24px rgb(84 72 49 / 0.14)", "0 0 0 1px rgb(255 255 255 / 0.09), 0 3px 6px rgb(0 0 0 / 0.4), 0 9px 24px rgb(0 0 0 / 0.5)"),
			modal: pair("0 0 0 1px rgb(84 72 49 / 0.1), 0 5px 10px rgb(84 72 49 / 0.1), 0 15px 40px rgb(84 72 49 / 0.2)", "0 0 0 1px rgb(255 255 255 / 0.1), 0 5px 10px rgb(0 0 0 / 0.4), 0 15px 40px rgb(0 0 0 / 0.6)"),
			blur: "0px",
			opacity: "1",
		},
		density: density(30, 28, 240, 44, 900, 708),
		icon: { size: "16px", stroke: "1.5px" },
		motion: motion("cubic-bezier(0.25, 0.8, 0.25, 1)", 120, 180, 240, 320),
	},
	/** warm parchment, terracotta, a literary serif, generous corners */
	parchment: {
		label: "Parchment",
		summary: "Warm parchment and terracotta. A literary serif for headings and replies, a sans for controls, generous corners and a soft paper lift.",
		signature: "chat-composer",
		scheme: "light",
		...paint({
			canvas: pair("#f6f1e7", "#1f1c18"),
			sidebar: pair("#efe8da", "#1a1815"),
			card: pair("#fcf9f3", "#28241f"),
			raised: pair("#f1ebdf", "#2c2822"),
			elevated: pair("#fffdf8", "#2e2a24"),
			subtle: pair("#f1ebe0", "#322d27"),
			selected: pair("#f0eadf", "#36312a"),
			hairline: pair("#e4dbca", "#3a342c"),
			lineStrong: pair("#d8cdb9", "#484137"),
			controlLine: pair("#887d6b", "#8d8476"),
			ink: pair("#2b241d", "#efe7d9"),
			inkMuted: pair("#625747", "#b5aa98"),
			faint: pair("#66594a", "#ab9f8d"),
			accent: pair("#8c3b20", "#ecac91"),
			accentInk: pair("#ffffff", "#1f1c18"),
			focus: pair("#9b4224", "#e48c66"),
		}, {
			// the roles' text, deepened to keep 4.5:1 on their own tints over this palette
			danger: pair("#9b2622", "#fba2a2"),
			warning: pair("#883e09", "#fba660"),
			caution: pair("#714d04", "#facc15"),
			info: pair("#1b46c3", "#8abdfb"),
			success: pair("#106031", "#4ade80"),
			agent: pair("#5e37b9", "#c4b5fd"),
		}),
		font: { base: "15px", lg: "17px", xl: "22px", xxl: "30px" },
		typography: {
			display: typeRole("serif", 40, 500, 48, -0.6),
			pageTitle: typeRole("serif", 28, 500, 36, -0.3),
			section: typeRole("serif", 21, 500, 28),
			cardTitle: typeRole("sans", 15, 600, 22),
			body: typeRole("serif", 17, 400, "1.65"),
			control: typeRole("sans", 14, 500, 20),
			meta: typeRole("sans", 12, 500, 16),
			figure: typeRole("serif", 32, 500, 40, -0.4),
			code: typeRole("mono", 13, 400, 20),
		},
		stroke: { hairline: "1px", control: "1px", focus: "2px", focusGap: "2px" },
		corner: corner(8, 10, 16, 18, 24),
		elevation: {
			control: pair("0 1px 2px rgb(92 72 44 / 0.06)", "0 1px 2px rgb(0 0 0 / 0.4)"),
			card: pair("0 0 0 1px rgb(92 72 44 / 0.08), 0 1px 3px rgb(92 72 44 / 0.06)", "0 0 0 1px rgb(255 245 230 / 0.07), 0 1px 3px rgb(0 0 0 / 0.4)"),
			raised: pair("0 0 0 1px rgb(92 72 44 / 0.08), 0 2px 8px rgb(92 72 44 / 0.1)", "0 0 0 1px rgb(255 245 230 / 0.08), 0 2px 8px rgb(0 0 0 / 0.45)"),
			menu: pair("0 0 0 1px rgb(92 72 44 / 0.08), 0 4px 14px rgb(92 72 44 / 0.1)", "0 0 0 1px rgb(255 245 230 / 0.09), 0 4px 14px rgb(0 0 0 / 0.5)"),
			modal: pair("0 0 0 1px rgb(92 72 44 / 0.08), 0 12px 40px rgb(92 72 44 / 0.16)", "0 0 0 1px rgb(255 245 230 / 0.1), 0 12px 40px rgb(0 0 0 / 0.6)"),
			blur: "0px",
			opacity: "1",
		},
		density: density(36, 36, 260, 52, 768, 680),
		icon: { size: "16px", stroke: "1.5px" },
		motion: motion("cubic-bezier(0.22, 0.68, 0.36, 1)", 150, 220, 280, 320),
	},
	/** carbon studio surfaces, emerald, mono for data */
	carbon: {
		label: "Carbon",
		summary: "Carbon studio surfaces and an emerald brand. Mono for tables, IDs and queries, one-pixel borders and almost no lift.",
		signature: "query-panel",
		scheme: "dark",
		...paint({
			canvas: pair("#fcfcfc", "#161616"),
			sidebar: pair("#f8f8f8", "#121212"),
			card: pair("#ffffff", "#1c1c1c"),
			raised: pair("#f6f6f6", "#202020"),
			elevated: pair("#ffffff", "#242424"),
			subtle: pair("#f1f1f1", "#262626"),
			selected: pair("#ededed", "#2e2e2e"),
			hairline: pair("#e6e6e6", "#2e2e2e"),
			lineStrong: pair("#dadada", "#3a3a3a"),
			controlLine: pair("#878787", "#7d7d7d"),
			ink: pair("#1c1c1c", "#ededed"),
			inkMuted: pair("#5f5f5f", "#a3a3a3"),
			faint: pair("#666666", "#9a9a9a"),
			accent: pair("#116641", "#3ecf8e"),
			accentInk: pair("#ffffff", "#0b1f15"),
			focus: pair("#14774c", "#3ecf8e"),
		}, { success: pair("#116641", "#3ecf8e") }),
		typography: {
			display: typeRole("sans", 32, 500, 38, -0.6),
			pageTitle: typeRole("sans", 22, 500, 28, -0.3),
			section: typeRole("sans", 17, 500, 24),
			cardTitle: typeRole("sans", 14, 500, 20),
			body: typeRole("sans", 14, 400, 20),
			control: typeRole("sans", 13, 400, 18),
			meta: typeRole("mono", 12, 400, 16),
			figure: typeRole("mono", 26, 500, 32, -0.4),
			code: typeRole("mono", 13, 400, 20),
		},
		stroke: { hairline: "1px", control: "1px", focus: "2px", focusGap: "2px" },
		corner: corner(4, 6, 8, 8, 10),
		elevation: {
			control: pair("0 0 0 0 rgb(0 0 0 / 0)", "0 0 0 0 rgb(0 0 0 / 0)"),
			card: pair("0 0 0 1px rgb(0 0 0 / 0.08)", "0 0 0 1px rgb(255 255 255 / 0.07)"),
			raised: pair("0 0 0 1px rgb(0 0 0 / 0.1), 0 2px 6px rgb(0 0 0 / 0.05)", "0 0 0 1px rgb(255 255 255 / 0.09), 0 2px 6px rgb(0 0 0 / 0.3)"),
			menu: pair("0 0 0 1px rgb(0 0 0 / 0.1), 0 4px 12px rgb(0 0 0 / 0.06)", "0 0 0 1px rgb(255 255 255 / 0.09), 0 4px 12px rgb(0 0 0 / 0.3)"),
			modal: pair("0 0 0 1px rgb(0 0 0 / 0.1), 0 8px 24px rgb(0 0 0 / 0.08)", "0 0 0 1px rgb(255 255 255 / 0.1), 0 8px 24px rgb(0 0 0 / 0.4)"),
			blur: "0px",
			opacity: "1",
		},
		density: density(34, 30, 256, 48, 1280, 720),
		icon: { size: "16px", stroke: "1.5px" },
		motion: motion("cubic-bezier(0.16, 1, 0.3, 1)", 100, 140, 200, 280),
	},
	/** a translucent window over whatever is behind it, a coral accent, quick motion */
	glass: {
		label: "Glass",
		summary: "A translucent window over the desktop: a heavy backdrop blur, a one-pixel rim, a coral accent and quick motion. Made for command surfaces.",
		signature: "launcher",
		scheme: "system",
		...paint({
			canvas: pair("#eef0f4", "#141417"),
			sidebar: pair("#e8eaef", "#18181c"),
			card: pair("#fbfbfd", "#1e1e22"),
			raised: pair("#f3f4f7", "#232328"),
			elevated: pair("#fdfdfe", "#26262b"),
			subtle: pair("#f0f1f5", "#2b2b31"),
			selected: pair("#e9ebf0", "#303036"),
			hairline: pair("#e1e3e9", "#2f2f36"),
			lineStrong: pair("#d4d7df", "#3c3c44"),
			controlLine: pair("#818592", "#7f7f8b"),
			ink: pair("#1b1b1f", "#f0f0f3"),
			inkMuted: pair("#575a66", "#a6a6b0"),
			faint: pair("#5f6270", "#9c9ca7"),
			accent: pair("#9f262d", "#ff958e"),
			accentInk: pair("#ffffff", "#1d0b0a"),
			focus: pair("#bb2d35", "#ff7a72"),
		}, {
			// the roles' text, deepened to keep 4.5:1 on their own tints over this palette
			danger: pair("#9e2723", "#fa9797"),
			warning: pair("#8b3f0a", "#fb9a4a"),
			caution: pair("#745004", "#facc15"),
			info: pair("#1b49c9", "#7fb7fb"),
			success: pair("#116333", "#4ade80"),
			agent: pair("#6138bf", "#c4b5fd"),
		}),
		typography: {
			display: typeRole("sans", 30, 600, 36, -0.6),
			pageTitle: typeRole("sans", 20, 600, 26, -0.3),
			section: typeRole("sans", 16, 600, 22, -0.1),
			cardTitle: typeRole("sans", 14, 600, 20),
			body: typeRole("sans", 14, 400, 20),
			control: typeRole("sans", 14, 500, 20),
			meta: typeRole("sans", 12, 500, 16),
			figure: typeRole("sans", 26, 600, 32, -0.4),
			code: typeRole("mono", 12, 400, 18),
		},
		stroke: { hairline: "1px", control: "1px", focus: "2px", focusGap: "2px" },
		corner: corner(4, 8, 10, 12, 16),
		elevation: {
			control: pair("0 1px 2px rgb(20 20 30 / 0.06)", "0 1px 2px rgb(0 0 0 / 0.4)"),
			card: pair("0 0 0 1px rgb(255 255 255 / 0.6), 0 1px 3px rgb(20 20 30 / 0.08)", "0 0 0 1px rgb(255 255 255 / 0.1), 0 1px 3px rgb(0 0 0 / 0.4)"),
			raised: pair("0 0 0 1px rgb(255 255 255 / 0.65), 0 4px 14px rgb(20 20 30 / 0.12)", "0 0 0 1px rgb(255 255 255 / 0.11), 0 4px 14px rgb(0 0 0 / 0.45)"),
			menu: pair("0 0 0 1px rgb(255 255 255 / 0.7), 0 10px 30px rgb(20 20 30 / 0.16)", "0 0 0 1px rgb(255 255 255 / 0.12), 0 10px 30px rgb(0 0 0 / 0.5)"),
			modal: pair("0 0 0 1px rgb(255 255 255 / 0.8), 0 24px 60px rgb(20 20 30 / 0.25)", "0 0 0 1px rgb(255 255 255 / 0.14), 0 24px 60px rgb(0 0 0 / 0.6)"),
			blur: "40px",
			opacity: "0.74",
		},
		density: density(40, 32, 220, 52, 960, 750),
		icon: { size: "16px", stroke: "1.5px" },
		motion: motion("cubic-bezier(0.22, 1, 0.36, 1)", 80, 120, 180, 260),
	},
	/** neo-brutal: cream and butter, black ink, hard offsets, chunky corners */
	sunburst: {
		label: "Sunburst",
		summary: "Neo-brutal and playful. Cream and butter yellows, black ink, two-pixel strokes, hard ink offsets and a grotesk with its mono.",
		signature: "task-card",
		scheme: "light",
		...paint({
			canvas: pair("#fff8e3", "#16140f"),
			sidebar: pair("#ffeeb0", "#1f1b10"),
			card: pair("#fffdf5", "#1c1a14"),
			raised: pair("#fff4cc", "#221f17"),
			elevated: pair("#ffffff", "#24211a"),
			subtle: pair("#fff1c4", "#2a261c"),
			selected: pair("#ffe895", "#332e21"),
			hairline: pair("#141414", "#f5ecd0"),
			lineStrong: pair("#141414", "#f5ecd0"),
			controlLine: pair("#141414", "#f5ecd0"),
			ink: pair("#141414", "#fbf3dc"),
			inkMuted: pair("#4a4331", "#cfc3a3"),
			faint: pair("#4f4836", "#c4b896"),
			accent: only("#ffd21f"),
			accentInk: only("#141414"),
			focus: pair("#141414", "#ffd21f"),
		}, {
			// the yellow is a fill, never text on cream: the kit's accent, which links and labels also use, is ink
			accent: pair("#141414", "#ffd21f"),
			accentFg: pair("#ffd21f", "#141414"),
			danger: pair("#a6231c", "#f98b8b"),
			warning: pair("#8e4400", semantic.color.warning.dark),
			caution: pair("#715400", semantic.color.caution.dark),
			info: pair("#1f4ec2", "#70aefb"),
			success: pair("#1c6630", semantic.color.success.dark),
			done: pair("#4b3fc9", semantic.color.done.dark),
			agent: pair("#6934c7", semantic.color.agent.dark),
			neutral: pair("#4f4836", "#c4b896"),
		}),
		signal: { accent: only("#ffd21f"), onAccent: only("#141414"), success: only("#b6f04a"), warning: only("#ff9f43"), danger: only("#ff7eb6"), info: only("#62dbe8") },
		family: { sans: grotesk, mono: groteskMono, serif },
		typography: {
			display: typeRole("sans", 40, 700, 44, -1.2),
			pageTitle: typeRole("sans", 26, 700, 32, -0.6),
			section: typeRole("sans", 20, 700, 26, -0.3),
			cardTitle: typeRole("sans", 16, 700, 22),
			body: typeRole("sans", 14, 400, 20),
			control: typeRole("sans", 14, 600, 20),
			meta: typeRole("mono", 12, 400, 16),
			figure: typeRole("sans", 32, 700, 38, -0.8),
			code: typeRole("mono", 13, 400, 20),
		},
		stroke: { hairline: "2px", control: "2px", focus: "2px", focusGap: "2px" },
		corner: corner(4, 8, 10, 12, 12),
		// hard ink offsets; in the dark, cream strokes and a yellow offset
		elevation: {
			control: pair("2px 2px 0 0 rgb(20 20 20 / 1)", "2px 2px 0 0 rgb(255 210 31 / 1)"),
			card: pair("0 0 0 2px rgb(20 20 20 / 1), 2px 2px 0 2px rgb(20 20 20 / 1)", "0 0 0 2px rgb(245 236 208 / 1), 2px 2px 0 2px rgb(255 210 31 / 1)"),
			raised: pair("0 0 0 2px rgb(20 20 20 / 1), 3px 3px 0 2px rgb(20 20 20 / 1)", "0 0 0 2px rgb(245 236 208 / 1), 3px 3px 0 2px rgb(255 210 31 / 1)"),
			menu: pair("0 0 0 2px rgb(20 20 20 / 1), 4px 4px 0 2px rgb(20 20 20 / 1)", "0 0 0 2px rgb(245 236 208 / 1), 4px 4px 0 2px rgb(255 210 31 / 1)"),
			modal: pair("0 0 0 2px rgb(20 20 20 / 1), 6px 6px 0 2px rgb(20 20 20 / 1)", "0 0 0 2px rgb(245 236 208 / 1), 6px 6px 0 2px rgb(255 210 31 / 1)"),
			blur: "0px",
			opacity: "1",
		},
		density: density(40, 36, 240, 56, 1120, 680),
		icon: { size: "16px", stroke: "2.5px" },
		motion: motion("cubic-bezier(0.3, 1.3, 0.5, 1)", 120, 180, 240, 300),
	},
	/** the default language with more air: roomier rows, rounder corners, softer shadows, slower motion */
	roomy: {
		label: "Roomy",
		summary: "The default language with more air. Taller rows, wider spacing, rounder corners, larger type, soft wide shadows and unhurried springs.",
		signature: "task-card",
		scheme: "system",
		...paint({
			canvas: pair("#f7f6f8", "#0e0d10"),
			sidebar: pair("#f1eff3", "#0b0a0d"),
			card: pair("#ffffff", "#151418"),
			raised: pair("#f8f7f9", "#1b1a1f"),
			elevated: pair("#ffffff", "#1d1c21"),
			subtle: pair("#f2f0f4", "#222126"),
			selected: pair("#ece9ef", "#2a282e"),
			hairline: pair("#ebe8ee", "#26242a"),
			lineStrong: pair("#e0dce4", "#322f36"),
			controlLine: pair("#86838b", "#7d7a83"),
			ink: pair("#1a181d", "#f7f6f8"),
			inkMuted: pair("#5d5a63", "#a8a5ad"),
			faint: pair("#66636c", "#9d9aa3"),
			accent: pair("#7a2248", "#dd90ae"),
			accentInk: pair("#ffffff", "#2a0b18"),
			focus: pair("#7a2248", "#dd90ae"),
		}),
		font: { xxs: "11px", xs: "12px", meta: "13px", sm: "14px", base: "15px", prose: "16px", lg: "17px", xl: "21px", xxl: "26px" },
		typography: {
			display: typeRole("sans", 34, 680, 42, -0.8),
			pageTitle: typeRole("sans", 26, 600, 34, -0.5),
			section: typeRole("sans", 17, 600, 24, -0.2),
			cardTitle: typeRole("sans", 16, 600, 22),
			body: typeRole("sans", 14, 450, 22),
			control: typeRole("sans", 14, 500, 20),
			meta: typeRole("sans", 13, 450, 18),
			figure: typeRole("sans", 32, 600, 38, -0.6),
			code: typeRole("mono", 13, 450, 20),
		},
		weight: { regular: "450", medium: "500", semibold: "600", bold: "680" },
		leading: { solid: "1", title: "1.25", label: "1.4", body: "1.55", prose: "1.65" },
		stroke: { hairline: "1px", control: "1px", focus: "2px", focusGap: "2px" },
		corner: corner(8, 12, 18, 16, 20),
		elevation: {
			control: pair("0 1px 3px rgb(26 24 29 / 0.06)", "0 1px 3px rgb(0 0 0 / 0.4)"),
			card: pair("0 0 0 1px rgb(26 24 29 / 0.04), 0 2px 8px rgb(26 24 29 / 0.05)", "0 0 0 1px rgb(255 255 255 / 0.05), 0 2px 8px rgb(0 0 0 / 0.4)"),
			raised: pair("0 0 0 1px rgb(26 24 29 / 0.04), 0 6px 20px rgb(26 24 29 / 0.08)", "0 0 0 1px rgb(255 255 255 / 0.06), 0 6px 20px rgb(0 0 0 / 0.45)"),
			menu: pair("0 0 0 1px rgb(26 24 29 / 0.05), 0 12px 32px rgb(26 24 29 / 0.12)", "0 0 0 1px rgb(255 255 255 / 0.07), 0 12px 32px rgb(0 0 0 / 0.55)"),
			modal: pair("0 0 0 1px rgb(26 24 29 / 0.05), 0 24px 64px rgb(26 24 29 / 0.16)", "0 0 0 1px rgb(255 255 255 / 0.08), 0 24px 64px rgb(0 0 0 / 0.6)"),
			blur: "0px",
			opacity: "1",
		},
		density: density(44, 34, 268, 56, 1120, 700),
		icon: { size: "18px", stroke: "1.5px" },
		motion: { ...motion("cubic-bezier(0.22, 1, 0.36, 1)", 140, 200, 280, 480), hover: "200ms", enter: "200ms", exit: "140ms", peek: "520ms", spring: "spring(420 34)", springSoft: "spring(800 56)" },
		space: { px: "1px", xxs: "3px", xs: "5px", sm: "8px", md: "10px", lg: "15px", xl: "20px", xxl: "30px" },
	},
	/** the default language with less air: a smaller type scale, and rows and controls to match */
	dense: {
		label: "Dense",
		summary: "The default language with less air. Page text at 13 and meta at 12, titles that stop at 18, shorter rows and controls to match. For boards, lists and tables that hold a lot.",
		signature: "status-row",
		scheme: "system",
		// the token set's own colors: a record changes size here, not look
		color: semantic.color,
		// the ladder brought down where text is read, not where it is already the smallest: the UI's text
		// and the page's meet at 13, tight counts and meta at 12, and reading text keeps its size
		font: { xxs: "10px", xs: "12px", meta: "12px", sm: "13px", base: "13px", prose: "15px", lg: "15px", xl: "16px", xxl: "18px" },
		typography: {
			display: typeRole("sans", 26, 700, 30, -0.6),
			pageTitle: typeRole("sans", 18, 600, 24, -0.3),
			section: typeRole("sans", 14, 600, 20),
			cardTitle: typeRole("sans", 14, 600, 18),
			body: typeRole("sans", 13, 450, 18),
			control: typeRole("sans", 13, 500, 18),
			meta: typeRole("sans", 12, 450, 16),
			figure: typeRole("sans", 24, 600, 28, -0.4),
			code: typeRole("mono", 12, 450, 16),
		},
		leading: { solid: "1", title: "1.25", label: "1.3", body: "1.45", prose: "1.55" },
		// a chip keeps its 24px, the smallest target a pointer can hit, instead of a step under the control
		density: { ...density(32, 26, 232, 40, 1120, 656), chip: "24px" },
	},
} as const satisfies Record<string, ThemeEntry>

export type ThemeName = keyof typeof themes
export const themeNames = Object.keys(themes) as ReadonlyArray<ThemeName>

/**
 * A template that starts in a theme other than the default. None do: every template speaks the
 * default language, so they read as one app; the other themes are choices a person makes.
 */
export const templateThemes: Readonly<Record<string, ThemeName>> = {}

/** Names the first themes shipped under, kept so existing imports work. */
export const themeAliases = { tracker: "midnight", workspace: "paper", builder: "carbon" } as const satisfies Record<string, ThemeName>

/** Keys of a theme that aren't token groups. */
export const themeMeta: ReadonlyArray<string> = ["label", "summary", "signature", "scheme"]

/** A theme's value for every role group: its own where it sets one, the defaults elsewhere. */
export const roleValues = (name: ThemeName | "default"): RoleGroups => {
	const theme = (name === "default" ? {} : themes[name]) as Partial<Record<keyof RoleGroups, object>>
	return Object.fromEntries(
		(Object.keys(roles) as ReadonlyArray<keyof RoleGroups>).map((group) => [group, { ...roles[group], ...theme[group] }]),
	) as unknown as RoleGroups
}

