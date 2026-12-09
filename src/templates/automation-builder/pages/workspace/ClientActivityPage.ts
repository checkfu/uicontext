import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { AuditLog, type AuditEntry, type AuditFilter, auditToCsv, filterAudit } from "../../../../Audit.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { ListClientActivity } from "../../queries/Clients.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { clientsHref, SIDEBAR } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"

// `/ai-activity`: what AI clients did for you, call by call: the client, what it did and to which
// workflow, how it ended and why, and how long it took. Filter by client, kind or outcome; download
// what matches as CSV.

export const ClientActivityPageMessage = UiSchema.TaggedEnum({
	PickedFilters: { selected: Schema.Record(Schema.String, Schema.String) },
	TypedQuery: { query: Schema.String },
	ClickedExport: {},
	ClickedRetry: {},
})

/** The kinds of call, in the order a person thinks of them. */
export const callKinds = [
	{ value: "read", label: "Reads" },
	{ value: "run", label: "Runs" },
	{ value: "edit", label: "Edits" },
	{ value: "publish", label: "Publishing" },
]

/** A filter per client in the log, one per kind of call, and one per outcome. */
export const clientActivityFilters = (entries: ReadonlyArray<AuditEntry>): ReadonlyArray<AuditFilter> => [
	{ id: "client", label: "Client", field: "actor", options: [...new Map(entries.map((e) => [e.actor.id, e.actor.name])).entries()].map(([value, label]) => ({ value, label })) },
	{ id: "kind", label: "Kind", field: "kind", options: callKinds.filter((k) => entries.some((e) => e.kind === k.value)) },
	{
		id: "outcome", label: "Outcome", field: "status",
		options: [{ value: "succeeded", label: "Done" }, { value: "waiting", label: "Waiting for you" }, { value: "refused", label: "Refused" }, { value: "failed", label: "Failed" }]
			.filter((o) => entries.some((e) => e.result.status === o.value)),
	},
]

const DownloadActivity = Command.make("automation-builder/DownloadClientActivity", { args: { text: Schema.String } }, ({ text }) =>
	HtmlFiles.download(new File([text], "ai-activity.csv", { type: "text/csv" })).pipe(Effect.as(Component.noop)))

export const ClientActivityPageNoDeps = Html.component({
	name: "ClientActivityPage",
	props: Schema.Struct({}),
	model: Schema.Struct({ selected: Schema.Record(Schema.String, Schema.String), query: Schema.String }),
	message: ClientActivityPageMessage,
	reads: { locale: localeSource },
	queries: { activity: { query: ListClientActivity, args: () => ({}) } },
}).make({
	init: () => ({ selected: {}, query: "" }),
	update: {
		PickedFilters: ($, { selected }) => $.evolve({ selected: () => selected }),
		TypedQuery: ($, { query }) => $.evolve({ query: () => query }),
		ClickedExport: ($) => {
			if (!AsyncResult.isSuccess($.queries.activity)) return $.model
			const all = $.queries.activity.value
			return $.run(DownloadActivity.make({ text: auditToCsv(filterAudit(all, clientActivityFilters(all), $.model.selected, $.model.query)) }))
		},
		ClickedRetry: ($) => $.run(ReloadWorkflows.make()),
	},
	view: (h, model) => h.div.attrs(sx(frame.page)).children(
		PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "AI clients", href: clientsHref() }, { label: "Activity" }] }),
		h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.div.attrs(sx(styles.intro)).children(
				h.h1.attrs(sx(frame.title)).children("AI activity"),
				h.p.attrs(sx(frame.hint)).children("Every call an AI client made for you, and how it ended. It never shows the data runs carry."),
			),
			QueryView(h, h.queries.activity, {
				label: "Loading AI activity",
				fill: true,
				loading: () => SkeletonList(h, { label: "Loading AI activity", shape: "rows", count: 6 }),
				copy: { Unreachable: "Couldn’t load AI activity." },
				retry: ClientActivityPageMessage.ClickedRetry(),
				ready: (all) => {
					const filters = clientActivityFilters(all)
					const shown = filterAudit(all, filters, model.selected, model.query)
					return AuditLog(h, {
						key: "activity",
						props: {
							agentId: "workflow-ai-activity", label: "AI activity", entries: shown, filters, selected: model.selected, query: model.query,
							search: { placeholder: "Search client, call or workflow" }, exportFormats: ["csv"], total: shown.length,
							emptyTitle: all.length === 0 ? "No calls yet" : "Nothing matches",
							...(all.length === 0 ? { emptyHint: "Calls show here once you grant a client access." } : { emptyHint: "Try another client, kind or outcome." }),
							locale: localeOf(h, undefined) ?? "en-US",
						},
						onEmit: only({
							RequestedFilters: ({ selected }) => ClientActivityPageMessage.PickedFilters({ selected }),
							RequestedQuery: ({ query }) => ClientActivityPageMessage.TypedQuery({ query }),
							RequestedExport: () => ClientActivityPageMessage.ClickedExport(),
						}),
					})
				},
			}),
		)),
	),
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1040, marginInline: "auto", display: "grid", gap: space.xl, padding: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { display: "grid", gap: space.xs },
})

export const ClientActivityPage = ClientActivityPageNoDeps.pipe(Component.provide(ListClientActivity.layer.pipe(Layer.provide(WorkflowsLive))))
