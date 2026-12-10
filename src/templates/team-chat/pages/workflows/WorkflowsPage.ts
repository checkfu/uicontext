import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button, ButtonLink } from "../../../../Button.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { StatusBadge } from "../../../../StatusBadge.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { type ChatWorkflow, isRunLive, stageLabel, stageTone, stepLine, triggerLine, type WorkflowRun } from "../../../../domain/ChatWorkflow.ts"
import { Conversation, conversationLabel } from "../../domain/Chat.ts"
import { CancelWorkflowRun, GetWorkflowRuns, GetWorkflows, SetWorkflowStage } from "../../queries/Workflows.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { conversationHref, workflowHref } from "../../routes.ts"
import { ChatLive } from "../../services/Chat.ts"
import { whenLabel, whenPhrase } from "../../domain/Schedule.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { formatCount } from "../../../../domain/Format.ts"

// `/workflows`: what runs on its own here. Each workflow says what starts it (a shortcut in the
// composer, someone joining, a reaction, a schedule, a connected app), its steps in order, and how
// often it ran; its owner edits, publishes or pauses it. New workflow opens the builder. Recent runs are under it, and a waiting one can be
// canceled.

export const WorkflowsPageMessage = UiSchema.TaggedEnum({
	ClickedStage: { id: Schema.String, stage: Schema.Literals(["published", "paused"]) },
	ClickedCancelRun: { run: Schema.String },
	Settled: { problem: Schema.NullOr(Schema.String) },
	ClickedRetry: {},
})

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, minHeight: density.header, boxSizing: "border-box", paddingInline: space.xl, paddingBlock: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	count: { color: color.faint, fontSize: font.meta, fontVariantNumeric: "tabular-nums" },
	add: { marginInlineStart: "auto" },
	list: { display: "flex", flexDirection: "column", gap: 1, margin: 0, paddingInline: space.md, paddingBlock: space.sm, listStyle: "none" },
	item: { display: "flex", flexDirection: "column", gap: space.sm, paddingInline: space.md, paddingBlock: space.lg, borderRadius: corner.control, backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } }, transitionProperty: "background-color", transitionDuration: { default: motion.hover, "@media (hover: hover) and (pointer: fine)": { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease },
	top: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	name: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, minWidth: 0, overflowWrap: "anywhere" },
	actions: { marginInlineStart: "auto", display: "flex", gap: space.xs },
	meta: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	steps: { margin: 0, paddingInlineStart: space.xl, display: "flex", flexDirection: "column", gap: space.xs, fontSize: font.sm },
	runs: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	run: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", paddingBlock: space.xs, fontSize: font.sm },
	runNote: { color: color.muted, minWidth: 0, flexBasis: "16rem", flexGrow: 1, overflowWrap: "anywhere" },
	link: { color: color.fg, fontWeight: weight.medium, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	error: { margin: 0, paddingInline: space.xl, paddingBlock: space.sm, color: color.danger, fontSize: font.sm },
	empty: { padding: space.xl },
})

export const WorkflowsPageNoDeps = Html.component({
	name: "WorkflowsPage",
	props: Schema.Struct({ now: Schema.String, conversations: Schema.Array(Conversation) }),
	model: Schema.Struct({ error: Schema.NullOr(Schema.String) }),
	message: WorkflowsPageMessage,
	reads: { locale: localeSource },
	queries: { flows: { query: GetWorkflows, args: () => ({}) }, runs: { query: GetWorkflowRuns, args: () => ({}) } },
}).make({
	init: () => ({ error: null }),
	update: {
		ClickedStage: ($, { id, stage }) => $.evolve({ error: null }).run(SetWorkflowStage.make({ id, stage }).pipe(Command.match({
			onSuccess: () => WorkflowsPageMessage.Settled({ problem: null }),
			onFailure: ({ reason }) => WorkflowsPageMessage.Settled({ problem: reason }),
		}))),
		ClickedCancelRun: ($, { run }) => $.evolve({ error: null }).run(CancelWorkflowRun.make({ run, at: $.props.now }).pipe(Command.match({
			onSuccess: () => WorkflowsPageMessage.Settled({ problem: null }),
			onFailure: ({ reason }) => WorkflowsPageMessage.Settled({ problem: reason }),
		}))),
		Settled: ($, { problem }) => $.evolve({ error: problem }),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const result = h.queries.flows
		const flows = AsyncResult.getOrElse(result, () => [])
		const runs = AsyncResult.getOrElse(h.queries.runs, () => [])
		const locale = localeOf(h, undefined) ?? "en-US"
		const where = (id: string) => {
			const c = h.props.conversations.find((x) => x.id === id)
			return c === undefined ? id : conversationLabel(c)
		}
		const runRow = (run: WorkflowRun) => h.li.key(run.id).attrs(sx(styles.run)).children(
			StatusBadge(h, { tone: stageTone(run.stage), label: stageLabel[run.stage] }),
			h.a.attrs({ href: conversationHref(run.conversation), ...sx(styles.link) }).children(where(run.conversation)),
			h.span.attrs(sx(styles.runNote)).children(`${run.starterName} · ${whenLabel(run.at, h.props.now, locale)}${run.note === "" ? "" : ` · ${run.note}`}`),
			isRunLive(run.stage) && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Cancel the run in ${where(run.conversation)}` }).on("click", WorkflowsPageMessage.ClickedCancelRun({ run: run.id })).children("Cancel run"),
		)
		const item = (w: ChatWorkflow) => {
			const mine = runs.filter((r) => r.workflow === w.id).slice(0, 5)
			return h.li.key(w.id).attrs(sx(styles.item)).children(
				h.div.attrs(sx(styles.top)).children(
					h.h2.attrs(sx(styles.name)).children(w.name),
					StatusBadge(h, { tone: stageTone(w.stage), label: stageLabel[w.stage] }),
					h.div.attrs(sx(styles.actions)).children(
						ButtonLink(h, workflowHref(w.id), { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Edit ${w.name}` }).children("Edit"),
						w.stage === "published"
							? Button(h, { size: "sm", emphasis: "outline" }).attrs({ "aria-label": `Pause ${w.name}` }).on("click", WorkflowsPageMessage.ClickedStage({ id: w.id, stage: "paused" })).children("Pause")
							: Button(h, { size: "sm", emphasis: "outline" }).attrs({ "aria-label": `Publish ${w.name}` }).on("click", WorkflowsPageMessage.ClickedStage({ id: w.id, stage: "published" })).children("Publish"),
					),
				),
				h.p.attrs(sx(styles.meta)).children(
					`${triggerLine(w, where)}${w.stage === "published" && w.nextAt != null ? `, next ${whenPhrase(w.nextAt, h.props.now, locale)}` : ""} · ${w.ownerName} · `,
					w.runs === 0 ? "Hasn’t run yet" : `${formatCount(w.runs, "run")}${w.lastRunAt === null ? "" : `, last ${whenLabel(w.lastRunAt, h.props.now, locale)}`}`,
				),
				h.ol.attrs({ "aria-label": `Steps of ${w.name}`, ...sx(styles.steps) }).children(...w.steps.map((step, i) => h.li.key(String(i)).children(stepLine(step, where)))),
				mine.length > 0 && h.ul.attrs({ "aria-label": `Recent runs of ${w.name}`, ...sx(styles.runs) }).children(...mine.map(runRow)),
			)
		}
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.head)).children(
				h.h1.attrs(sx(styles.title)).children("Workflows"),
				AsyncResult.isSuccess(result) && h.span.attrs(sx(styles.count)).children(`${flows.filter((w) => w.stage === "published").length} on`),
				ButtonLink(h, workflowHref(), { size: "sm", tone: "primary", style: styles.add }).children("New workflow"),
			),
			model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
			QueryView(h, result, {
				label: "Loading workflows",
				fill: true,
				loading: () => h.div.attrs(sx(styles.empty)).children(SkeletonList(h, { label: "Loading workflows", shape: "rows", count: 3 })),
				isEmpty: () => flows.length === 0,
				empty: () => h.div.attrs(sx(styles.empty)).children(EmptyState(h, { headingLevel: 2, title: "No workflows yet", hint: "A workflow posts, asks and acts for you, from a shortcut, a schedule or an event.", actions: ButtonLink(h, workflowHref(), { tone: "primary" }).children("New workflow") })),
				copy: { Unreachable: "Couldn’t load workflows." },
				retry: WorkflowsPageMessage.ClickedRetry(),
				ready: () => h.ul.attrs({ "aria-label": "Workflows", ...sx(styles.list) }).children(...flows.map(item)),
			}),
		)
	},
})

export const WorkflowsPage = WorkflowsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkflows.layer, GetWorkflowRuns.layer, SetWorkflowStage.layer, CancelWorkflowRun.layer).pipe(Layer.provide(ChatLive)),
))
