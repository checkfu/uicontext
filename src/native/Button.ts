import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { Emphasis, Size, Tone } from "../variants.ts"
import { deepen, mix, type Theme, themed, themeOf, pressFeedback, trackOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// Button on a phone: a pressable with the button role, in the browser's sizes, tones and emphases. A
// press sinks it a little and darkens its fill, so it answers before the app does.
//
//   Button(h, { label: "Save", tone: "accent", onPress: Msg.ClickedSave() })

export interface ButtonOptions<M> {
	/** what it says; for an icon-only button, its accessible name */
	readonly label: string
	/** the message a press sends; none leaves it inert */
	readonly onPress?: M | undefined
	/** Height, padding and text size; `md` by default. */
	readonly size?: Size | undefined
	/** What it means, or `primary` for the main action; `neutral` by default. */
	readonly tone?: Tone | "primary" | undefined
	/** How loud it is: filled, tinted, outlined or bare. A neutral button is outlined and any other tone is solid by default. */
	readonly emphasis?: Emphasis | undefined
	/** A square button with only `icon` in it; `label` names it. */
	readonly iconOnly?: boolean | undefined
	/** drawn before the label, or alone in an icon-only button */
	readonly icon?: Native.ViewElement<M, never, Native.ViewEvents, string> | Native.TextElement<M, never, Native.TextEvents, string> | undefined
	/** can't be pressed, and reads as unavailable */
	readonly disabled?: boolean | undefined
	/** Working: shows `busyLabel` in place of `label` and can't be pressed again. */
	readonly busy?: boolean | undefined
	/** What it says while busy, such as "Saving…". The button keeps the wider label's width, so it doesn't jump. */
	readonly busyLabel?: string | undefined
	/** what a screen reader says when the label alone needs its row, such as "Add Tally" for a row's Add */
	readonly accessibilityLabel?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

interface ToneColors {
	readonly tone: string
	readonly onTone: string
	readonly toneText: string
}

const toneOf = (t: Theme, tone: Tone | "primary"): ToneColors => {
	const c = t.color
	switch (tone) {
		case "neutral":
			return { tone: c.fg, onTone: c.panel, toneText: c.fg }
		case "accent":
		case "primary":
			return { tone: c.accent, onTone: c.accentFg, toneText: c.accent }
		default:
			return { tone: c[tone], onTone: c.accentFg, toneText: c[tone] }
	}
}

const base = themed((t) => ({
	root: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: t.space.sm,
		flexShrink: 0,
		minWidth: t.density.control,
		// at least a finger's height, and taller as the reader's text size grows
		minHeight: t.density.control,
		borderWidth: t.stroke.hairline,
		borderColor: "transparent",
		borderRadius: t.corner.control,
	},
	sm: { paddingHorizontal: t.space.md, gap: t.space.xs },
	md: { paddingHorizontal: t.space.lg },
	lg: { paddingHorizontal: t.space.xl, borderRadius: t.corner.control + 4 },
	iconOnly: { paddingHorizontal: 0, width: t.density.control },
	disabled: { opacity: t.state.disabled },
	label: { ...t.type.control, fontSize: t.font.sm, letterSpacing: trackOf(t, "title", t.font.sm) },
	labelLg: { fontSize: t.font.base },
	// both labels stack in one column, so the button is as wide as the wider of the two
	labels: { alignItems: "center" },
	unseen: { height: 0, opacity: 0 },
	pressed: { transform: [{ scale: t.motion.press }] },
} as const))

/** The fill, line and ink of one tone at one emphasis, at rest and pressed. */
const look = (t: Theme, tone: Tone | "primary", emphasis: Emphasis) => {
	const c = toneOf(t, tone)
	const panel = t.color.panel
	if (tone === "neutral" && emphasis === "outline") {
		return {
			box: { backgroundColor: panel, borderColor: t.color.lineStrong, ...t.shadow.control },
			pressed: { backgroundColor: t.color.hover },
			ink: t.color.fg,
		}
	}
	switch (emphasis) {
		case "solid":
			return { box: { backgroundColor: c.tone }, pressed: { backgroundColor: tone === "accent" || tone === "primary" ? t.color.accentDeep : deepen(c.tone) }, ink: c.onTone }
		case "soft":
			return {
				box: { backgroundColor: mix(c.tone, panel, 0.14) },
				pressed: { backgroundColor: mix(c.tone, panel, 0.22) },
				// on its own tint the tone needs a step toward the ink to stay readable
				ink: mix(c.toneText, t.color.fg, 0.8),
			}
		case "outline":
			return {
				box: { backgroundColor: "transparent", borderColor: mix(c.tone, t.color.lineStrong, 0.55) },
				pressed: { backgroundColor: t.color.hover },
				ink: c.toneText,
			}
		case "ghost":
			return { box: { backgroundColor: "transparent" }, pressed: { backgroundColor: t.color.hover }, ink: c.toneText }
	}
}

const looks = new WeakMap<Theme, Map<string, ReturnType<typeof look>>>()
const lookOf = (t: Theme, tone: Tone | "primary", emphasis: Emphasis) => {
	let byTheme = looks.get(t)
	if (byTheme === undefined) looks.set(t, (byTheme = new Map()))
	const key = `${tone}/${emphasis}`
	let found = byTheme.get(key)
	if (found === undefined) byTheme.set(key, (found = look(t, tone, emphasis)))
	return found
}

/** What a screen reader hears about a pressable's state, beside `disabled` and `busy`. */
export type PressState = Native.ViewProps["accessibilityState"]

export const Button = <M>(h: Native.H<M>, options: ButtonOptions<M>, state?: PressState) => {
	const theme = themeOf(h)
	const s = base(theme)
	const tone = options.tone ?? "neutral"
	const emphasis = options.emphasis ?? (tone === "neutral" ? "outline" : "solid")
	const size = options.size ?? "md"
	const { box, pressed, ink } = lookOf(theme, tone, emphasis)
	const busy = options.busy === true && options.busyLabel !== undefined
	const disabled = options.disabled === true || options.busy === true || options.onPress === undefined
	const labelStyle = { ...s.label, ...(size === "lg" ? s.labelLg : {}), color: ink }
	const text = (label: string, shown: boolean) =>
		h.text
			.style(shown ? labelStyle : { ...labelStyle, ...s.unseen })
			.prop("numberOfLines", 1)
			.prop("importantForAccessibility", shown ? "auto" : "no")
			.prop("accessibilityElementsHidden", !shown)
			.children(label)
	// a disabled Pressable would replace the state with its own, so an inert button just has no press
	const said = { ...state, ...(disabled ? { disabled: true } : {}), ...(options.busy === true ? { busy: true } : {}) }
	return Pressable(h, disabled || options.onPress === undefined ? {} : { onPress: options.onPress, props: { ...pressFeedback({ ...pressed, ...s.pressed }) } })
		.style({ ...s.root, ...s[size], ...box, ...(options.iconOnly === true ? s.iconOnly : {}), ...(options.disabled === true ? s.disabled : {}) })
		.prop("role", "button")
		.prop("accessibilityLabel", busy ? options.busyLabel : options.accessibilityLabel ?? options.label)
		.prop("accessibilityState", Object.keys(said).length === 0 ? undefined : a11yState(said))
		.prop("testID", options.testID)
		.children(
			options.icon,
			options.iconOnly === true
				? null
				: options.busyLabel === undefined
					? text(options.label, true)
					: h.view.style(s.labels).children(text(options.label, !busy), text(options.busyLabel, busy)),
		)
}
