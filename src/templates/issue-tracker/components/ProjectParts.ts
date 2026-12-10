import { Component, Mount } from "effect/ui"
import { Effect, Schema } from "effect"
import { type Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../Button.ts"
import { Textarea } from "../../../FormControls.ts"
import { Kbd } from "../../../Kbd.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { Health, healthLabel, shortDate } from "../domain/Workspace.ts"

export { shortDate }

// Small pieces the project screens share: a health badge, a short date, and the
// composer that posts an update.

const styles = stylex.create({
	badge: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.sm, fontWeight: weight.medium, whiteSpace: "nowrap" },
	dot: { width: 8, height: 8, borderRadius: corner.pill, flexShrink: 0, backgroundColor: "currentColor" },
	onTrack: { color: color.success },
	atRisk: { color: color.warning },
	offTrack: { color: color.danger },
	composer: { display: "grid", gap: space.md },
	health: { display: "flex", flexWrap: "wrap", gap: space.sm },
	healthOption: {
		display: "inline-flex", alignItems: "center", gap: space.xs, height: density.chip, paddingInline: space.md, borderRadius: corner.pill, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.hover }, color: color.muted, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer",
		transitionProperty: "background-color, color, border-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		position: "relative", outline: { default: "none", ":has(input:focus-visible)": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	healthInput: { position: "absolute", inset: 0, margin: 0, opacity: 0, cursor: "pointer" },
	healthOn: { borderColor: color.controlLine, backgroundColor: color.selected, color: color.fg },
	foot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	note: { flexGrow: 1, color: color.muted, fontSize: font.sm },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

const tone = { onTrack: styles.onTrack, atRisk: styles.atRisk, offTrack: styles.offTrack } as const

/** "On track", "At risk" or "Off track", with its color. */
export const HealthBadge = <M>(h: Html.H<M>, health: Health) =>
	h.span.attrs(sx(styles.badge, tone[health])).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
		healthLabel[health],
	)


/** A composer that was asked for takes the focus as it opens, its words' end under the caret. */
const TakeFocus = /* @__PURE__ */ Mount.make("ProjectParts.TakeFocus", { args: { take: Schema.Boolean } }, (node: HTMLTextAreaElement, { take }) =>
	Effect.sync(() => {
		if (!take) return
		node.focus({ preventScroll: true })
		node.setSelectionRange(node.value.length, node.value.length)
	}).pipe(Effect.as(Component.noop)),
)

/** Health as radios, what's happening, and Post: ⌘Enter posts from the text. */
export const UpdateComposer = <M>(h: Html.H<M>, options: {
	readonly health: Health
	readonly body: string
	readonly error: string | null
	/** who sees it: "Everyone on the project sees it in their inbox." */
	readonly note: string
	readonly onHealth: (health: Health) => M
	readonly onBody: (body: string) => M
	readonly onSubmit: M
	/** puts the composer away: a Cancel button, and Escape */
	readonly onCancel?: M | undefined
}) =>
	h.form
		.attrs({ "aria-label": "Post an update", novalidate: "", ...sx(styles.composer) })
		.on("submit", options.onSubmit)
		.on("keydown", HtmlKeyboard.shortcuts([
			{ key: "Enter", mod: true, whileTyping: true, message: options.onSubmit },
			...(options.onCancel === undefined ? [] : [{ key: "Escape", whileTyping: true, message: options.onCancel }]),
		]), { preventDefault: true })
		.children(
			// real radios: one Tab stop, and the arrow keys move and choose
			h.div.attrs({ role: "radiogroup", "aria-label": "Health", ...sx(styles.health) }).children(...Health.literals.map((health) =>
				h.label.key(health).attrs(sx(styles.healthOption, options.health === health && styles.healthOn)).children(
					h.input.attrs({ type: "radio", name: h.id("health"), value: health, ...sx(styles.healthInput) })
						.checked(options.health === health)
						.on("change", options.onHealth(health)),
					options.health === health ? HealthBadge(h, health) : healthLabel[health],
				))),
			Textarea(h).onMount(TakeFocus({ take: options.onCancel !== undefined })).attrs({ rows: "3", "aria-label": "What’s happening", placeholder: "What changed since the last update? What’s at risk?", "aria-invalid": options.error === null ? undefined : "true" })
				.value(options.body).on("input", ({ value }) => options.onBody(value)),
			options.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(options.error),
			h.div.attrs(sx(styles.foot)).children(
				h.span.attrs(sx(styles.note)).children(options.note),
				options.onCancel !== undefined && Button(h, { emphasis: "ghost", size: "sm" }).attr("type", "button").on("click", options.onCancel).children("Cancel"),
				Button(h, { tone: "primary", size: "sm" }).attrs({ type: "submit", "aria-keyshortcuts": "Meta+Enter Control+Enter" })
					.children("Post update", Kbd(h, "mod+enter", { size: "sm", tone: "inherit" })),
			),
		)
