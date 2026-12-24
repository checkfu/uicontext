import { Query } from "effect/ui"
import { Schema } from "effect"
import { SavedView } from "../../../domain/Record.ts"
import { TableName, ViewsTag } from "../domain/Base.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Base } from "../services/Base.ts"
import { Reads } from "../../shared/Reload.ts"

/** One table's saved views, in sidebar order. */
export class ListViews extends Query.Service<ListViews>()("tables/ListViews", {
	args: { table: TableName },
	success: Schema.Array(SavedView),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ViewsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table }) => base.views(table)))
}
