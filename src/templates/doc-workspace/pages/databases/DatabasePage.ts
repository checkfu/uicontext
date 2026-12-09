import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { Database, DatabaseLoading } from "../../components/DatabaseLazy.ts"
import { Automations } from "../../components/Automations.ts"
import { fieldsOf, schemaOf } from "../../domain/Doc.ts"
import { GetDatabase } from "../../queries/GetDatabase.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { homeHref, pageHref, SIDEBAR } from "../../routes.ts"
import { DocsLive } from "../../services/Docs.ts"
import { AddRecord, EditCollection, EditRecord, FillAi, GenerateRow, ImportRows, SetRowDefault, SetProperty, SubmitForm } from "../../writes.ts"

// `/databases/:id`: a database on a page of its own, from an inline database's Open. The same views,
// toolbar and records as in its page, with the room to see them; the trail leads back to that page.

const DatabasePageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1200, marginInline: "auto", paddingBlock: space.lg, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
})

export const DatabasePageNoDeps = Html.component({
	name: "DocDatabase",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: DatabasePageMessage,
	queries: { database: { query: GetDatabase, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadDocs.make()) },
	view: (h) => {
		const loaded = AsyncResult.isSuccess(h.queries.database) ? h.queries.database.value : null
		const title = loaded?.collection.title ?? "Database"
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, {
				sidebarId: SIDEBAR,
				trail: [
					loaded?.page == null ? { label: "Home", href: homeHref() } : { label: `${loaded.page.icon ?? ""} ${loaded.page.title || "Untitled"}`.trim(), href: pageHref(loaded.page.id) },
					{ label: title },
				],
			}),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, h.queries.database, {
					label: "Loading the database",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading the database", shape: "rows", count: 6 }),
					copy: { Unreachable: "Couldn’t load this database.", PageNotFound: "This database no longer exists." },
					retry: DatabasePageMessage.ClickedRetry(),
					ready: (detail) => h.div.children(
						Database(h, {
							key: detail.id,
							props: { block: detail.id, collection: detail.id, found: detail.collection, now: h.props.now, full: true },
							// the frame, tabs and rows hold the view's place while its code loads, so Automations stays put
							fallback: () => DatabaseLoading(h, { block: detail.id, found: detail.collection, now: h.props.now, full: true }),
						}),
						Automations(h, {
							key: `automations:${detail.id}`,
							props: { collection: detail.id, automations: detail.collection.automations ?? [], fields: fieldsOf(detail.collection), noun: schemaOf(detail.collection).title.toLowerCase() },
						}),
					),
				}),
			)),
		)
	},
})

/** The page with its query and writes. */
export const DatabasePage = DatabasePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetDatabase.layer, EditCollection.layer, AddRecord.layer, EditRecord.layer, SetProperty.layer, FillAi.layer, GenerateRow.layer, ImportRows.layer, SetRowDefault.layer, SubmitForm.layer).pipe(Layer.provide(DocsLive)),
))
