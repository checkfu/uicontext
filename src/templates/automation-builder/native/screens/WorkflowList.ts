import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../../native/Badge.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import type { Tone } from "../../../../variants.ts"
import { since } from "../../../shared/clock.ts"
import { statusLabel, type WorkflowSummary } from "../../domain/Workflow.ts"
import { ListFolders } from "../../queries/ListFolders.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { WorkflowRoute } from "../../routes.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { Row, styles } from "../parts.ts"

// The workflows on a phone, all of them or one folder's (the drawer picks the folder): each row says
// whether it's on, when it last ran, and how many failed runs wait for someone. A row opens it.

const WorkflowListMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedWorkflow: { id: Schema.String } })

const ROW = 72

const tone = (w: WorkflowSummary): Tone => (w.status === "on" ? "success" : w.status === "draft" ? "info" : "neutral")

export const WorkflowList = Native.component({
	name: "WorkflowList",
	props: Schema.Struct({ folder: Schema.NullOr(Schema.String), now: Schema.String }),
	model: Schema.Struct({}),
	message: WorkflowListMessage,
	reads: { theme: themeSource },
	queries: {
		workflows: { query: ListWorkflows, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		PressedWorkflow: ($, { id }) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.workflows)) return h.view.style(s.screen).children(QueryView(h, h.queries.workflows, { label: "Loading workflows", fill: true, retry: WorkflowListMessage.PressedRetry(), ready: () => null }))
		const folder = h.props.folder
		const all = AsyncResult.getOrElse(h.queries.workflows, () => [])
		const rows = folder === null ? all : all.filter((w) => w.folder === folder)
		if (rows.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "No workflows here", hint: "Workflows filed in this folder show here." }))
		const meta = (w: WorkflowSummary) => {
			const last = w.lastRun === null ? "Never ran" : `Ran ${since(w.lastRun.startedAt, h.props.now)}`
			return `${w.steps} steps · ${last}`
		}
		return VirtualList(h, {
			key: folder ?? "all",
			props: { keys: rows.map((w) => w.id), itemSize: ROW, initialCount: 16 },
			view: (vl) =>
				vl.list(h.scroll.style(s.screen).contentContainerStyle(s.content)).children(
					vl.items.map((index) => {
						const w = rows[index]!
						return vl.item({ element: h.view.key(w.id), index }).children(
							Row(h, {
								title: w.title,
								meta: meta(w),
								problem: w.failing > 0 ? `${w.failing} failed ${w.failing === 1 ? "run" : "runs"}` : undefined,
								end: Badge(h, { label: statusLabel[w.status], tone: tone(w), size: "sm" }),
								onPress: WorkflowListMessage.PressedWorkflow({ id: w.id }),
								testID: `workflow-row-${w.id}`,
							}),
						)
					}),
				),
		})
	},
})
