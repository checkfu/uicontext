import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { AuditLog, auditToCsv } from "../../../../Audit.ts"
import { only } from "../../../../Emit.ts"
import { InlineNotice } from "../../../../InlineNotice.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { AuditSearch } from "../../domain/AuditLog.ts"
import { ListAudit } from "../../queries/Workspace.ts"
import { homeHref, SIDEBAR } from "../../routes.ts"
import { Workflows, WorkflowsLive } from "../../services/Workflows.ts"
import { Reload } from "../../../shared/Reload.ts"
import { Unreachable } from "../../../shared/sample.ts"

// `/audit`: who changed what in the workspace, newest first: publishing, turning workflows on and
// off, pausing everything, connecting accounts, deleting runs. Filter by person or kind, search, and
// download what matches as CSV. It never carries a trigger's data. The service filters and answers a
// page at a time, so the log can be any length.

export const AuditPageMessage = UiSchema.TaggedEnum({
	PickedFilters: { selected: Schema.Record(Schema.String, Schema.String) },
	TypedQuery: { query: Schema.String },
	RequestedMore: {},
	ClickedExport: {},
	Exported: {},
	FailedExport: {},
	ClickedRetry: {},
})
type AuditPageMessage = typeof AuditPageMessage.Type

const AuditPageModel = Schema.Struct({ selected: Schema.Record(Schema.String, Schema.String), query: Schema.String, exporting: Schema.Literals(["no", "busy", "failed"]) })

/** Downloads every entry the search matches as CSV, not only the pages loaded. */
export class ExportAudit extends Command.Service<ExportAudit>()("automation-builder/ExportAudit", {
	args: AuditSearch.fields,
	error: Unreachable,
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => (search) => workflows.auditExport(search).pipe(
		Effect.flatMap((entries) => HtmlFiles.download(new File([auditToCsv(entries)], "audit-log.csv", { type: "text/csv" }))),
	)))
}

/** What the server is asked for: the model's choices and words. */
const searchOf = ({ selected, query }: typeof AuditPageModel.Type): AuditSearch => ({ who: selected.who ?? "", kind: selected.kind ?? "", query: query.trim() })

export const AuditPageNoDeps = Html.component({
	name: "AuditPage",
	props: Schema.Struct({}),
	model: AuditPageModel,
	message: AuditPageMessage,
	reads: { locale: localeSource },
	queries: { audit: { query: ListAudit, debounce: "200 millis", args: ({ model }) => searchOf(model) } },
	restore: (model) => ({ ...model, exporting: "no" as const }),
}).make({
	init: () => ({ selected: {}, query: "", exporting: "no" }),
	update: ($, message: AuditPageMessage) => {
		switch (message._tag) {
			case "PickedFilters": return $.evolve({ selected: () => message.selected })
			case "TypedQuery": return $.evolve({ query: () => message.query })
			case "RequestedMore": return $.loadMore("audit")
			case "ClickedExport": return $.evolve({ exporting: "busy" }).run(ExportAudit.make(searchOf($.model)).pipe(Command.match({
				onSuccess: () => AuditPageMessage.Exported(),
				onFailure: () => AuditPageMessage.FailedExport(),
			})))
			case "Exported": return $.evolve({ exporting: "no" })
			case "FailedExport": return $.evolve({ exporting: "failed" })
			case "ClickedRetry": return $.run(Reload.make())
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
				ready: ({ items, pages: [first], more }, { refreshing }) => [
					model.exporting === "failed" && InlineNotice(h, { tone: "danger", text: "Couldn’t export the log. Try again." }),
					AuditLog(h, {
						key: "audit",
						props: {
							agentId: "workflow-audit", label: "Audit log", entries: items, filters: first?.filters, selected: model.selected, query: model.query,
							search: { placeholder: "Search who, what or which workflow" }, exportFormats: ["csv"], exporting: model.exporting === "busy",
							total: first?.total, hasMore: more._tag !== "End", loadingMore: more._tag === "Loading",
							// clearing a search that matched nothing leaves no rows until the log is back
							emptyTitle: refreshing ? "Loading the audit log" : "Nothing recorded yet",
							locale: localeOf(h, undefined) ?? "en-US",
						},
						onEmit: only({
							RequestedFilters: ({ selected }) => AuditPageMessage.PickedFilters({ selected }),
							RequestedQuery: ({ query }) => AuditPageMessage.TypedQuery({ query }),
							RequestedMore: () => AuditPageMessage.RequestedMore(),
							RequestedExport: () => AuditPageMessage.ClickedExport(),
						}),
					}),
					more._tag === "Failed" && InlineNotice(h, { tone: "danger", text: "Couldn’t load older entries. Try again." }),
				],
			}),
		)),
	),
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1040, marginInline: "auto", display: "grid", gap: space.xl, padding: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { display: "grid", gap: space.xs },
})

export const AuditPage = AuditPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListAudit.layer, ExportAudit.layer).pipe(Layer.provide(WorkflowsLive))))
