import * as Animation from "@effect/ui-native/kit/Animation"
import type * as Native from "@effect/ui-native/Native"
import { type Persona, type PersonaColor, type PersonaShape, type PersonaState, personaWords } from "../domain/Persona.ts"
import { Drawing, Shape } from "./Icon.ts"
import { breath } from "./Skeleton.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

// An agent's face on a phone, as the browser draws it (../Persona.ts): a flat shape in a saturated
// color with two white eyes, on the same 48-unit grid. The face says what the agent is doing:
// working bobs, thinking looks aside, waiting shows an orange dot that breathes, blocked a red dot.
// Under reduced motion the face holds still and the dots stay.
//
//   PersonaAvatar(h, { persona: { shape: "drop", color: "blue" }, size: "md", state: "working" })

/** Persona colors in light and dark, the same as the browser's persona.stylex.ts. */
export const personaPalette: Readonly<Record<PersonaColor, readonly [light: string, dark: string]>> = {
	brown: ["#8b5e3c", "#a87650"],
	red: ["#e5484d", "#f2555a"],
	orange: ["#f76b15", "#ff801f"],
	amber: ["#f5a524", "#ffb224"],
	green: ["#30a46c", "#3dd68c"],
	teal: ["#12a594", "#0ac5b3"],
	blue: ["#3e7bfa", "#5b8ffa"],
	purple: ["#8e4ec6", "#a875ff"],
	pink: ["#e93d82", "#f65aa0"],
	gray: ["#71717a", "#8b8b94"],
}

const EYE = "#ffffff"

/** A persona color in the theme's scheme. */
export const personaInk = (t: Theme, color: PersonaColor) => personaPalette[color][t.scheme === "dark" ? 1 : 0]

export type PersonaSize = "xs" | "sm" | "md" | "lg" | "xl"
const SIZES: Readonly<Record<PersonaSize, number>> = { xs: 16, sm: 20, md: 32, lg: 44, xl: 96 }

// each shape as one path on the 48 grid, with the stroke that rounds its corners
const bodies: Readonly<Record<PersonaShape, { readonly d: string; readonly stroke?: number }>> = {
	circle: { d: "M3 24a21 21 0 1 0 42 0a21 21 0 1 0-42 0Z" },
	blob: { d: "M24 7c12 0 21 7 21 17s-9 18-21 18S3 35 3 25 12 7 24 7Z" },
	square: { d: "M16 4h16a12 12 0 0 1 12 12v16a12 12 0 0 1-12 12H16A12 12 0 0 1 4 32V16A12 12 0 0 1 16 4Z" },
	pill: { d: "M15 11h18a13 13 0 0 1 0 26H15a13 13 0 0 1 0-26Z" },
	triangle: { d: "M24 7 42 40H6Z", stroke: 6 },
	hexagon: { d: "M24 4 41.3 14v20L24 44 6.7 34V14Z", stroke: 4 },
	cloud: { d: "M14 41a10 10 0 0 1-2.6-19.7A12.5 12.5 0 0 1 35.8 18 11.5 11.5 0 0 1 35 41Z" },
	drop: { d: "M24 3s17 17.5 17 27a17 17 0 0 1-34 0C7 20.5 24 3 24 3Z" },
}

/** Where each shape's eyes sit: the middle of the pair, as in the browser. */
const eyeAt: Readonly<Record<PersonaShape, readonly [number, number]>> = {
	circle: [26, 21], blob: [26, 23], square: [26, 21], pill: [26, 23], triangle: [25, 31], hexagon: [26, 23], cloud: [26, 26], drop: [25, 31],
}

/** One eye: an upright oval tipped 14 degrees, as two half arcs. */
const eye = (cx: number, cy: number) => {
	const rad = (14 * Math.PI) / 180
	const dx = 4.6 * Math.sin(rad)
	const dy = 4.6 * Math.cos(rad)
	const r = (n: number) => Math.round(n * 100) / 100
	return `M${r(cx + dx)} ${r(cy - dy)}A2.7 4.6 14 1 1 ${r(cx - dx)} ${r(cy + dy)}A2.7 4.6 14 1 1 ${r(cx + dx)} ${r(cy - dy)}Z`
}

const styles = themed((t) => ({
	root: { flexShrink: 0 },
	// a ring of the surface keeps the dot apart from a face of any color
	dot: { position: "absolute", borderWidth: 2, borderColor: t.color.panel, borderRadius: t.corner.pill },
	// a signal, not text: the bright orange reads at a glance where the text-dark warning sinks into the face
	waiting: { backgroundColor: personaInk(t, "orange") },
	blocked: { backgroundColor: t.color.danger },
} as const))

export interface PersonaAvatarOptions {
	readonly persona: Persona
	/** 16, 20, 32, 44 or 96 points; `md` (32) by default */
	readonly size?: PersonaSize | undefined
	/** what it's doing, shown as motion and a dot; idle by default */
	readonly state?: PersonaState | undefined
	/** a name for screen readers; decorative (hidden) when the agent's name sits beside it */
	readonly label?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** An agent's face: its shape and color, with eyes, moving with what it's doing. */
export const PersonaAvatar = <M>(h: Native.H<M>, options: PersonaAvatarOptions) => {
	const t = themeOf(h)
	const s = styles(t)
	const { persona } = options
	const state = options.state ?? "idle"
	const size = SIZES[options.size ?? "md"]
	const still = t.motion.move === 0
	const ink = personaInk(t, persona.color)
	const body = bodies[persona.shape]
	const [x, y] = eyeAt[persona.shape]
	// thinking, the eyes look aside
	const look = state === "thinking" ? 1.6 : 0
	const face = Drawing(h, { width: size, height: size, grid: 48 }, [
		Shape(h, { key: "body", d: body.d, fill: ink, ...(body.stroke === undefined ? {} : { stroke: ink, strokeWidth: body.stroke }) }),
		Shape(h, { key: "eyes", d: `${eye(x - 5 + look, y)}${eye(x + 5 + look, y)}`, fill: EYE }),
	])
	const dotSize = Math.max(8, Math.round(size * 0.36))
	const dot = state === "waiting" || state === "blocked"
		? h.view.key("dot").style({ ...s.dot, ...s[state], width: dotSize, height: dotSize, top: -dotSize * 0.15, end: -dotSize * 0.15 })
		: null
	const bobbing = state === "working" && !still
		? h.view.key("face").children(face).pipe(Animation.style({ transform: [{ translateY: -size * 0.04 }] }, breath(t), { transform: [{ translateY: size * 0.02 }] }))
		: h.view.key("face").children(face)
	const named = h.view.style({ ...s.root, width: size, height: size }).prop("testID", options.testID)
	return (options.label === undefined
		? named.prop("accessible", false).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true)
		: named.prop("accessible", true).prop("role", "img").prop("accessibilityLabel", options.label)
	).children(
		bobbing,
		// the waiting dot still fades under reduced motion: it's the one thing that says "needs you"
		dot !== null && (state === "waiting" ? dot.pipe(Animation.style({ opacity: 0.6 }, breath(t), { opacity: 1 })) : dot),
	)
}

export { personaWords }
