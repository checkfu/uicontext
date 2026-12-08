import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../../native/Badge.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import type { Tone } from "../../../../variants.ts"
import { since } from "../../../shared/clock.ts"
import { builder, FolderChange, personName, statusLabel, type WorkflowSummary } from "../../domain/Workflow.ts"
import { Share } from "../../../../native/Share.ts"
import { folderChangeOf, folderShareProps } from "../../folderSharing.ts"
import { ShareFolder } from "../../writes.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { ListFolders } from "../../queries/ListFolders.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { WorkflowRoute } from "../../routes.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { Row, styles } from "../parts.ts"

// The workflows on a phone, all of them or one folder's (the drawer picks the folder): each row says
// whether it's on, when it last ran, and how many failed runs wait for someone. A row opens it. A
// folder's first row says who it's shared with, and opens its sharing.

const WorkflowListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedWorkflow: { id: Schema.String },
	ToggledShare: { open: Schema.Boolean },
	RequestedShareChange: { change: FolderChange },
	FailedShare: { reason: Schema.String },
})

const ROW = 72

const tone = (w: WorkflowSummary): Tone => (w.status === "on" ? "success" : w.status === "draft" ? "info" : "neutral")

export const WorkflowList = Native.component({
	name: "WorkflowList",
	props: Schema.Struct({ folder: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ sharing: Schema.Boolean }),
	message: WorkflowListMessage,
	reads: { theme: themeSource },
	queries: {
		workflows: { query: ListWorkflows, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
	},
}).make({
	init: () => ({ sharing: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		ToggledShare: ($, { open }) => $.evolve({ sharing: open }),
		RequestedShareChange: ($, { change }) => ($.props.folder === null ? $.model : $.run(ShareFolder.make({ id: $.props.folder, change }).pipe(Command.match({
			onSuccess: () => Component.noop,
			onFailure: ({ reason }) => WorkflowListMessage.FailedShare({ reason }),
		})))),
		FailedShare: ($, { reason }) => $.send(ToastProvider, showToast({ id: `share:${reason}`, title: reason, variant: "danger" })),
		PressedWorkflow: ($, { id }) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.workflows)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, h.queries.workflows, { label: "Loading workflows", fill: true, retry: WorkflowListMessage.PressedRetry(), ready: () => null }))
		const folder = h.props.folder
		const all = AsyncResult.getOrElse(h.queries.workflows, () => [])
		const rows = folder === null ? all : all.filter((w) => w.folder === folder)
		const shown = folder === null ? undefined : AsyncResult.getOrElse(h.queries.folders, () => []).find((f) => f.id === folder)
		const page = h.props.page
		const sharing = shown === undefined ? null : h.view.children(
			Row(h, {
				title: "Sharing",
				meta: `${personName(shown.owner)} owns it · ${shown.everyone === "editor" ? "Everyone can edit" : "Everyone can view"}${shown.shares.length === 0 ? "" : ` · ${shown.shares.length} more`}`,
				onPress: WorkflowListMessage.ToggledShare({ open: true }),
				testID: "folder-sharing",
			}),
			Share(h, {
				key: `share:${shown.id}`,
				props: { ...folderShareProps(shown, builder.id), layout: "dialog", open: model.sharing },
				onEmit: (event) => {
					if (event._tag === "RequestedClose") return WorkflowListMessage.ToggledShare({ open: false })
					const change = folderChangeOf(event)
					return change === null ? undefined : WorkflowListMessage.RequestedShareChange({ change })
				},
			}),
		)
		if (rows.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), sharing, EmptyState(h, { title: "No workflows here", hint: "Workflows filed in this folder show here." }))
		const meta = (w: WorkflowSummary) => {
			const last = w.lastRun === null ? "Never ran" : `Ran ${since(w.lastRun.startedAt, h.props.now)}`
			return `${w.steps} steps · ${last}`
		}
		const list = VirtualList(h, {
			key: folder ?? "all",
			props: { keys: rows.map((w) => w.id), itemSize: ROW, initialCount: 16 },
			view: (vl) =>
				vl.list(h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page))).children(
					LargeTitle(h, page),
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
		return sharing === null ? list : h.view.style({ flex: 1 }).children(sharing, list)
	},
})
