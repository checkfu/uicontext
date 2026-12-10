import { Component, Mount } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { Button } from "./Button.ts"
import { only } from "./Emit.ts"
import { iconPaths } from "./icons/paths.ts"
import { Kbd } from "./Kbd.ts"
import { labels } from "./Locale.ts"
import { inlineCreateLabels } from "./locale/en/inlineCreate.ts"
import { Menu } from "./Menu.ts"
import { choicesOf, chosenLabel, InlineCreateLogic, InlineCreateMessage, isOpen, NONE, refusal, valuesOf } from "./InlineCreate.core.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"

const { t } = labels(inlineCreateLabels)

// Inline Create in the browser: an "Add …" button that opens a card in place, with a title, an
// optional description and a chip per field. Enter creates and keeps the card for the next one,
// Mod+Shift+Enter creates and closes, Escape closes and keeps the words. The rules are
// ./InlineCreate.core.ts, shared with native.
//
//   InlineCreate(h, {
//     props: { id: issue.id, label: "Add sub-issue", fields: [status, priority, assignee], values: { priority: "high" }, outcomes },
//     onEmit: { RequestedCreate: ({ request, title, description, values }) => Msg.Created({ ... }) },
//   })

export { chosenLabel, InlineCreateEvents, InlineCreateProps, NONE, valuesOf } from "./InlineCreate.core.ts"

const styles = stylex.create({
	card: {
		display: "grid", gap: space.sm, padding: space.md, borderRadius: corner.card,
		borderWidth: stroke.control, borderStyle: "solid", borderColor: color.lineStrong, backgroundColor: color.panel,
	},
	title: {
		boxSizing: "border-box", width: "100%", minHeight: density.control, padding: 0, paddingInline: space.xs, borderWidth: 0, borderRadius: corner.tag, backgroundColor: "transparent",
		color: color.fg, fontFamily: "inherit", fontWeight: weight.medium, fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: "none", "::placeholder": { color: color.faint, fontWeight: weight.regular },
	},
	description: {
		boxSizing: "border-box", width: "100%", minHeight: density.field, padding: 0, paddingInline: space.xs, borderWidth: 0, backgroundColor: "transparent", resize: "none",
		color: color.fg, fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, lineHeight: leading.body,
		outline: "none", "::placeholder": { color: color.faint },
	},
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	chips: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs, flexGrow: 1, minWidth: 0 },
	actions: { display: "flex", alignItems: "center", gap: space.xs, marginInlineStart: "auto" },
	alert: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, margin: 0, color: color.danger, fontSize: font.sm },
	icon: { display: "block", width: 14, height: 14, fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" },
	closed: { display: "grid", justifyItems: "start", gap: space.xs },
	add: { color: color.muted, transitionProperty: "color", transitionDuration: motion.fast },
})

/** The title takes focus as the card opens, and again after each record it creates. */
const FocusTitle = /* @__PURE__ */ Mount.make("InlineCreate.FocusTitle", { args: { seq: Schema.Number } }, (node: HTMLElement, _args, changes) =>
	Effect.sync(() => node.focus({ preventScroll: true })).pipe(
		Effect.andThen(Stream.runForEach(changes, () => Effect.sync(() => node.focus({ preventScroll: true })))),
		Effect.as(Component.noop),
	),
)

const keys = (more: boolean) => HtmlKeyboard.shortcuts([
	{ key: "Enter", mod: true, shift: true, whileTyping: true, message: InlineCreateMessage.Submitted({ close: true }) },
	{ key: "Enter", mod: true, whileTyping: true, message: InlineCreateMessage.Submitted({ close: false }) },
	...(more ? [{ key: "Enter", whileTyping: true, message: InlineCreateMessage.Submitted({ close: false }) }] : []),
	{ key: "Escape", whileTyping: true, message: InlineCreateMessage.ClickedCancel() },
])

export const InlineCreate = /* @__PURE__ */ Html.component(InlineCreateLogic).make({
	view: (h, model) => {
		const props = h.props
		const refused = refusal(props, model)
		const alert = refused !== null && h.p.attrs({ role: "alert", ...sx(styles.alert) }).children(
			refused.reason,
			Button(h, { size: "sm", emphasis: "ghost" }).on("click", InlineCreateMessage.ClickedEditAgain({ request: refused.request })).children(t(h, "inlineCreate.editAgain")),
		)
		if (!isOpen(props, model)) {
			return h.div.attrs(sx(styles.closed)).children(
				Button(h, { size: "sm", emphasis: "ghost", style: styles.add }).attrs({ "aria-expanded": "false" }).on("click", InlineCreateMessage.ClickedAdd()).children(
					h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.icon) }).children(h.path.attr("d", iconPaths.plus)),
					props.label,
				),
				alert,
			)
		}
		const values = valuesOf(props, model)
		const blank = model.title.trim() === ""
		const base = props.id.replaceAll(/[^\w-]/gu, "-")
		return h.div.attrs({ role: "group", "aria-label": props.label, ...sx(styles.card) }).children(
			h.input
				.attrs({ id: `inline-create-${base}-title`, type: "text", autocomplete: "off", "aria-label": t(h, "inlineCreate.title"), "aria-describedby": `inline-create-${base}-keys`, placeholder: props.placeholder ?? t(h, "inlineCreate.title"), ...sx(styles.title) })
				.onMount(FocusTitle({ seq: model.seq }))
				.value(model.title)
				.on("input", ({ value }) => InlineCreateMessage.ChangedTitle({ title: value }))
				.on("keydown", keys(true), { preventDefault: true }),
			props.describe === true && h.textarea
				.attrs({ rows: "1", "aria-label": t(h, "inlineCreate.description"), placeholder: t(h, "inlineCreate.addDescription"), ...sx(styles.description) })
				.value(model.description)
				.on("input", ({ value }) => InlineCreateMessage.ChangedDescription({ description: value }))
				.on("keydown", keys(false), { preventDefault: true }),
			h.span.attrs({ id: `inline-create-${base}-keys`, hidden: "" }).children(t(h, "inlineCreate.keys")),
			h.div.attrs(sx(styles.foot)).children(
				(props.fields ?? []).length > 0 && h.div.attrs({ role: "group", "aria-label": t(h, "inlineCreate.fields"), ...sx(styles.chips) }).children(
					...(props.fields ?? []).map((field) => {
						const value = values[field.key] ?? null
						return Menu(h, {
							key: `chip:${field.key}`,
							props: {
								label: t(h, "inlineCreate.chip", { field: field.label, value: chosenLabel(field, value) }),
								size: "sm",
								title: field.label,
								entries: [{ _tag: "Radio", group: field.key, label: field.label, value: value ?? NONE, options: choicesOf(field) }],
							},
							onEmit: only({ RequestedPickRadio: ({ group, value: picked }) => InlineCreateMessage.PickedValue({ key: group, value: picked }) }),
						})
					}),
				),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", InlineCreateMessage.ClickedCancel())
						.children(model.seq > 0 && blank ? t(h, "inlineCreate.done") : t(h, "inlineCreate.cancel")),
					Button(h, { size: "sm", tone: "primary" }).attrs({ "aria-keyshortcuts": "Enter" }).disabled(blank).on("click", InlineCreateMessage.Submitted({ close: false }))
						.children(t(h, "inlineCreate.create"), Kbd(h, "enter", { size: "sm", tone: "inherit" })),
				),
			),
			alert,
		)
	},
})
