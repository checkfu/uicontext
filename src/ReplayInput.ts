import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { Input, Textarea } from "./FormControls.ts"
import { labels } from "./Locale.ts"
import { replayInputLabels } from "./locale/en/replayInput.ts"
import { changedPaths, type ReplayField, ReplayInputEvents, ReplayInputLogic, ReplayInputMessage, ReplayInputProps, valueOf } from "./ReplayInput.core.ts"
import { sx } from "./Sx.ts"
import { color, font, space, weight } from "./tokens.stylex.ts"

// Replay with changes: the fields a run's trigger received, editable, and Replay with the edited
// values. An edited field is marked, with its own Reset; the count of changes sits by Replay.
//
//   ReplayInput(h, { key: run.id, props: { label: "Run of Nov 30", fields: triggerFields(record) },
//     onEmit: only({ RequestedReplay: ({ values }) => Msg.ReplayedWith({ run: run.id, values }) }) })

export { type ReplayField, ReplayInputEvents, ReplayInputProps }

const { t } = labels(replayInputLabels)

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minWidth: 0, margin: 0, padding: 0, borderWidth: 0 },
	title: { margin: 0, padding: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	field: { display: "grid", gap: space.xs, minWidth: 0, fontSize: font.sm, color: color.fg },
	labelRow: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	name: { minWidth: 0, overflowWrap: "anywhere" },
	changed: { fontSize: font.xs, color: color.accent },
	edited: { borderColor: color.accent },
	footer: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm, flexWrap: "wrap" },
	count: { marginInlineEnd: "auto", fontSize: font.xs, color: color.muted },
})

const inputType = (type: string | undefined) => (type === "email" ? "email" : "text")
const inputMode = (type: string | undefined) => (type === "number" ? "decimal" : type === "email" ? "email" : undefined)

export const ReplayInput = /* @__PURE__ */ Html.component(ReplayInputLogic).make({
	view: (h, model) => {
		const p = h.props
		const changed = changedPaths(p, model)
		const busy = p.busy === true
		return h.form
			.attrs({ novalidate: "", "aria-label": p.label, ...sx(styles.root) })
			.on("submit", ReplayInputMessage.ClickedReplay(), { preventDefault: true })
			.children(
				h.p.attrs(sx(styles.title)).children(t(h, "replayInput.title")),
				h.p.attrs(sx(styles.hint)).children(p.fields.length === 0 ? t(h, "replayInput.noFields") : t(h, "replayInput.hint")),
				...p.fields.map((f) => {
					const edited = changed.includes(f.path)
					const id = h.id(`replay-${f.path}`)
					return h.div.key(f.path).attrs(sx(styles.field)).children(
						h.div.attrs(sx(styles.labelRow)).children(
							h.label.attrs({ for: id, ...sx(styles.name) }).children(f.label),
							edited && h.span.attrs(sx(styles.changed)).children(t(h, "replayInput.changed")),
							edited && Button(h, { size: "sm", emphasis: "ghost" })
								.attrs({ "aria-label": t(h, "replayInput.resetField", { name: f.label }) })
								.on("click", ReplayInputMessage.ClickedResetField({ path: f.path }))
								.children(t(h, "replayInput.reset")),
						),
						// a value that arrived over several lines keeps them: a one-line input drops its breaks
						f.value.includes("\n")
							? Textarea(h, { size: "sm", style: edited ? styles.edited : undefined })
								.attrs({ id, name: f.path, rows: String(Math.min(f.value.split("\n").length, 6)), autocomplete: "off", spellcheck: "false" })
								.value(valueOf(f, model))
								.on("input", ({ value }) => ReplayInputMessage.ChangedValue({ path: f.path, value }))
							: Input(h, { size: "sm", style: edited ? styles.edited : undefined })
								.attrs({ id, name: f.path, type: inputType(f.type), inputmode: inputMode(f.type), autocomplete: "off", spellcheck: "false" })
								.value(valueOf(f, model))
								.on("input", ({ value }) => ReplayInputMessage.ChangedValue({ path: f.path, value })),
					)
				}),
				p.fields.length > 0 && h.div.attrs(sx(styles.footer)).children(
					h.span.attrs({ role: "status", ...sx(styles.count) }).children(
						changed.length === 0 ? null : changed.length === 1 ? t(h, "replayInput.changedOne") : t(h, "replayInput.changedMany", { n: changed.length }),
					),
					changed.length > 0 && Button(h, { size: "sm" }).on("click", ReplayInputMessage.ClickedReset()).children(t(h, "replayInput.reset")),
					Button(h, { size: "sm", tone: "primary" })
						.attrs({ type: "submit", "aria-disabled": busy ? "true" : undefined })
						.children(busy ? t(h, "replayInput.replaying") : t(h, "replayInput.replay")),
				),
			)
	},
})
