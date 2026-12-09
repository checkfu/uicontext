import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { WorkspaceMap } from "../../../../WorkspaceMap.ts"
import { GetMap } from "../../queries/Workspace.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR, WorkflowRoute, workflowHref } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"
import { mapKinds, mapTarget, type WorkspaceMapData } from "../../workspaceMap.ts"

// `/map`: how the workspace connects. Forms that start workflows on the left, workflows in the
// middle, the sheets and apps they read and write on the right. Every line is read from a
// workflow's steps, so the map is the workspace as it runs, not a drawing to keep up.

export const MapPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })
type MapPageMessage = typeof MapPageMessage.Type

const hrefOf = (id: string) => {
	const target = mapTarget(id)
	return target._tag === "Workflow" ? workflowHref(target.id) : WorkflowRoute.print(target._tag === "Triggers" ? WorkflowRoute.Triggers() : WorkflowRoute.Connections())
}

/** The map's parts, each linking where it opens. */
const linked = (data: WorkspaceMapData): WorkspaceMapData => ({
	...data,
	columns: data.columns.map((c) => ({ ...c, items: c.items.map((i) => ({ ...i, href: hrefOf(i.id) })) })),
})

export const MapPageNoDeps = Html.component({
	name: "MapPage",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: MapPageMessage,
	queries: { map: { query: GetMap, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: ($, message: MapPageMessage) => MapPageMessage.match(message, { ClickedRetry: () => $.run(ReloadWorkflows.make()) }),
	view: (h) => h.div.attrs(sx(frame.page)).children(
		PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Map" }] }),
		h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.div.attrs(sx(styles.intro)).children(
				h.h1.attrs(sx(frame.title)).children("Map"),
				h.p.attrs(sx(frame.hint)).children("How your forms, workflows, sheets and apps connect. Each line comes from a workflow’s steps, so this is what runs today."),
			),
			QueryView(h, h.queries.map, {
				label: "Loading the map",
				loading: () => SkeletonList(h, { label: "Loading the map", shape: "rows", count: 4 }),
				isEmpty: (data) => data.columns.every((c) => c.items.length === 0),
				empty: () => EmptyState(h, { title: "Nothing to map yet", hint: "Make a workflow and it appears here, with what it reads and writes.", actions: [h.a.attrs({ href: homeHref() }).children("All workflows")] }),
				copy: { Unreachable: "Couldn’t load the map." },
				retry: MapPageMessage.ClickedRetry(),
				ready: (data) => WorkspaceMap(h, { key: "map", props: { label: "Workspace map", kinds: mapKinds, ...linked(data) } }),
			}),
		)),
	),
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1240, marginInline: "auto", display: "grid", gap: space.xl, padding: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { display: "grid", gap: space.xs },
})

export const MapPage = MapPageNoDeps.pipe(Component.provide(GetMap.layer.pipe(Layer.provide(WorkflowsLive))))
