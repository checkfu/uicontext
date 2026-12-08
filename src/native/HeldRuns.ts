import * as Native from "@effect/ui-native/Native"
import { actionable, HeldRunsLogic, HeldRunsMessage } from "../HeldRuns.core.ts"
import { Button } from "./Button.ts"
import { themed, themeOf } from "./Theme.ts"
import { labels } from "../locale/labels.ts"
import { heldRunsLabels } from "../locale/en/heldRuns.ts"

export { HeldRunsEvents, HeldRunsProps } from "../HeldRuns.core.ts"

const { t } = labels(heldRunsLabels)

// Held runs on a phone: the browser's card (../HeldRuns.core.ts), Run them and Discard under the
// count, and Discard asking in place.

const styles = themed((t) => ({
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, borderStartWidth: 3, borderStartColor: t.color.warning, backgroundColor: t.color.panel },
	title: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	detail: { ...t.type.meta, color: t.color.muted },
	row: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	confirm: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	body: { ...t.type.body, color: t.color.fg },
} as const))

export const HeldRuns = /* @__PURE__ */ Native.component(HeldRunsLogic).make({
	view: (h, model) => {
		const props = h.props
		if (props.count <= 0) return h.view
		const s = styles(themeOf(h))
		const title = props.count === 1 ? t(h, "heldRuns.one") : t(h, "heldRuns.many", { n: props.count })
		const busy = props.busy === true
		const ready = actionable(props)
		const detail = [props.reason, props.oldest === undefined ? undefined : t(h, "heldRuns.since", { when: props.oldest })].filter((x) => x !== undefined).join(" ")
		return h.view.style(s.card).prop("testID", "held-runs").prop("accessibilityLabel", title).children(
			h.text.style(s.title).prop("role", "heading").children(title),
			detail !== "" && h.text.style(s.detail).children(detail),
			!model.confirming && h.view.style(s.row).children(
				Button(h, { label: busy ? t(h, "heldRuns.running") : props.count === 1 ? t(h, "heldRuns.runOne") : t(h, "heldRuns.run"), size: "sm", tone: "accent", disabled: !ready, onPress: HeldRunsMessage.ClickedRun(), testID: "held-runs-run" }),
				Button(h, { label: t(h, "heldRuns.discard"), size: "sm", disabled: !ready, onPress: HeldRunsMessage.ClickedDiscard(), testID: "held-runs-discard" }),
			),
			model.confirming && h.view.style(s.confirm).children(
				h.text.style(s.body).children(props.count === 1 ? t(h, "heldRuns.confirmOne") : t(h, "heldRuns.confirmMany", { n: props.count })),
				h.view.style(s.row).children(
					Button(h, { label: t(h, "heldRuns.confirm"), size: "sm", tone: "danger", onPress: HeldRunsMessage.ConfirmedDiscard(), testID: "held-runs-confirm" }),
					Button(h, { label: t(h, "heldRuns.cancel"), size: "sm", onPress: HeldRunsMessage.CancelledDiscard() }),
				),
			),
		)
	},
})
