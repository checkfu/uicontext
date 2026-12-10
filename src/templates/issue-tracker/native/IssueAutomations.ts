import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../native/Badge.ts"
import { Button } from "../../../native/Button.ts"
import { deviceClipboard } from "../../../native/Clipboard.ts"
import { pressFeedback, themed, themeOf } from "../../../native/Theme.ts"
import { since } from "../../shared/clock.ts"
import { IssueAutomationsLogic, IssueAutomationsMessage } from "../loops.ts"
import { ChangeLoop, ListIssueLoops } from "../queries/Loops.ts"
import { LoopsLive } from "../services/Loops.ts"

// The issue screen's Automations section on a phone: its git branch to copy, the loops that ran on it
// (a failed run can run again) and a row to the loops watching it. The behavior is ../loops.ts.

const styles = themed((t) => ({
	section: { gap: t.space.sm },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm, minHeight: 32 },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	copied: { ...t.type.meta, color: t.color.muted, fontFamily: t.monospace },
	run: { gap: 2, paddingVertical: t.space.xs },
	runHead: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.space.sm },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted },
	refused: { ...t.type.meta, color: t.color.danger },
	watching: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, borderRadius: t.corner.control },
	watchingText: { ...t.type.meta, color: t.color.muted, flex: 1 },
	go: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.medium },
	pressed: { backgroundColor: t.color.hover },
} as const))

const IssueAutomationsNoDeps = Native.component(IssueAutomationsLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const data = AsyncResult.getOrElse(h.queries.loops, () => null)
		const outcome = model.outcome
		return h.view.style(s.section).prop("testID", `automations-${h.props.issue}`).children(
			h.view.style(s.head).children(
				h.text.style(s.heading).prop("role", "heading").children("Automations"),
				Button(h, { label: "Copy branch name", size: "sm", emphasis: "ghost", onPress: IssueAutomationsMessage.PressedCopy() }),
			),
			model.copied !== null && h.text.style(s.copied).prop("accessibilityLiveRegion", "polite").children(model.copied.copied ? `Copied ${model.copied.name}` : model.copied.name),
			...(data?.runs ?? []).map(({ run, name }) => {
				const request = `retry:${run.id}`
				return h.view.key(run.id).style(s.run).children(
					h.view.style(s.runHead).children(
						h.text.style(s.name).children(name),
						run.status === "failed" && Badge(h, { label: "Failed", tone: "danger", size: "sm" }),
						h.text.style(s.meta).children(since(run.at, h.props.now)),
					),
					h.text.style(s.meta).children(run.note),
					run.status === "failed" && Button(h, { label: "Run again", size: "sm", emphasis: "outline", busy: outcome?._tag === "Pending" && outcome.request === request, onPress: IssueAutomationsMessage.PressedRetry({ run: run.id }), testID: `loop-retry-${run.id}` }),
					outcome?._tag === "Refused" && outcome.request === request && h.text.style(s.refused).prop("role", "alert").children(outcome.reason),
				)
			}),
			data !== null && data.watching.length > 0 &&
				Pressable(h, { onPress: IssueAutomationsMessage.PressedLoops(), props: { ...pressFeedback(s.pressed) } })
					.style(s.watching).prop("role", "link")
					.children(
						h.text.style(s.watchingText).children(`${data.watching.map((w) => w.name).join(", ")} ${data.watching.length === 1 ? "watches" : "watch"} issues like this`),
						h.text.style(s.go).children("Loops"),
					),
		)
	},
})

export const IssueAutomations = IssueAutomationsNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(ListIssueLoops.layer, ChangeLoop.layer).pipe(Layer.provide(LoopsLive)),
	deviceClipboard,
)))
