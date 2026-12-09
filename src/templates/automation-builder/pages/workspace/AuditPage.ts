import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { AuditLog, type AuditEntry, type AuditFilter, auditToCsv, filterAudit } from "../../../../Audit.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { ListAudit } from "../../queries/Workspace.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"

// `/audit`: who changed what in the workspace, newest first: publishing, turning workflows on and
// off, pausing everything, connecting accounts, deleting runs. Filter by person or kind, search, and
// download what matches as CSV. It never carries a trigger's data.

export const AuditPageMessage = UiSchema.TaggedEnum({
	PickedFilters: { selected: Schema.Record(Schema.String, Schema.String) },
	TypedQuery: { query: Schema.String },
	ClickedExport: {},
	ClickedRetry: {},
})
type AuditPageMessage = typeof AuditPageMessage.Type

const AuditPageModel = Schema.Struct({ selected: Schema.Record(Schema.String, Schema.String), query: Schema.String })

const kinds = [
	{ value: "workflow", label: "Workflows" },
	{ value: "workspace", label: "Workspace" },
	{ value: "connection", label: "Connections" },
	{ value: "run", label: "Runs" },
	{ value: "member", label: "Members" },
	{ value: "memory", label: "Agent notes" },
	{ value: "knowledge", label: "Knowledge" },
	{ value: "clients", label: "AI clients" },
]

/** A filter per person who appears in the log, and one per kind of change. */
const filtersOf = (entries: ReadonlyArray<AuditEntry>): ReadonlyArray<AuditFilter> => {
	const people = [...new Map(entries.map((e) => [e.actor.id, e.actor.name])).entries()].map(([value, label]) => ({ value, label }))
	return [
		{ id: "who", label: "Person", field: "actor", options: people },
		{ id: "kind", label: "Kind", field: "kind", options: kinds.filter((k) => entries.some((e) => e.kind === k.value)) },
	]
}

export const AuditPageNoDeps = Html.component({
	name: "AuditPage",
	props: Schema.Struct({}),
	model: AuditPageModel,
	message: AuditPageMessage,
	reads: { locale: localeSource },
	queries: { audit: { query: ListAudit, args: () => ({}) } },
}).make({
	init: () => ({ selected: {}, query: "" }),
	update: ($, message: AuditPageMessage) => {
		switch (message._tag) {
			case "PickedFilters": return $.evolve({ selected: () => message.selected })
			case "TypedQuery": return $.evolve({ query: () => message.query })
			case "ClickedExport": {
				if (!AsyncResult.isSuccess($.queries.audit)) return $.model
				const all = $.queries.audit.value
				return $.run(DownloadAudit.make({ text: auditToCsv(filterAudit(all, filtersOf(all), $.model.selected, $.model.query)) }))
			}
			case "ClickedRetry": return $.run(ReloadWorkflows.make())
		}
	},
	view: (h, model) => h.div.attrs(sx(frame.page)).children(
		PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Audit log" }] }),
		h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.div.attrs(sx(styles.intro)).children(
				h.h1.attrs(sx(frame.title)).children("Audit log"),
				h.p.attrs(sx(frame.hint)).children("Who changed what in the workspace. It never shows the data runs carry."),
			),
			QueryView(h, h.queries.audit, {
				label: "Loading the audit log",
				fill: true,
				loading: () => SkeletonList(h, { label: "Loading the audit log", shape: "rows", count: 6 }),
				copy: { Unreachable: "Couldn’t load the audit log." },
				retry: AuditPageMessage.ClickedRetry(),
				ready: (all) => {
					const filters = filtersOf(all)
					const shown = filterAudit(all, filters, model.selected, model.query)
					return AuditLog(h, {
						key: "audit",
						props: {
							agentId: "workflow-audit", label: "Audit log", entries: shown, filters, selected: model.selected, query: model.query,
							search: { placeholder: "Search who, what or which workflow" }, exportFormats: ["csv"], total: shown.length,
							emptyTitle: all.length === 0 ? "Nothing recorded yet" : "Nothing matches", ...(all.length === 0 ? {} : { emptyHint: "Try another person, kind or word." }),
							locale: localeOf(h, undefined) ?? "en-US",
						},
						onEmit: only({
							RequestedFilters: ({ selected }) => AuditPageMessage.PickedFilters({ selected }),
							RequestedQuery: ({ query }) => AuditPageMessage.TypedQuery({ query }),
							RequestedExport: () => AuditPageMessage.ClickedExport(),
						}),
					})
				},
			}),
		)),
	),
})

/** Hands what the log shows to the browser as a CSV file. */
const DownloadAudit = Command.make("automation-builder/DownloadAudit", { args: { text: Schema.String } }, ({ text }) =>
	HtmlFiles.download(new File([text], "audit-log.csv", { type: "text/csv" })).pipe(Effect.as(Component.noop)))

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1040, marginInline: "auto", display: "grid", gap: space.xl, padding: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { display: "grid", gap: space.xs },
})

export const AuditPage = AuditPageNoDeps.pipe(Component.provide(ListAudit.layer.pipe(Layer.provide(WorkflowsLive))))
