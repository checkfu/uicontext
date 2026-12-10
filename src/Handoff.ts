import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { FormField, Input, Select, Textarea } from "./FormControls.ts"
import { agentOptions, fieldId, handing, HandoffLogic, HandoffMessage, handoffProblem, handRefusal, pickedAgent } from "./Handoff.core.ts"
import { labels } from "./Locale.ts"
import { handoffLabels } from "./locale/en/handoff.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, font, space } from "./tokens.stylex.ts"

export { agentValue, HandoffAgent, HandoffApp, HandoffAsk, HandoffEvents, HandoffOffer, HandoffProps } from "./Handoff.core.ts"

const { t } = labels(handoffLabels)

// Hand-off in the browser (logic in ./Handoff.core.ts): the agents the person's other apps offer as
// one radio group, then for a coding agent the repository, branch and base, and what to tell it, over
// a Hand button named for the agent. An app that didn't answer, or isn't connected, is named under
// the list. Mod+Enter in the box hands it over.
//
//   Handoff(h, { key: `handoff:${issue.id}`, props: { id: issue.id, offers, repositories, outcome },
//     onEmit: { RequestedHand: (ask) => Msg.RequestedHand(ask) } })

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minInlineSize: 0 },
	row: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 12rem), 1fr))", gap: space.md },
	note: { margin: 0, fontSize: font.sm, color: color.muted, textWrap: "pretty" },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
})

export const Handoff = /* @__PURE__ */ Html.component(HandoffLogic).make({
	view: (h, model) => {
		const props = h.props
		const id = (part: string) => fieldId(props, part)
		const options = agentOptions(props)
		const found = pickedAgent(props, model)
		const busy = handing(props)
		const unreachable = props.offers.filter((o) => o.state === "unreachable").map((o) => o.app.name)
		const notConnected = (props.notConnected ?? []).map((a) => a.name)
		const repositories = props.repositories ?? []
		const problem = model.tried ? handoffProblem(props.offers, model.picked, model.instructions) : null
		const refusal = handRefusal(props)
		const coding = found?.agent.coding ?? true
		if (options.length === 0)
			return h.div.attrs(sx(styles.root)).children(
				h.p.attrs({ role: "status", ...sx(styles.note) }).children(t(h, "handoff.none")),
				...unreachable.map((app) => Callout(h, { tone: "warning" }, t(h, "handoff.unreachable", { app }))),
				notConnected.length > 0 && h.p.attrs(sx(styles.note)).children(t(h, "handoff.notConnected", { apps: notConnected.join(", ") })),
			)
		return h.form
			.attrs({ "aria-label": t(h, "handoff.handNone"), novalidate: "", ...sx(styles.root) })
			.on("submit", HandoffMessage.SubmittedHand(), { preventDefault: true })
			.children(
				RadioGroup(h, { id: id("agent"), label: t(h, "handoff.agents"), value: model.picked, options, disabled: busy, onChange: (value) => HandoffMessage.PickedAgent({ value }) }),
				...unreachable.map((app) => h.p.attrs(sx(styles.note)).children(t(h, "handoff.unreachable", { app }))),
				notConnected.length > 0 && h.p.attrs(sx(styles.note)).children(t(h, "handoff.notConnected", { apps: notConnected.join(", ") })),
				found !== undefined && coding && h.div.attrs(sx(styles.row)).children(
					repositories.length > 0 && FormField(h, { id: id("repository"), label: t(h, "handoff.repository") }, (attrs) =>
						Select(h).attrs({ ...attrs, ...(busy ? { disabled: "" } : {}) })
							.on("change", ({ value }) => HandoffMessage.EditedField({ field: "repository", value }))
							.children(
								h.option.key("").attrs({ value: "", ...(model.repository === "" ? { selected: "" } : {}) }).children(t(h, "handoff.agentChooses")),
								...repositories.map((r) => h.option.key(r).attrs({ value: r, ...(r === model.repository ? { selected: "" } : {}) }).children(r)),
							)),
					FormField(h, { id: id("branch"), label: t(h, "handoff.branch") }, (attrs) =>
						Input(h).attrs({ ...attrs, autocomplete: "off", spellcheck: "false", ...(busy ? { readonly: "" } : {}) }).value(model.branch)
							.on("input", ({ value }) => HandoffMessage.EditedField({ field: "branch", value }))),
					FormField(h, { id: id("base"), label: t(h, "handoff.base") }, (attrs) =>
						Input(h).attrs({ ...attrs, autocomplete: "off", spellcheck: "false", ...(busy ? { readonly: "" } : {}) }).value(model.base)
							.on("input", ({ value }) => HandoffMessage.EditedField({ field: "base", value }))),
				),
				found !== undefined && FormField(h, { id: id("instructions"), label: t(h, coding ? "handoff.know" : "handoff.do"), description: t(h, "handoff.given"), ...(problem === "instructions" ? { error: t(h, "handoff.say") } : {}) }, (attrs) =>
					Textarea(h).attrs({ ...attrs, rows: "3", ...(busy ? { readonly: "" } : {}) }).value(model.instructions)
						.on("input", ({ value }) => HandoffMessage.EditedField({ field: "instructions", value }))
						.on("keydown", ({ key, ctrl, meta, composing }) => (!composing && key === "Enter" && (ctrl || meta) ? HandoffMessage.SubmittedHand() : undefined), { preventDefault: true })),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(problem === "pick" ? t(h, "handoff.pick") : refusal),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { tone: "primary", size: "sm", type: "submit" }).attrs(busy ? { "aria-disabled": "true" } : {})
						.children(busy ? t(h, "handoff.handing") : found === undefined ? t(h, "handoff.handNone") : t(h, "handoff.hand", { agent: found.agent.name })),
				),
			)
	},
})
