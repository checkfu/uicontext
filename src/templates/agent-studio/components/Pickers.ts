import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, family } from "../../../tokens.stylex.ts"
import { effortName, type Mode, type ModelInfo, models } from "../domain/Workspace.ts"
import { effortsOf } from "../../../domain/AgentDefault.ts"
import { iconStroke } from "../../../IconStroke.ts"

// The small pickers a workspace starts with and a message carries: repository, base branch, model,
// effort, and Code or Ask. Native selects dressed as quiet pills, so the keyboard, a phone's wheel
// and screen readers all work as they expect.

const styles = stylex.create({
	wrap: { position: "relative", display: "inline-flex", alignItems: "center", flexShrink: 0, maxInlineSize: "100%", minWidth: 0 },
	select: {
		appearance: "none",
		maxInlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 36 },
		paddingInlineStart: space.md,
		paddingInlineEnd: 22,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		fontWeight: weight.medium,
		textOverflow: "ellipsis",
		fieldSizing: "content",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
	},
	strong: { color: color.fg, fontWeight: weight.semibold },
	mono: { fontFamily: family.mono, fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" } },
	caret: { position: "absolute", insetInlineEnd: 6, pointerEvents: "none", color: color.faint },
	modes: { display: "inline-flex", alignItems: "center", gap: 2, padding: 2, flexShrink: 0, borderRadius: corner.control, backgroundColor: color.raised, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	mode: {
		minBlockSize: { default: 24, "@media (pointer: coarse)": 32 },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.semibold,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	modeOn: { backgroundColor: color.panel, color: color.fg, boxShadow: `0 0 0 ${stroke.hairline} ${color.line}` },
})

export interface PillOption {
	readonly value: string
	readonly label: string
}

/** A select that reads as a pill: "fieldwork/web ⌄". */
export const PillSelect = <M>(h: Html.H<M>, o: {
	readonly label: string
	readonly value: string
	readonly options: ReadonlyArray<PillOption>
	readonly picked: (value: string) => M
	readonly strong?: boolean
	readonly mono?: boolean
	readonly disabled?: boolean
	readonly id?: string
}) => h.span.attrs(sx(styles.wrap)).children(
	h.select.attrs({ "aria-label": o.label, title: o.label, id: o.id, ...sx(styles.select, o.strong && styles.strong, o.mono && styles.mono) })
		.disabled(o.disabled === true)
		.value(o.value)
		.on("change", ({ value }) => o.picked(value))
		.children(o.options.map((opt) => h.option.key(opt.value).attrs({ value: opt.value }).children(opt.label))),
	h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.caret) })
		.children(h.path.attrs({ d: "m4 6 4 4 4-4", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) })),
)

export const modelOptions = (list: ReadonlyArray<ModelInfo> = models): ReadonlyArray<PillOption> => list.map((m) => ({ value: m.id, label: m.name }))
/** The effort levels a model takes, Default first. */
export const effortOptions = (model: string, list: ReadonlyArray<ModelInfo> = models): ReadonlyArray<PillOption> =>
	effortsOf(list, model).map((e) => ({ value: e, label: e === "default" ? "Default effort" : `${effortName[e]} effort` }))

const modeChoices: ReadonlyArray<readonly [Mode, string, string]> = [
	["code", "Code", "Reads, edits and runs code"],
	["plan", "Plan", "Proposes a plan and waits for your OK"],
	["ask", "Ask", "Reads and answers; changes nothing"],
]

/** Code, Plan or Ask: whether the agent may change files, and whether it asks first. `plan: false` leaves Plan out. */
export const ModeSwitch = <M>(h: Html.H<M>, o: { readonly value: Mode; readonly picked: (mode: Mode) => M; readonly disabled?: boolean; readonly plan?: boolean }) =>
	h.span.attrs({ role: "group", "aria-label": "Mode", ...sx(styles.modes) }).children(
		modeChoices.filter(([value]) => value !== "plan" || o.plan !== false).map(([value, label, hint]) =>
			h.button.key(value).attrs({ type: "button", "aria-pressed": `${o.value === value}`, title: hint, ...sx(styles.mode, o.value === value && styles.modeOn) })
				.disabled(o.disabled === true)
				.on("click", o.picked(value))
				.children(label)),
	)
