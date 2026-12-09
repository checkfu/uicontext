import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Badge } from "../../../../Badge.ts"
import { Button } from "../../../../Button.ts"
import { CopyButton } from "../../../../CopyButton.ts"
import { EmptyState } from "../../../../States.ts"
import { Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx, visuallyHidden } from "../../../../Sx.ts"
import { color, corner, family, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { appOf } from "../../domain/Apps.ts"
import type { TriggerEntry, Workspace } from "../../domain/Workflow.ts"
import { GetWorkspace, ListTriggers } from "../../queries/Workspace.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR, workflowHref } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"
import { PauseAll, ResumeAll } from "../../writes.ts"

// `/triggers`: what can start a workflow, in one place: each published workflow's trigger, where it
// listens (a webhook URL or an email address, to copy) and when it last fired. Above them, the
// switch that pauses every workflow at once, with a reason everyone sees, and resumes them.

export const TriggersPageMessage = UiSchema.TaggedEnum({
	TypedReason: { reason: Schema.String },
	SubmittedPause: {},
	ClickedResume: {},
	SettledPause: { paused: Schema.Boolean },
	ClickedRetry: {},
})
type TriggersPageMessage = typeof TriggersPageMessage.Type

const TriggersPageModel = Schema.Struct({ reason: Schema.String, busy: Schema.Boolean, notice: Schema.NullOr(Schema.String) })
type TriggersPageModel = typeof TriggersPageModel.Type

const TriggersPageAgent = Agent.contract({
	component: "TriggersPage",
	message: TriggersPageMessage,
	id: () => "triggers",
	label: () => "Triggers",
	snapshot: { schema: Schema.Struct({ busy: Schema.Boolean }), from: (model: TriggersPageModel) => ({ busy: model.busy }) },
	actions: {
		TypedReason: { description: "Write why every workflow is being paused; everyone sees it" },
		SubmittedPause: { description: "Pause every workflow: nothing new starts until someone resumes" },
		ClickedResume: { description: "Resume every workflow, each to its own on or off" },
	},
})

const statusWords = { on: "On", off: "Off", draft: "Draft" } as const
const statusTone = { on: "success", off: "neutral", draft: "neutral" } as const

export const TriggersPageNoDeps = Html.component({
	name: "TriggersPage",
	props: Schema.Struct({ now: Schema.String }),
	model: TriggersPageModel,
	message: TriggersPageMessage,
	reads: { locale: localeSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		triggers: { query: ListTriggers, args: () => ({}) },
	},
	restore: (model) => ({ ...model, busy: false }),
}).make({
	init: () => ({ reason: "", busy: false, notice: null }),
	subscriptions: ($) => [TriggersPageAgent($)],
	update: ($, message: TriggersPageMessage) => {
		switch (message._tag) {
			case "TypedReason": return $.evolve({ reason: message.reason })
			case "SubmittedPause":
				return $.model.busy ? $.model : $.evolve({ busy: true, notice: null }).run(PauseAll.make({ reason: $.model.reason, at: $.props.now }).pipe(
					Command.map(() => TriggersPageMessage.SettledPause({ paused: true }))))
			case "ClickedResume":
				return $.model.busy ? $.model : $.evolve({ busy: true, notice: null }).run(ResumeAll.make({ at: $.props.now }).pipe(
					Command.map(() => TriggersPageMessage.SettledPause({ paused: false }))))
			case "SettledPause":
				return $.evolve({ busy: false, reason: "", notice: message.paused ? "Every workflow is paused." : "Every workflow is back to its own on or off." })
			case "ClickedRetry": return $.run(ReloadWorkflows.make())
		}
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const { now } = h.props
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Triggers" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.h1.attrs(sx(frame.title)).children("Triggers"),
					h.p.attrs(sx(frame.hint)).children("What can start a workflow, and where it listens."),
				),
				// the card below changes in place; the status says so to a screen reader
				h.p.key("notice").attrs({ role: "status", ...sx(visuallyHidden) }).children(model.notice),
				QueryView(h, h.queries.workspace, {
					label: "Loading the pause switch",
					loading: () => SkeletonList(h, { label: "Loading the pause switch", shape: "rows", count: 1 }),
					copy: { Unreachable: "Couldn’t load the pause switch." },
					retry: TriggersPageMessage.ClickedRetry(),
					ready: (workspace) => PauseCard(h, workspace, model, now, locale),
				}),
				h.section.attrs({ "aria-labelledby": "triggers-title", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "triggers-title", ...sx(styles.h2) }).children("Every trigger"),
					QueryView(h, h.queries.triggers, {
						label: "Loading triggers",
						fill: true,
						loading: () => SkeletonList(h, { label: "Loading triggers", shape: "rows", count: 5 }),
						isEmpty: (list) => list.length === 0,
						empty: () => EmptyState(h, { title: "No triggers yet", hint: "A workflow’s first step is its trigger." }),
						copy: { Unreachable: "Couldn’t load the triggers." },
						retry: TriggersPageMessage.ClickedRetry(),
						ready: (list) => h.ul.attrs({ "aria-label": "Triggers", ...sx(styles.list) }).children(...list.map((t) => TriggerRow(h, t, now, locale))),
					}),
				),
			)),
		)
	},
})

const PauseCard = (h: Html.H<TriggersPageMessage>, workspace: Workspace, model: TriggersPageModel, now: string, locale: string) => {
	const pause = workspace.paused
	if (pause !== null) {
		return h.section.key("paused").attrs({ "aria-labelledby": "pause-title", ...sx(styles.card, styles.paused) }).children(
			h.div.attrs(sx(styles.cardText)).children(
				h.h2.attrs({ id: "pause-title", ...sx(styles.h2) }).children("Every workflow is paused"),
				h.p.attrs(sx(styles.reason)).children(pause.reason),
				h.p.attrs(sx(styles.meta)).children(`${pause.by.name} paused them ${relativeTime(pause.at, now, { locale })}. Runs that arrive are refused, to replay later.`),
			),
			Button(h, { tone: "primary" }).attrs({ disabled: model.busy ? "" : undefined }).on("click", TriggersPageMessage.ClickedResume()).children("Resume every workflow"),
		)
	}
	return h.form.key("running").attrs({ "aria-labelledby": "pause-title", ...sx(styles.card) }).on("submit", TriggersPageMessage.SubmittedPause(), { preventDefault: true }).children(
		h.div.attrs(sx(styles.cardText)).children(
			h.h2.attrs({ id: "pause-title", ...sx(styles.h2) }).children("Pause everything"),
			h.p.attrs(sx(styles.meta)).children("Stops every workflow at once, when an app is down or something runs wild. Each keeps its own on or off, so resuming puts everything back."),
		),
		h.div.attrs(sx(styles.pauseRow)).children(
			Input(h, { style: styles.reasonInput }).attrs({ "aria-label": "Why (everyone sees this)", placeholder: "Why? Billing is down", maxlength: "200", autocomplete: "off" })
				.value(model.reason).on("input", ({ value }) => TriggersPageMessage.TypedReason({ reason: value })),
			Button(h, { tone: "danger", type: "submit" }).attrs({ disabled: model.busy ? "" : undefined }).children("Pause every workflow"),
		),
	)
}

const TriggerRow = (h: Html.H<TriggersPageMessage>, t: TriggerEntry, now: string, locale: string) =>
	h.li.key(t.workflow).attrs(sx(styles.row)).children(
		h.div.attrs(sx(styles.rowText)).children(
			h.a.attrs({ href: workflowHref(t.workflow), ...sx(styles.title) }).children(t.title),
			h.span.attrs(sx(styles.meta)).children([appOf(t.app)?.name, t.summary].filter((x) => x !== undefined && x !== "").join(" · ")),
			t.address !== null && h.span.attrs(sx(styles.address)).children(
				h.code.attrs(sx(styles.code)).children(t.address.address),
				CopyButton(h, { key: `copy-${t.workflow}`, props: { value: t.address.address, label: "Copy", accessibleName: `Copy the ${t.address.kind === "email" ? "email address" : "webhook URL"} for ${t.title}` } }),
			),
			t.paused !== null && h.span.attrs(sx(styles.problem)).children(t.paused),
		),
		h.div.attrs(sx(styles.rowEnd)).children(
			Badge(h, { tone: t.paused !== null ? "danger" : statusTone[t.status] }).children(t.paused !== null ? "Turned off" : statusWords[t.status]),
			h.span.attrs(sx(styles.meta)).children(t.lastFired === null ? "Never fired" : `Fired ${relativeTime(t.lastFired, now, { locale })}`),
		),
	)

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 880, marginInline: "auto", display: "grid", gap: space.xl, padding: { default: space.xl, [narrow]: space.lg } },
	intro: { display: "grid", gap: space.xs },
	section: { display: "grid", gap: space.md },
	h2: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	card: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: space.md, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	paused: { borderColor: color.danger },
	cardText: { display: "grid", gap: space.xs, flexBasis: "20rem", flexGrow: 1, minWidth: 0 },
	reason: { margin: 0, fontSize: font.base, color: color.fg, overflowWrap: "anywhere" },
	pauseRow: { display: "flex", flexWrap: "wrap", gap: space.sm, flexGrow: 1, justifyContent: "flex-end" },
	reasonInput: { flexBasis: "14rem", flexGrow: 1, minWidth: 0, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	list: { listStyle: "none", margin: 0, padding: 0, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
	row: { display: "flex", flexDirection: { default: "row", [narrow]: "column" }, alignItems: { default: "flex-start", [narrow]: "stretch" }, justifyContent: "space-between", gap: { default: space.md, [narrow]: space.xs }, paddingBlock: space.md, paddingInline: space.lg,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: { default: color.line, ":last-child": "transparent" } },
	// one column no wider than the row: a name of one long word wraps rather than run off
	rowText: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	rowEnd: { display: "flex", flexDirection: { default: "column", [narrow]: "row" }, alignItems: { default: "flex-end", [narrow]: "center" }, gap: space.xs, flexShrink: 0 },
	title: { fontSize: font.base, fontWeight: weight.medium, color: color.fg, overflowWrap: "anywhere", textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	meta: { margin: 0, fontSize: font.sm, color: color.muted },
	problem: { fontSize: font.sm, color: color.danger },
	address: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	code: { fontFamily: family.mono, fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
})

export const TriggersPage = TriggersPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkspace.layer, ListTriggers.layer, PauseAll.layer, ResumeAll.layer).pipe(Layer.provide(WorkflowsLive)),
))
