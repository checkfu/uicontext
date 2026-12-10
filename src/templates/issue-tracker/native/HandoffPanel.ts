import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../native/Button.ts"
import { Callout } from "../../../native/Callout.ts"
import { Delegation } from "../../../native/Delegation.ts"
import { Handoff } from "../../../native/Handoff.ts"
import { SkeletonList } from "../../../native/Skeleton.ts"
import { themed, themeOf } from "../../../native/Theme.ts"
import { HandoffPanelLogic, HandoffPanelMessage } from "../handoff.ts"
import { HandoffLayer } from "../queries/HandoffLayer.ts"

// The issue screen's "Hand to another app" section on a phone; the behavior is ../handoff.ts.

const styles = themed((t) => ({
	section: { gap: t.space.md },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm, minHeight: 32 },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
} as const))

const HandoffPanelView = Native.component(HandoffPanelLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const issue = h.props.issue
		const work = AsyncResult.getOrElse(h.queries.work, () => null)
		const options = h.queries.options
		const loading = !AsyncResult.isSuccess(h.queries.work) && !AsyncResult.isFailure(h.queries.work)
		const form = work === null || model.again
		return h.view.style(s.section).children(
			h.view.style(s.head).children(
				h.text.style(s.heading).prop("role", "heading").children("Hand to another app"),
				model.again && work !== null && Button(h, { label: "Cancel", size: "sm", emphasis: "ghost", onPress: HandoffPanelMessage.PressedCancel() }),
			),
			loading ? SkeletonList(h, { label: "Loading the hand-off", count: 2 })
				: form
					? AsyncResult.isFailure(options) ? Callout(h, { tone: "danger" }, "Couldn't list the agents in your other apps just now.")
						: !AsyncResult.isSuccess(options) ? SkeletonList(h, { label: "Looking for agents in your other apps", count: 3 })
						: Handoff(h, {
							key: `handoff:${issue}`,
							props: { id: issue, offers: options.value.offers, notConnected: options.value.notConnected, repositories: options.value.repositories, outcome: model.outcome },
							onEmit: { RequestedHand: ({ request, ...ask }) => HandoffPanelMessage.RequestedHand({ request, ask }) },
						})
					: Delegation(h, {
						key: `handed:${issue}:${work.session.id}`,
						props: { id: `${issue}-handoff`, agent: work.agent, session: work.session, can: ["delegate", "prompt", "stop"], againLabel: "Hand again", outcome: model.outcome },
						onEmit: {
							RequestedDelegate: () => HandoffPanelMessage.PressedAgain(),
							RequestedPrompt: ({ request, body }) => HandoffPanelMessage.RequestedChange({ request, change: "Prompt", body }),
							RequestedStop: ({ request }) => HandoffPanelMessage.RequestedChange({ request, change: "Stop", body: "" }),
						},
					}),
		)
	},
})

export const HandoffPanel = HandoffPanelView.pipe(Component.provide(HandoffLayer))
