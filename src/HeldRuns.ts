import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { actionable, HeldRunsEvents, HeldRunsLogic, HeldRunsMessage, HeldRunsProps } from "./HeldRuns.core.ts"
import { labels } from "./Locale.ts"
import { heldRunsLabels } from "./locale/en/heldRuns.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, space, weight } from "./tokens.stylex.ts"

// Held runs: events an automation kept instead of running, with Run them and Discard. Discard asks
// in place first. Nothing held, nothing shown.
//
//   HeldRuns(h, { props: { count: held.length, reason: "They arrived while the workflow was off.", oldest: "2 hours ago" },
//     onEmit: only({ RequestedRun: () => Msg.RanHeld(), RequestedDiscard: () => Msg.DiscardedHeld() }) })

export { HeldRunsEvents, HeldRunsProps }

const { t } = labels(heldRunsLabels)

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, padding: space.md, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderInlineStartWidth: 3, borderInlineStartColor: color.warning,
		borderRadius: corner.card, backgroundColor: color.panel, minWidth: 0 },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	text: { display: "grid", gap: space.xs, minWidth: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	detail: { margin: 0, fontSize: font.xs, color: color.muted },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	confirm: { display: "grid", gap: space.sm, padding: space.sm, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm, color: color.fg },
})

export const HeldRuns = /* @__PURE__ */ Html.component(HeldRunsLogic).make({
	view: (h, model) => {
		const p = h.props
		if (p.count <= 0) return h.div.attrs({ hidden: "" })
		const title = p.count === 1 ? t(h, "heldRuns.one") : t(h, "heldRuns.many", { n: p.count })
		const busy = p.busy === true
		const ready = actionable(p)
		return h.section.attrs({ "aria-label": title, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.div.attrs(sx(styles.text)).children(
					h.p.attrs(sx(styles.title)).children(title),
					(p.reason !== undefined || p.oldest !== undefined) && h.p.attrs(sx(styles.detail)).children(
						[p.reason, p.oldest === undefined ? undefined : t(h, "heldRuns.since", { when: p.oldest })].filter((x) => x !== undefined).join(" "),
					),
				),
				!model.confirming && h.div.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm", tone: "primary" }).attrs({ "aria-disabled": ready ? undefined : "true" }).on("click", HeldRunsMessage.ClickedRun())
						.children(busy ? t(h, "heldRuns.running") : p.count === 1 ? t(h, "heldRuns.runOne") : t(h, "heldRuns.run")),
					Button(h, { size: "sm" }).attrs({ "aria-disabled": ready ? undefined : "true" }).on("click", HeldRunsMessage.ClickedDiscard()).children(t(h, "heldRuns.discard")),
				),
			),
			model.confirming && h.div.attrs({ role: "alertdialog", "aria-label": t(h, "heldRuns.discard"), ...sx(styles.confirm) }).children(
				h.span.children(p.count === 1 ? t(h, "heldRuns.confirmOne") : t(h, "heldRuns.confirmMany", { n: p.count })),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm", tone: "danger" }).on("click", HeldRunsMessage.ConfirmedDiscard()).children(t(h, "heldRuns.confirm")),
					Button(h, { size: "sm" }).on("click", HeldRunsMessage.CancelledDiscard()).children(t(h, "heldRuns.cancel")),
				),
			),
		)
	},
})
