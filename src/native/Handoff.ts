import * as Native from "@effect/ui-native/Native"
import { agentOptions, handing, HandoffLogic, HandoffMessage, handoffProblem, handRefusal, pickedAgent } from "../Handoff.core.ts"
import { labels } from "../locale/labels.ts"
import { handoffLabels } from "../locale/en/handoff.ts"
import { Button } from "./Button.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { agentValue, HandoffAgent, HandoffApp, HandoffAsk, HandoffEvents, HandoffOffer, HandoffProps } from "../Handoff.core.ts"

const { t } = labels(handoffLabels)

// A record handed to an agent in another app, on a phone: the same rules as the browser's
// (../Handoff.core.ts). The agents as radio rows, a coding agent's repository as a second group, its
// branch and base, what to tell it, and Hand as wide as the card.

const styles = themed((t) => ({
	root: { gap: t.space.md },
	note: { ...t.type.meta, color: t.color.muted },
	problem: { ...t.type.meta, color: t.color.danger },
} as const))

export const Handoff = Native.component(HandoffLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const options = agentOptions(props)
		const found = pickedAgent(props, model)
		const busy = handing(props)
		const unreachable = props.offers.filter((o) => o.state === "unreachable").map((o) => o.app.name)
		const notConnected = (props.notConnected ?? []).map((a) => a.name)
		const repositories = props.repositories ?? []
		const problem = model.tried ? handoffProblem(props.offers, model.picked, model.instructions) : null
		const refusal = handRefusal(props)
		const coding = found?.agent.coding ?? true
		const notes = [
			...unreachable.map((app) => h.text.key(`down:${app}`).style(s.note).children(t(h, "handoff.unreachable", { app }))),
			notConnected.length > 0 && h.text.key("connect").style(s.note).children(t(h, "handoff.notConnected", { apps: notConnected.join(", ") })),
		]
		if (options.length === 0)
			return h.view.style(s.root).children(h.text.style(s.note).prop("role", "status").children(t(h, "handoff.none")), ...notes)
		return h.view.style(s.root).prop("testID", `handoff-${props.id}`).children(
			RadioGroup(h, { key: "agent", label: t(h, "handoff.agents"), value: model.picked, options, disabled: busy, onChange: (value) => HandoffMessage.PickedAgent({ value }) }),
			...notes,
			found !== undefined && coding && repositories.length > 0 &&
				RadioGroup(h, {
					key: "repository",
					label: t(h, "handoff.repository"),
					value: model.repository,
					options: [{ value: "", label: t(h, "handoff.agentChooses") }, ...repositories.map((r) => ({ value: r, label: r }))],
					disabled: busy,
					onChange: (value) => HandoffMessage.EditedField({ field: "repository", value }),
				}),
			found !== undefined && coding &&
				TextField(h, { key: "branch", testID: `handoff-${props.id}-branch`, label: t(h, "handoff.branch"), value: model.branch, autoCapitalize: "none", disabled: busy, onChange: (value) => HandoffMessage.EditedField({ field: "branch", value }) }),
			found !== undefined && coding &&
				TextField(h, { key: "base", testID: `handoff-${props.id}-base`, label: t(h, "handoff.base"), value: model.base, autoCapitalize: "none", disabled: busy, onChange: (value) => HandoffMessage.EditedField({ field: "base", value }) }),
			found !== undefined &&
				TextField(h, {
					key: "instructions",
					testID: `handoff-${props.id}-instructions`,
					label: t(h, coding ? "handoff.know" : "handoff.do"),
					description: t(h, "handoff.given"),
					value: model.instructions,
					multiline: true,
					disabled: busy,
					...(problem === "instructions" ? { error: t(h, "handoff.say") } : {}),
					onChange: (value) => HandoffMessage.EditedField({ field: "instructions", value }),
				}),
			problem === "pick" && h.text.style(s.problem).prop("role", "alert").children(t(h, "handoff.pick")),
			refusal !== null && h.text.style(s.problem).prop("role", "alert").children(refusal),
			Button(h, {
				label: found === undefined ? t(h, "handoff.handNone") : t(h, "handoff.hand", { agent: found.agent.name }),
				tone: "primary",
				busy,
				busyLabel: t(h, "handoff.handing"),
				testID: `handoff-${props.id}-hand`,
				onPress: HandoffMessage.SubmittedHand(),
			}),
		)
	},
})
