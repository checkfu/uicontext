import { inFrame, type Paint, type Shape } from "../../../canvas/Scene.ts"
import type { FileVersion } from "../../../domain/FileVersion.ts"
import { sampleNow } from "../../shared/clock.ts"
import type { Collaborator, ColorToken, DesignFile, DesignPage, NumberToken, PinnedThread, TextToken } from "../domain/Design.ts"

// The sample file: "Habit app — v2", a habit tracker's screens on three pages. Cover holds the
// title card; Flows the onboarding and home screens with a prototype between them; Style guide the
// colors, the type scale, the Button with its variant × size grid, the habit card and the avatar.
// Colors come from tokens with light and dark values. Three collaborators are in the file and have
// left comments; one screen is ready for dev and one is built.

const fill = (id: string, color: string, token?: string): ReadonlyArray<Paint> => [{ id: `${id}-fill`, color, ...(token !== undefined && { token }) }]
const font = (size: number, weight = 400, align: "left" | "center" | "right" = "left", lineHeight = 1.35) =>
	({ family: "Inter", size, weight, lineHeight, letterSpacing: size >= 28 ? -0.4 : 0, align })

// a third theme, Spring, past light and dark
export const colorTokens: ReadonlyArray<ColorToken> = [
	{ name: "color/bg", light: "#FFFFFF", dark: "#0F1115", themes: { spring: "#FFF8EE" } },
	{ name: "color/surface", light: "#F4F5F7", dark: "#1A1D23", themes: { spring: "#FCEBD9" } },
	{ name: "color/ink", light: "#16181D", dark: "#F3F4F6", themes: { spring: "#3A2414" } },
	{ name: "color/muted", light: "#5E6470", dark: "#9BA1AC", themes: { spring: "#8A6A52" } },
	{ name: "color/accent", light: "#3D5AFE", dark: "#8C9EFF", themes: { spring: "#2F9E5B" } },
	{ name: "color/on-accent", light: "#FFFFFF", dark: "#0F1115", themes: { spring: "#FFFFFF" } },
	{ name: "color/streak", light: "#FF8A3D", dark: "#FFA766", themes: { spring: "#E5484D" } },
]
export const numberTokens: ReadonlyArray<NumberToken> = [
	{ name: "radius/sm", value: 6 }, { name: "radius/md", value: 8 }, { name: "radius/lg", value: 16 },
	{ name: "space/2", value: 8 }, { name: "space/3", value: 12 }, { name: "space/4", value: 16 }, { name: "space/6", value: 24 },
]
export const textTokens: ReadonlyArray<TextToken> = [
	{ name: "Display/32", size: 32, weight: 700, lineHeight: 1.15 },
	{ name: "Title/20", size: 20, weight: 600, lineHeight: 1.3 },
	{ name: "Body/15", size: 15, weight: 400, lineHeight: 1.45 },
	{ name: "Caption/12", size: 12, weight: 500, lineHeight: 1.3 },
]

const light = (name: string) => colorTokens.find((t) => t.name === name)!.light
const tok = (id: string, name: string) => fill(id, light(name), name)

// --- components -----------------------------------------------------------------------------------

const variants = ["primary", "secondary", "ghost"] as const
const sizes = [["sm", 32, 13, 12], ["md", 40, 15, 16], ["lg", 52, 16, 20]] as const
const sizeWidth = { sm: 96, md: 120, lg: 160 } as const
const buttonLook = {
	primary: { fill: "color/accent", ink: "color/on-accent", stroke: null },
	secondary: { fill: "color/surface", ink: "color/ink", stroke: null },
	ghost: { fill: null, ink: "color/accent", stroke: "color/accent" },
} as const

const buttonId = (variant: string, size: string) => `btn-${variant}-${size}`

const buttonComponent = (variant: typeof variants[number], size: typeof sizes[number], x: number, y: number): ReadonlyArray<Shape> => {
	const [name, h, text, pad] = size
	const id = buttonId(variant, name)
	const look = buttonLook[variant]
	return inFrame({
		id, kind: "component", name: `Variant=${variant}, Size=${name}`, parent: "button-set", x, y, w: sizeWidth[name], h,
		variant: { variant, size: name }, radius: name === "lg" ? 14 : 8,
		fills: look.fill === null ? [] : tok(id, look.fill),
		...(look.stroke !== null && { strokes: tok(`${id}-s`, look.stroke), strokeWidth: 1.5 }),
		layout: { direction: "row", gap: 8, padding: [0, pad, 0, pad], alignX: "center", alignY: "center" },
	}, [
		{ id: `${id}-label`, kind: "text", name: "Label", x: pad, y: (h - text * 1.3) / 2, w: sizeWidth[name] - pad * 2, h: text * 1.3, text: "Button", fills: tok(`${id}-label`, look.ink), font: font(text, 600, "center", 1.3), sizingW: "fill" },
	])
}

const setX = 0, setY = 640
const buttonSet: ReadonlyArray<Shape> = [
	{ id: "button-set", kind: "frame", name: "Button", x: setX, y: setY, w: 600, h: 260, componentSet: true, fills: fill("button-set", "#FFFFFF") },
	...variants.flatMap((variant, row) => sizes.flatMap((size, col) => buttonComponent(variant, size, setX + 32 + col * 190, setY + 40 + row * 72))),
]

const habitCardMain: ReadonlyArray<Shape> = inFrame(
	{ id: "habit-card", kind: "component", name: "Habit card", x: 680, y: 640, w: 342, h: 88, radius: 16, fills: tok("habit-card", "color/bg"),
		effects: [{ id: "habit-card-shadow", kind: "drop-shadow", x: 0, y: 2, blur: 12, spread: 0, color: "#16181D14" }] },
	[
		{ id: "habit-card-check", kind: "ellipse", name: "Check", x: 20, y: 28, w: 32, h: 32, strokes: tok("habit-card-check-s", "color/accent"), strokeWidth: 2, fills: [] },
		{ id: "habit-card-name", kind: "text", name: "Habit", x: 68, y: 22, w: 180, h: 22, text: "Morning run", fills: tok("habit-card-name", "color/ink"), font: font(16, 600) },
		{ id: "habit-card-meta", kind: "text", name: "Schedule", x: 68, y: 46, w: 180, h: 18, text: "Every day · 20 min", fills: tok("habit-card-meta", "color/muted"), font: font(13) },
		{ id: "habit-card-streak", kind: "text", name: "Streak", x: 262, y: 32, w: 60, h: 22, text: "🔥 12", fills: tok("habit-card-streak", "color/streak"), font: font(15, 600, "right") },
	],
)

const avatarMain: ReadonlyArray<Shape> = inFrame(
	{ id: "avatar", kind: "component", name: "Avatar", x: 680, y: 780, w: 40, h: 40, radius: 20, fills: tok("avatar", "color/accent") },
	[{ id: "avatar-initials", kind: "text", name: "Initials", x: 0, y: 10, w: 40, h: 20, text: "AK", fills: tok("avatar-initials", "color/on-accent"), font: font(14, 600, "center", 1.4) }],
)

export const allComponents: ReadonlyArray<Shape> = [...buttonSet, ...habitCardMain, ...avatarMain]

// --- style guide ------------------------------------------------------------------------------------

const label = (id: string, text: string, x: number, y: number, w: number, size = 12, weight = 500, token = "color/muted"): Shape =>
	({ id, kind: "text", name: text, x, y, w, h: Math.ceil(size * 1.35), text, fills: tok(id, token), font: font(size, weight) })

const colorsFrame: ReadonlyArray<Shape> = inFrame(
	{ id: "colors", kind: "frame", name: "Colors", x: 0, y: 0, w: 1022, h: 248, fills: tok("colors", "color/bg"), radius: 16, clip: true },
	[
		label("colors-title", "Colors", 32, 28, 300, 20, 600, "color/ink"),
		...colorTokens.flatMap((t, i): ReadonlyArray<Shape> => {
			const x = 32 + i * 138
			// each swatch is drawn by hand, the same way: the critique offers it as a component
			return [
				{ id: `swatch-${i}`, kind: "frame", name: "Swatch", parent: "colors", x, y: 72, w: 122, h: 136, fills: [] },
				{ id: `swatch-${i}-chip`, kind: "rect", name: "Color", parent: `swatch-${i}`, x, y: 72, w: 122, h: 88, radius: 10, fills: tok(`swatch-${i}-chip`, t.name), strokes: [{ id: `swatch-${i}-s`, color: "#16181D", opacity: 0.08 }], strokeWidth: 1 },
				{ ...label(`swatch-${i}-name`, t.name.replace("color/", ""), x, 172, 122, 13, 600, "color/ink"), name: "Name", parent: `swatch-${i}` },
				{ ...label(`swatch-${i}-hex`, t.light, x, 192, 122, 12, 400), name: "Hex", parent: `swatch-${i}` },
			]
		}),
	],
)

const typeSamples = ["Small steps, every day", "Your streaks this week", "Pick three habits. We'll keep count while your streaks grow.", "Every day · 20 min"]

const typeFrame: ReadonlyArray<Shape> = inFrame(
	{ id: "type", kind: "frame", name: "Type", x: 0, y: 296, w: 1022, h: 292, fills: tok("type", "color/bg"), radius: 16, clip: true },
	[
		label("type-title", "Type", 32, 28, 300, 20, 600, "color/ink"),
		...textTokens.flatMap((t, i): ReadonlyArray<Shape> => {
			const y = 72 + [0, 56, 100, 140][i]!
			return [
				label(`type-${i}-name`, `${t.name} · ${t.weight}`, 32, y + Math.round((t.size * t.lineHeight - 16) / 2), 200, 12, 500),
				{ id: `type-${i}`, kind: "text", name: t.name, x: 248, y, w: 740, h: Math.ceil(t.size * t.lineHeight), text: typeSamples[i]!, fills: tok(`type-${i}`, "color/ink"), font: font(t.size, t.weight, "left", t.lineHeight) },
			]
		}),
	],
)

const componentsPage: ReadonlyArray<Shape> = [...colorsFrame, ...typeFrame, ...allComponents]

/** An instance of a main component at (x, y), its layers copied with fresh ids and text overrides. */
export const instanceOf = (mainId: string, id: string, x: number, y: number, parent: string | null, overrides: Readonly<Record<string, string>> = {}, w?: number): ReadonlyArray<Shape> => {
	const main = allComponents.find((s) => s.id === mainId)!
	const kids = allComponents.filter((s) => s.parent === mainId)
	const width = w ?? main.w
	return [
		{ ...main, id, kind: "instance", name: main.kind === "component" && main.parent === "button-set" ? "Button" : main.name, component: mainId, parent, x, y, w: width, variant: undefined } as Shape,
		...kids.map((k) => ({
			...k, id: `${id}:${k.id.slice(mainId.length + 1)}`, parent: id, x: x + (k.x - main.x), y: y + (k.y - main.y),
			...(k.sizingW === "fill" && { w: width - (k.x - main.x) * 2 }),
			...(overrides[k.name] !== undefined && { text: overrides[k.name] }),
		})),
	]
}

// --- pages ----------------------------------------------------------------------------------------

const cover: ReadonlyArray<Shape> = inFrame(
	{ id: "cover", kind: "frame", name: "Cover", x: 0, y: 0, w: 1440, h: 960, fills: [...tok("cover", "color/accent"), { id: "cover-glow", color: "#9B5CFF", gradient: { angle: 135, stops: [{ color: "#9B5CFF", at: 0 }, { color: "#9B5CFF00", at: 0.6 }] } }], clip: true },
	[
		{ id: "cover-ring", kind: "ellipse", name: "Ring", x: 920, y: 180, w: 600, h: 600, fills: [], strokes: [{ id: "cover-ring-s", color: "#FFFFFF", opacity: 0.25 }], strokeWidth: 48 },
		{ id: "cover-title", kind: "text", name: "Title", x: 120, y: 360, w: 900, h: 120, text: "Habit app — v2", fills: fill("cover-title", "#FFFFFF"), font: font(96, 700, "left", 1.1) },
		{ id: "cover-sub", kind: "text", name: "Subtitle", x: 124, y: 500, w: 700, h: 40, text: "Onboarding and home redesign · Ready for review", fills: [{ id: "cover-sub-fill", color: "#FFFFFF", opacity: 0.8 }], font: font(28, 400) },
		{ id: "cover-team", kind: "text", name: "Team", x: 124, y: 820, w: 600, h: 28, text: "Priya Iyer, Tom Okafor, Leah Brandt", fills: [{ id: "cover-team-fill", color: "#FFFFFF", opacity: 0.7 }], font: font(18, 500) },
	],
)

const habits = [["Morning run", "Every day · 20 min", "🔥 12"], ["Read 10 pages", "Weekdays", "🔥 5"], ["Water the plants", "Mon, Thu", "🔥 3"]] as const

const homeScreen = (id: string, x: number, name: string, dark: boolean): ReadonlyArray<Shape> => {
	const bg = dark ? "#0F1115" : light("color/surface")
	const ink = dark ? "#F3F4F6" : light("color/ink")
	const muted = dark ? "#9BA1AC" : light("color/muted")
	const card = dark ? "#1A1D23" : "#FFFFFF"
	const list = `${id}-list`
	return [
		...inFrame({ id, kind: "frame", name, x, y: 0, w: 390, h: 844, fills: dark ? fill(id, bg) : tok(id, "color/surface"), clip: true }, [
			{ id: `${id}-date`, kind: "text", name: "Date", x: 24, y: 64, w: 200, h: 20, text: "Monday, Nov 30", fills: dark ? fill(`${id}-date`, muted) : tok(`${id}-date`, "color/muted"), font: font(14, 500) },
			{ id: `${id}-title`, kind: "text", name: "Today", x: 24, y: 86, w: 240, h: 40, text: "Today", fills: dark ? fill(`${id}-title`, ink) : tok(`${id}-title`, "color/ink"), font: font(32, 700, "left", 1.2) },
			...instanceOf("avatar", `${id}-avatar`, 326, 82, id),
			{ id: list, kind: "frame", name: "Habits", x: 24, y: 152, w: 342, h: 312, fills: [], sizingH: "hug",
				layout: { direction: "column", gap: 16, padding: [0, 0, 0, 0], alignX: "start", alignY: "start" } },
			{ id: `${id}-tabbar`, kind: "rect", name: "Tab bar", x: 0, y: 760, w: 390, h: 84, fills: fill(`${id}-tabbar`, card),
				effects: [{ id: `${id}-tabbar-shadow`, kind: "drop-shadow", x: 0, y: -1, blur: 0, spread: 0, color: dark ? "#FFFFFF14" : "#16181D14" }] },
		]),
		...habits.flatMap(([title, meta, streak], i) => {
			const card = instanceOf("habit-card", `${id}-card-${i}`, x + 24, 152 + i * 104, list, { Habit: title, Schedule: meta, Streak: streak })
			return dark ? card.map((s) => s.kind === "instance" ? { ...s, fills: fill(s.id, "#1A1D23") } : s.name === "Habit" ? { ...s, fills: fill(s.id, ink) } : s) : card
		}),
	]
}

const welcome: ReadonlyArray<Shape> = [
	...inFrame({ id: "welcome", kind: "frame", name: "Onboarding / 1 Welcome", x: 0, y: 0, w: 390, h: 844, fills: tok("welcome", "color/bg"), clip: true,
		grids: [{ id: "welcome-grid", pattern: "columns", count: 4, gutter: 16, margin: 32, size: 8 }] }, [
		{ id: "welcome-sun", kind: "ellipse", name: "Sun", x: 95, y: 156, w: 200, h: 200, fills: fill("welcome-sun", "#FFD166") },
		{ id: "welcome-hill", kind: "ellipse", name: "Hill", x: -60, y: 300, w: 510, h: 140, fills: fill("welcome-hill", "#B8F2C9") },
		{ id: "welcome-title", kind: "text", name: "Title", x: 32, y: 470, w: 326, h: 80, text: "Small steps,\nevery day", fills: tok("welcome-title", "color/ink"), font: font(32, 700, "left", 1.2) },
		{ id: "welcome-body", kind: "text", name: "Body", x: 32, y: 562, w: 326, h: 44, text: "Pick three habits. We'll keep count while your streaks grow.", fills: tok("welcome-body", "color/muted"), font: font(15, 400, "left", 1.45) },
		{ id: "welcome-dots", kind: "text", name: "Pager", x: 32, y: 660, w: 326, h: 20, text: "● ○ ○", fills: tok("welcome-dots", "color/accent"), font: font(12, 400, "center") },
	]),
	...instanceOf(buttonId("primary", "lg"), "welcome-cta", 32, 724, "welcome", { Label: "Get started" }, 326),
]

const empty: ReadonlyArray<Shape> = [
	...inFrame({ id: "empty", kind: "frame", name: "Empty state — no habits yet", x: 1410, y: 0, w: 390, h: 844, fills: tok("empty", "color/surface"), clip: true }, [
		{ id: "empty-title", kind: "text", name: "Today", x: 24, y: 86, w: 240, h: 40, text: "Today", fills: tok("empty-title", "color/ink"), font: font(32, 700, "left", 1.2) },
		{ id: "empty-icon", kind: "ellipse", name: "Icon", x: 171, y: 330, w: 48, h: 48, fills: tok("empty-icon", "color/accent") },
		{ id: "empty-head", kind: "text", name: "Heading", x: 48, y: 398, w: 294, h: 26, text: "No habits yet", fills: tok("empty-head", "color/ink"), font: font(20, 600, "center") },
		{ id: "empty-body", kind: "text", name: "Body", x: 48, y: 430, w: 294, h: 44, text: "Start with one small thing you want to do every day.", fills: tok("empty-body", "color/muted"), font: font(15, 400, "center", 1.45) },
	]),
	...instanceOf(buttonId("primary", "md"), "empty-cta", 1410 + 115, 500, "empty", { Label: "Add a habit" }, 160),
]

const flows: ReadonlyArray<Shape> = [...welcome, ...homeScreen("home", 470, "Home — light", false), ...homeScreen("home-dark", 940, "Home — dark", true), ...empty]

const pages: ReadonlyArray<DesignPage> = [
	{ id: "cover", name: "Cover", shapes: cover },
	{ id: "flows", name: "Flows", shapes: flows },
	{ id: "components", name: "Style guide", shapes: componentsPage },
]

// --- people, comments, versions ---------------------------------------------------------------------

export const collaborators: ReadonlyArray<Collaborator> = [
	{ id: "priya", name: "Priya Iyer", kind: "person", color: "#E5484D" },
	{ id: "tom", name: "Tom Okafor", kind: "person", color: "#30A46C" },
	{ id: "leah", name: "Leah Brandt", kind: "person", color: "#8E4EC6" },
]
export const me: Collaborator = { id: "alex", name: "Alex Kim", kind: "person", color: "#0090FF" }

const minutesAgo = (n: number) => new Date(Date.parse(sampleNow) - n * 60_000).toISOString()
const person = (c: Collaborator) => ({ id: c.id, name: c.name, kind: c.kind })

const threads: ReadonlyArray<PinnedThread> = [
	{ id: "t-gap", page: "flows", x: 860, y: 300, shape: "home-list", comments: [
		{ id: "c1", actor: person(collaborators[0]!), body: "Can we tighten the gap to 12?", at: minutesAgo(48) },
		{ id: "c2", actor: person(collaborators[1]!), body: "12 felt cramped on the small phone. Trying 14.", at: minutesAgo(31) },
	] },
	{ id: "t-copy", page: "flows", x: 300, y: 480, shape: "welcome-title", comments: [
		{ id: "c3", actor: person(collaborators[1]!), body: "Copy approved ✓", at: minutesAgo(140) },
	] },
	{ id: "t-icon", page: "flows", x: 1640, y: 340, shape: "empty-icon", comments: [
		{ id: "c4", actor: person(collaborators[2]!), body: "@dev this icon is 20px, not 24", at: minutesAgo(25) },
	] },
]

const versions: ReadonlyArray<FileVersion> = [
	{ id: "v-now", name: null, author: me.name, at: minutesAgo(2) },
	{ id: "v-auto-3", name: null, author: collaborators[1]!.name, at: minutesAgo(31) },
	{ id: "v-auto-2", name: null, author: collaborators[0]!.name, at: minutesAgo(52) },
	{ id: "v-handoff", name: "Handoff — sprint 14", note: "Home and onboarding ready for build.", author: collaborators[0]!.name, at: minutesAgo(60 * 26) },
	{ id: "v-auto-1", name: null, author: collaborators[2]!.name, at: minutesAgo(60 * 50) },
	{ id: "v-crit", name: "Before crit", author: me.name, at: minutesAgo(60 * 76) },
]

/** "Before crit": the home list still spaced at 24. */
const beforeCrit: ReadonlyArray<DesignPage> = pages.map((p) => p.id !== "flows" ? p : {
	...p,
	shapes: p.shapes.map((s) => (s.id === "home-list" || s.id === "home-dark-list") && s.layout !== undefined ? { ...s, layout: { ...s.layout, gap: 24 } } : s),
})

export const seedFile: DesignFile = {
	id: "habit-app",
	name: "Habit app — v2",
	project: "Mobile",
	pages,
	colors: colorTokens,
	themes: [{ id: "spring", name: "Spring" }],
	numbers: numberTokens,
	text: textTokens,
	wires: [
		{ id: "w1", from: "welcome-cta", to: "home", label: "On tap → Smart animate", trigger: "tap", delay: 800, animation: "smart" },
		{ id: "w2", from: "empty-cta", to: "welcome", label: "On tap → Instant", trigger: "tap", delay: 800, animation: "instant" },
	],
	dev: { home: "ready", welcome: "completed" },
	threads,
	versions,
	snapshots: { "v-handoff": pages, "v-crit": beforeCrit },
	collaborators,
	me,
	sharing: {
		general: "restricted",
		entries: [
			{ id: me.id, name: me.name, kind: "person", role: "owner", lockedReason: "Owner", you: true },
			{ id: "priya", name: "Priya Iyer", kind: "person", role: "edit" },
			{ id: "tom", name: "Tom Okafor", kind: "person", role: "edit" },
			{ id: "leah", name: "Leah Brandt", kind: "person", role: "view", detail: "Engineering" },
		],
	},
	team: [
		{ id: "sam", name: "Sam Rivera", kind: "person" },
		{ id: "mei", name: "Mei Tanaka", kind: "person" },
		{ id: "jonah", name: "Jonah Weiss", kind: "person" },
	],
}

// --- the team's other files ---------------------------------------------------------------------------

/** The team's folders. */
export const seedFolders: ReadonlyArray<{ readonly id: string; readonly name: string }> = [
	{ id: "mobile", name: "Mobile app" },
	{ id: "web", name: "Website" },
]

const owner = (c: Collaborator) => ({ id: c.id, name: c.name, kind: "person" as const, role: "owner", lockedReason: "Owner" })

/** A file with the habit app's tokens and team, its own pages, and one autosave `ago` minutes back. */
/** `myRole` "none": a team file the person has no seat on yet; opening it joins it. */
export const teamFile = (id: string, name: string, project: string, filePages: ReadonlyArray<DesignPage>, ago: number, by: Collaborator, myRole: "owner" | "edit" | "view" | "none"): DesignFile => ({
	...seedFile,
	id,
	name,
	project,
	pages: filePages,
	wires: [],
	dev: {},
	threads: [],
	versions: [{ id: `${id}-v1`, name: null, author: by.name, at: minutesAgo(ago) }],
	snapshots: {},
	sharing: {
		general: "restricted",
		entries: myRole === "owner"
			? [{ ...owner(me), you: true }]
			: myRole === "none"
				? [owner(by)]
				: [owner(by), { id: me.id, name: me.name, kind: "person", role: myRole, you: true }],
	},
})

const site: ReadonlyArray<Shape> = inFrame(
	{ id: "site", kind: "frame", name: "Landing — desktop", x: 0, y: 0, w: 1440, h: 900, fills: fill("site", "#FFFDF8"), clip: true },
	[
		{ id: "site-logo", kind: "text", name: "Logo", x: 80, y: 36, w: 200, h: 28, text: "Streaks", fills: fill("site-logo", "#16181D"), font: font(22, 700) },
		{ id: "site-nav", kind: "text", name: "Nav", x: 980, y: 40, w: 380, h: 20, text: "Features     Pricing     Stories     Sign in", fills: fill("site-nav", "#5E6470"), font: font(15, 500, "right") },
		{ id: "site-title", kind: "text", name: "Headline", x: 80, y: 220, w: 760, h: 180, text: "Keep the habits\nthat keep you.", fills: fill("site-title", "#16181D"), font: font(76, 700, "left", 1.05) },
		{ id: "site-sub", kind: "text", name: "Subhead", x: 84, y: 430, w: 560, h: 60, text: "Three small habits a day, counted for you. Free on iPhone and Android.", fills: fill("site-sub", "#5E6470"), font: font(20, 400, "left", 1.45) },
		{ id: "site-cta", kind: "rect", name: "Button", x: 84, y: 530, w: 200, h: 56, radius: 28, fills: fill("site-cta", "#3D5AFE") },
		{ id: "site-cta-label", kind: "text", name: "Label", x: 84, y: 548, w: 200, h: 22, text: "Get the app", fills: fill("site-cta-label", "#FFFFFF"), font: font(17, 600, "center") },
		{ id: "site-phone", kind: "rect", name: "Phone", x: 940, y: 150, w: 330, h: 680, radius: 48, fills: fill("site-phone", "#16181D") },
		{ id: "site-screen", kind: "rect", name: "Screen", x: 956, y: 166, w: 298, h: 648, radius: 36, fills: fill("site-screen", "#F4F5F7") },
		{ id: "site-sun", kind: "ellipse", name: "Sun", x: 1030, y: 260, w: 150, h: 150, fills: fill("site-sun", "#FFD166") },
		{ id: "site-hill", kind: "ellipse", name: "Hill", x: 930, y: 380, w: 360, h: 110, fills: fill("site-hill", "#B8F2C9") },
	],
)

const icons: ReadonlyArray<Shape> = inFrame(
	{ id: "icons", kind: "frame", name: "Icons — 24", x: 0, y: 0, w: 480, h: 200, fills: fill("icons", "#FFFFFF") },
	[0, 1, 2, 3].flatMap((i): ReadonlyArray<Shape> => [
		{ id: `icon-${i}`, kind: i % 2 === 0 ? "ellipse" : "rect", name: `Icon ${i + 1}`, x: 48 + i * 104, y: 64, w: 72, h: 72, radius: 12, fills: [], strokes: [{ id: `icon-${i}-s`, color: "#16181D" }], strokeWidth: 6 },
	]),
)

const highContrast: Readonly<Record<string, string>> = {
	"color/bg": "#FFFFFF", "color/surface": "#FFFFFF", "color/ink": "#000000", "color/muted": "#1F1F1F", "color/accent": "#0026E6", "color/on-accent": "#FFFFFF", "color/streak": "#B34700",
}

/** Every file in the sample team, the habit app first. */
export const seedFiles: ReadonlyArray<DesignFile> = [
	seedFile,
	// the team's library: a high-contrast theme and tokens the other files can copy in
	{
		...teamFile("design-system", "Design system", "Foundations", [{ id: "components", name: "Style guide", shapes: componentsPage }], 60 * 3, collaborators[0]!, "edit"),
		colors: [
			...colorTokens.map(({ themes: _, ...t }) => ({ ...t, themes: { contrast: highContrast[t.name] ?? t.light } })),
			{ name: "color/focus", light: "#0090FF", dark: "#52A9FF", themes: { contrast: "#0026E6" } },
			{ name: "color/danger", light: "#E5484D", dark: "#FF6369", themes: { contrast: "#B30000" } },
		],
		numbers: [...numberTokens, { name: "space/8", value: 32 }, { name: "radius/full", value: 999 }],
		themes: [{ id: "contrast", name: "High contrast" }],
	},
	teamFile("onboarding", "Onboarding explorations", "Mobile", [{ id: "explorations", name: "Explorations", shapes: [...welcome, ...empty] }], 60 * 50, me, "owner"),
	teamFile("landing", "Marketing site — spring launch landing page, hero and pricing explorations", "Website", [{ id: "landing", name: "Landing", shapes: site }], 60 * 24 * 9, collaborators[2]!, "view"),
	teamFile("streaks", "Streak sharing", "Mobile", [{ id: "share", name: "Share", shapes: homeScreen("share-home", 0, "Home — light", false) }], 60 * 26, collaborators[1]!, "none"),
	teamFile("untitled", "Untitled", "Drafts", [{ id: "page-1", name: "Page 1", shapes: [] }], 60 * 24 * 5, me, "owner"),
	teamFile("icons", "Old icon set", "Foundations", [{ id: "icons", name: "Icons", shapes: icons }], 60 * 24 * 40, me, "owner"),
]

/** Where each file sits: its folder, and whether it's in the trash. */
export const seedPlaces: Readonly<Record<string, { readonly folder: string | null; readonly trashed: boolean }>> = {
	"habit-app": { folder: "mobile", trashed: false },
	"design-system": { folder: null, trashed: false },
	onboarding: { folder: "mobile", trashed: false },
	landing: { folder: "web", trashed: false },
	untitled: { folder: null, trashed: false },
	streaks: { folder: "mobile", trashed: false },
	icons: { folder: null, trashed: true },
}
