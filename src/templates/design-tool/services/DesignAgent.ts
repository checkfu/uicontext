import { Context, Duration, Effect, Layer, Schema, Stream } from "effect"
import { type Paint, Shape, type TextStyle } from "../../../canvas/Scene.ts"
import { SampleLatency } from "../../shared/sample.ts"
import { instanceShapes } from "../components/instances.ts"
import { ColorToken } from "../domain/Design.ts"

// The design agent: asked for a screen, it draws frames onto the canvas a few layers at a time, so
// people watch the design come together and can stop, steer or resume it. A resume sends the same
// prompt and prefix with `done`, the shapes already drawn, and the agent picks up past them. Each step is a fact the editor applies:
// a thought for the transcript, or shapes to add. To use your model, implement `DesignAgent` with a
// stream that turns its tool calls (create a frame, add layers) into these steps.
//
// The sample agent needs no network: `planScreens` reads the prompt for a kind of screen (settings,
// onboarding, paywall, profile, stats, or a list), and draws it in three themes side by side, with
// the file's own color tokens and Button component.

export const AgentRequest = Schema.Struct({
	prompt: Schema.String,
	/** where the first frame goes, in world units: right of everything on the page */
	x: Schema.Number,
	y: Schema.Number,
	/** prefix for the new shapes' ids */
	prefix: Schema.String,
	colors: Schema.Array(ColorToken),
	/** the file's main components, for instances */
	components: Schema.Array(Shape),
	/** on a resume: the shapes of this run already on the page, which it leaves as they are */
	done: Schema.optional(Schema.Array(Schema.String)),
	/** on a resume or a steer: what the person added */
	note: Schema.optional(Schema.String),
})
export type AgentRequest = typeof AgentRequest.Type

export const AgentStep = Schema.Union([
	Schema.TaggedStruct("Thought", { text: Schema.String }),
	/** the frames the run will draw, before any is drawn */
	Schema.TaggedStruct("Planned", { title: Schema.String, frames: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })) }),
	/** shapes to add, all in one frame */
	Schema.TaggedStruct("Drew", { frame: Schema.String, shapes: Schema.Array(Shape) }),
	Schema.TaggedStruct("Finished", { summary: Schema.String }),
])
export type AgentStep = typeof AgentStep.Type

export class DesignAgent extends Context.Service<DesignAgent, {
	readonly generate: (request: AgentRequest) => Stream.Stream<AgentStep>
}>()("design-tool/DesignAgent") {
	/** Draws `planScreens` at a person's reading pace; no network. Tests set `SampleLatency` to 0. */
	static readonly sample = Layer.succeed(DesignAgent, {
		generate: (request) => Stream.unwrap(Effect.map(Effect.service(SampleLatency), (latency) => {
			const pace = latency / 160
			const plan = planScreens(request)
			const done = new Set(request.done ?? [])
			const resuming = done.size > 0
			const wait = (ms: number) => <A>(step: A) => (pace <= 0 ? Effect.succeed(step) : Effect.as(Effect.sleep(Duration.millis(ms * pace)), step))
			const note = request.note?.trim() ?? ""
			// on a resume, what's drawn is skipped: only the shapes still to come are steps
			const drew = (frame: string, shapes: ReadonlyArray<Shape>): ReadonlyArray<AgentStep> => {
				const left = shapes.filter((x) => !done.has(x.id))
				return left.length === 0 ? [] : [{ _tag: "Drew", frame, shapes: left }]
			}
			const steps: ReadonlyArray<readonly [number, AgentStep]> = [
				...(note === "" ? [] : [[400, { _tag: "Thought", text: `Taking your note: “${note}”` }] as const]),
				[500, { _tag: "Thought", text: resuming ? "Picking up where it stopped" : "Reading the page and the style guide" }],
				...(resuming ? [] : [[700, { _tag: "Thought", text: `Planning ${plan.kind} in ${plan.frames.length} themes` }] as const]),
				[300, { _tag: "Planned", title: plan.title, frames: plan.frames.map((f) => ({ id: f.frame.id, name: f.frame.name })) }],
				...plan.frames.flatMap((f) => drew(f.frame.id, [f.frame]).map((step) => [220, step] as const)),
				...plan.frames.flatMap((f) => batches(f.layers).flatMap((shapes) => drew(f.frame.id, shapes).map((step) => [130, step] as const))),
				[200, { _tag: "Finished", summary: `Drew ${plan.frames.length} ${plan.kind} variants: ${plan.frames.map((f) => f.theme).join(", ")}.` }],
			]
			return Stream.fromIterable(steps).pipe(Stream.mapEffect(([ms, step]) => wait(ms)(step)))
		})),
	})
}

export const DesignAgentLive = DesignAgent.sample

/** Layers a couple at a time, as a person adds them; an instance comes with its layers. */
const batches = (layers: ReadonlyArray<Shape>): ReadonlyArray<ReadonlyArray<Shape>> => {
	const out: Array<Array<Shape>> = []
	for (const s of layers) {
		const last = out[out.length - 1]
		if (last !== undefined && (last.length < 2 || last.some((x) => x.id === s.parent))) last.push(s)
		else out.push([s])
	}
	return out
}

// --- the sample plan --------------------------------------------------------------------------------

type Kind = "settings" | "onboarding" | "paywall" | "profile" | "stats" | "list"

const kinds: ReadonlyArray<readonly [Kind, RegExp, string, string]> = [
	["settings", /setting|preference|account/iu, "Settings", "a settings screen"],
	["onboarding", /onboard|welcome|intro|sign ?up|get started/iu, "Onboarding", "an onboarding screen"],
	["paywall", /paywall|pric|plan|subscri|upgrade|checkout/iu, "Paywall", "a paywall"],
	["profile", /profile|user|me\b|avatar/iu, "Profile", "a profile screen"],
	["stats", /stat|dashboard|progress|insight|chart|report/iu, "Stats", "a stats screen"],
]

const themes = [
	{ name: "Light", bg: "#F4F5F7", card: "#FFFFFF", ink: "#16181D", muted: "#5E6470", accent: "#3D5AFE", onAccent: "#FFFFFF", tokens: true },
	{ name: "Dark", bg: "#0F1115", card: "#1A1D23", ink: "#F3F4F6", muted: "#9BA1AC", accent: "#8C9EFF", onAccent: "#0F1115", tokens: false },
	{ name: "Warm", bg: "#FFF6EE", card: "#FFFFFF", ink: "#2A1A10", muted: "#7A5C48", accent: "#E8692C", onAccent: "#FFFFFF", tokens: false },
] as const
type Theme = typeof themes[number]

const W = 390, H = 844, GAP = 80

export interface PlannedFrame {
	readonly theme: string
	readonly frame: Shape
	/** the frame's layers, parents before children */
	readonly layers: ReadonlyArray<Shape>
}

/** What the sample agent draws for a prompt: one frame per theme, side by side from (x, y). */
export const planScreens = (request: AgentRequest): { readonly kind: string; readonly title: string; readonly frames: ReadonlyArray<PlannedFrame> } => {
	const found = kinds.find(([, test]) => test.test(request.prompt))
	const [kind, title, phrase]: readonly [Kind, string, string] = found === undefined ? ["list", titleOf(request.prompt), "a list screen"] : [found[0], found[2], found[3]]
	return {
		kind: phrase.replace(/^an? /u, ""),
		title,
		frames: themes.map((theme, i) => {
			const id = `${request.prefix}-${i}`
			const frame: Shape = { id, kind: "frame", name: `${title} / ${theme.name}`, x: request.x + i * (W + GAP), y: request.y, w: W, h: H, fills: paint(theme, "bg", `${id}-fill`), clip: true }
			const layers = screen(kind, title, theme, request, id).map((s) => ({ ...s, parent: s.parent ?? id, x: s.x + frame.x, y: s.y + frame.y }))
			return { theme: theme.name, frame, layers }
		}),
	}
}

/** "a recipe app's saved list" → "Saved list". */
const titleOf = (prompt: string) => {
	const words = prompt.replace(/^\s*(design|make|draw|create|add)\s+(me\s+)?(an?|the|some)?\s*/iu, "").replace(/\b(screens?|page|view)\b.*$/iu, "").trim().split(/\s+/u).slice(-2).join(" ")
	const t = words === "" ? "Screen" : words
	return t[0]!.toUpperCase() + t.slice(1)
}

const tokenOf = { bg: "color/surface", card: "color/bg", ink: "color/ink", muted: "color/muted", accent: "color/accent", onAccent: "color/on-accent" } as const

const paint = (theme: Theme, role: keyof typeof tokenOf, id: string): ReadonlyArray<Paint> =>
	[{ id, color: theme[role], ...(theme.tokens && { token: tokenOf[role] }) }]

const type = (size: number, weight = 400, align: TextStyle["align"] = "left", lineHeight = 1.35): TextStyle =>
	({ family: "Inter", size, weight, lineHeight, letterSpacing: size >= 28 ? -0.4 : 0, align })

/** The layers of one screen, in frame coordinates. */
const screen = (kind: Kind, title: string, theme: Theme, request: AgentRequest, frame: string): ReadonlyArray<Shape> => {
	const n = (name: string) => `${frame}-${name.toLowerCase().replace(/[^a-z0-9]+/gu, "-")}`
	const text = (name: string, value: string, x: number, y: number, w: number, size: number, weight = 400, role: keyof typeof tokenOf = "ink", align: TextStyle["align"] = "left", lineHeight = 1.35): Shape =>
		({ id: n(name), kind: "text", name, x, y, w, h: Math.ceil(size * lineHeight * value.split("\n").length), text: value, fills: paint(theme, role, `${n(name)}-fill`), font: type(size, weight, align, lineHeight) })
	const card = (name: string, x: number, y: number, w: number, h: number, extra: Partial<Shape> = {}): Shape =>
		({ id: n(name), kind: "rect", name, x, y, w, h, radius: 14, fills: paint(theme, "card", `${n(name)}-fill`), ...extra })
	const button = (name: string, label: string, y: number) => {
		const main = request.components.some((s) => s.id === "btn-primary-lg") ? "btn-primary-lg" : undefined
		if (main === undefined || !theme.tokens) {
			return [
				card(name, 24, y, 342, 52, { fills: paint(theme, "accent", `${n(name)}-fill`) }),
				text(`${name} label`, label, 24, y + 16, 342, 16, 600, "onAccent", "center", 1.25),
			]
		}
		return instanceShapes(request.components, main, n(name), 24, y, frame, { Label: label }, 342)
	}
	const status = text("Time", "9:41", 24, 14, 60, 15, 600)
	switch (kind) {
		case "settings": {
			const rows = [["Notifications", "On"], ["Appearance", "System"], ["Privacy", ""], ["Help", ""]] as const
			return [
				status,
				text("Title", "Settings", 24, 64, 300, 32, 700, "ink", "left", 1.2),
				card("Profile card", 16, 128, 358, 76),
				{ id: n("Avatar"), kind: "ellipse", name: "Avatar", x: 32, y: 144, w: 44, h: 44, fills: paint(theme, "accent", `${n("Avatar")}-fill`) },
				text("Name", "Alex Kim", 88, 148, 220, 16, 600),
				text("Email", "alex@example.com", 88, 170, 220, 13, 400, "muted"),
				text("Section", "PREFERENCES", 32, 228, 200, 12, 600, "muted"),
				card("Rows", 16, 252, 358, 52 * rows.length),
				...rows.flatMap(([label, value], i): ReadonlyArray<Shape> => [
					text(`${label}`, label, 32, 252 + i * 52 + 16, 200, 16, 500),
					i === 0
						? { id: n("Toggle"), kind: "rect", name: "Toggle", x: 310, y: 252 + 13, w: 46, h: 26, radius: 13, fills: paint(theme, "accent", `${n("Toggle")}-fill`) }
						: text(`${label} value`, value === "" ? "›" : `${value}  ›`, 230, 252 + i * 52 + 16, 128, 15, 400, "muted", "right"),
					...(i === 0 ? [{ id: n("Knob"), kind: "ellipse" as const, name: "Knob", x: 332, y: 252 + 15, w: 22, h: 22, fills: [{ id: `${n("Knob")}-fill`, color: "#FFFFFF" }] }] : []),
				]),
				text("About", "ABOUT", 32, 488, 200, 12, 600, "muted"),
				card("About rows", 16, 512, 358, 104),
				text("Rate", "Rate the app", 32, 528, 220, 16, 500),
				text("Version", "Version 2.4", 32, 580, 220, 16, 500),
				text("Version value", "Up to date", 230, 580, 128, 15, 400, "muted", "right"),
				text("Sign out", "Sign out", 24, 652, 342, 16, 600, "accent", "center"),
			]
		}
		case "onboarding":
			return [
				status,
				{ id: n("Glow"), kind: "ellipse", name: "Glow", x: 55, y: 120, w: 280, h: 280, fills: [{ ...paint(theme, "accent", `${n("Glow")}-fill`)[0]!, opacity: 0.14 }] },
				{ id: n("Sun"), kind: "ellipse", name: "Sun", x: 125, y: 190, w: 140, h: 140, fills: paint(theme, "accent", `${n("Sun")}-fill`) },
				text("Title", "Build a habit in\ntwo minutes a day", 32, 460, 326, 30, 700, "ink", "left", 1.2),
				text("Body", "Start small. We'll remind you, count your streaks, and cheer you on.", 32, 546, 326, 15, 400, "muted", "left", 1.45),
				text("Pager", "● ○ ○", 32, 640, 326, 12, 400, "accent", "center"),
				...button("Primary", "Get started", 700),
				text("Sign in", "I already have an account", 24, 770, 342, 15, 500, "muted", "center"),
			]
		case "paywall":
			return [
				text("Close", "✕", 340, 56, 24, 18, 500, "muted", "center"),
				text("Title", "Go further\nwith Plus", 24, 96, 342, 32, 700, "ink", "left", 1.2),
				text("Perk 1", "✓  Unlimited habits", 24, 196, 342, 16, 500),
				text("Perk 2", "✓  Reminders that adapt to you", 24, 228, 342, 16, 500),
				text("Perk 3", "✓  Insights and yearly review", 24, 260, 342, 16, 500),
				card("Yearly", 24, 320, 342, 84, { strokes: paint(theme, "accent", `${n("Yearly")}-stroke`), strokeWidth: 2 }),
				text("Yearly name", "Yearly", 44, 340, 200, 17, 600),
				text("Yearly price", "$29.99 / year · $2.50 a month", 44, 366, 260, 13, 400, "muted"),
				card("Badge", 270, 338, 80, 24, { radius: 12, fills: paint(theme, "accent", `${n("Badge")}-fill`) }),
				text("Badge label", "Save 40%", 270, 342, 80, 12, 600, "onAccent", "center"),
				card("Monthly", 24, 420, 342, 84),
				text("Monthly name", "Monthly", 44, 440, 200, 17, 600),
				text("Monthly price", "$4.99 / month", 44, 466, 260, 13, 400, "muted"),
				...button("Primary", "Start free trial", 700),
				text("Fine print", "7 days free, then $29.99 a year. Cancel anytime.", 24, 766, 342, 12, 400, "muted", "center"),
			]
		case "profile":
			return [
				status,
				{ id: n("Avatar"), kind: "ellipse", name: "Avatar", x: 147, y: 72, w: 96, h: 96, fills: paint(theme, "accent", `${n("Avatar")}-fill`) },
				text("Name", "Alex Kim", 24, 184, 342, 22, 700, "ink", "center"),
				text("Handle", "@alexk · since March", 24, 214, 342, 14, 400, "muted", "center"),
				card("Stats", 16, 256, 358, 88),
				...[["128", "Check-ins"], ["12", "Best streak"], ["5", "Habits"]].flatMap(([value, label], i): ReadonlyArray<Shape> => [
					text(`${label} value`, value!, 16 + i * 119, 274, 119, 24, 700, "ink", "center"),
					text(`${label}`, label!, 16 + i * 119, 306, 119, 12, 500, "muted", "center"),
				]),
				text("Section", "BADGES", 32, 376, 200, 12, 600, "muted"),
				...[0, 1, 2].map((i) => card(`Badge ${i + 1}`, 24 + i * 118, 400, 106, 106, { radius: 20, ...(i === 0 && { fills: paint(theme, "accent", `${n(`Badge ${i + 1}`)}-fill`) }) })),
				...button("Primary", "Edit profile", 700),
			]
		case "stats": {
			const days = ["M", "T", "W", "T", "F", "S", "S"]
			const heights = [72, 120, 96, 150, 132, 60, 104]
			return [
				status,
				text("Title", "This week", 24, 64, 300, 32, 700, "ink", "left", 1.2),
				card("Score card", 16, 128, 358, 120),
				text("Score", "86%", 36, 148, 200, 44, 700, "accent", "left", 1.1),
				text("Score label", "of check-ins done · up 12% on last week", 36, 204, 320, 13, 400, "muted"),
				card("Chart", 16, 264, 358, 220),
				...days.flatMap((d, i): ReadonlyArray<Shape> => [
					card(`Bar ${i + 1}`, 40 + i * 46, 448 - heights[i]!, 26, heights[i]!, { radius: 6, fills: [{ ...paint(theme, "accent", `${n(`Bar ${i + 1}`)}-fill`)[0]!, opacity: i === 3 ? 1 : 0.35 }] }),
					text(`Day ${i + 1}`, d, 40 + i * 46, 456, 26, 12, 500, "muted", "center"),
				]),
				card("Streak card", 16, 500, 358, 72),
				text("Streak", "🔥 12-day streak", 36, 524, 300, 17, 600),
			]
		}
		case "list":
			return [
				status,
				text("Title", title, 24, 64, 342, 32, 700, "ink", "left", 1.2),
				card("Search", 16, 124, 358, 44, { radius: 12 }),
				text("Search hint", "Search", 48, 136, 200, 15, 400, "muted"),
				...[0, 1, 2, 3].flatMap((i): ReadonlyArray<Shape> => [
					card(`Item ${i + 1}`, 16, 188 + i * 92, 358, 80),
					card(`Thumb ${i + 1}`, 28, 200 + i * 92, 56, 56, { radius: 12, fills: [{ ...paint(theme, "accent", `${n(`Thumb ${i + 1}`)}-fill`)[0]!, opacity: 0.2 + i * 0.2 }] }),
					text(`Item ${i + 1} title`, ["First item", "Second item", "Third item", "Fourth item"][i]!, 98, 208 + i * 92, 240, 16, 600),
					text(`Item ${i + 1} meta`, ["Today", "Yesterday", "Mon", "Last week"][i]!, 98, 232 + i * 92, 240, 13, 400, "muted"),
				]),
			]
	}
}
