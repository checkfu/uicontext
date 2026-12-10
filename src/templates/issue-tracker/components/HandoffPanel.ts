import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { Callout } from "../../../Callout.ts"
import { Delegation } from "../../../Delegation.ts"
import { Handoff } from "../../../Handoff.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { HandoffPanelLogic, HandoffPanelMessage } from "../handoff.ts"
import { HandoffLayer } from "../queries/HandoffLayer.ts"

// The issue page's "Hand to another app" section in the browser; the behavior is ../handoff.ts.

const styles = stylex.create({
	section: { display: "grid", gap: space.md, paddingTop: space.lg },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
})

const HandoffPanelView = Html.component(HandoffPanelLogic).make({
	view: (h, model) => {
		const issue = h.props.issue
		const headingId = `issue-${issue}-handoff`
		const work = AsyncResult.getOrElse(h.queries.work, () => null)
		const options = h.queries.options
		const loading = !AsyncResult.isSuccess(h.queries.work) && !AsyncResult.isFailure(h.queries.work)
		const form = work === null || model.again
		return h.section.attrs({ "aria-labelledby": headingId, ...sx(styles.section) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: headingId, ...sx(styles.heading) }).children("Hand to another app"),
				model.again && work !== null && Button(h, { emphasis: "ghost", size: "sm" }).on("click", HandoffPanelMessage.PressedCancel()).children("Cancel"),
			),
			loading ? SkeletonList(h, { label: "Loading the hand-off", shape: "text", count: 2 })
				: form
					? AsyncResult.isFailure(options) ? Callout(h, { tone: "danger" }, "Couldn't list the agents in your other apps just now.")
						: !AsyncResult.isSuccess(options) ? SkeletonList(h, { label: "Looking for agents in your other apps", shape: "text", count: 3 })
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
