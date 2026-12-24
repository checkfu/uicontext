import { Query } from "effect/ui"
import { Schema } from "effect"
import { Property } from "../../../domain/Record.ts"
import { FieldsTag, RecordsTag, TableName } from "../domain/Base.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Base } from "../services/Base.ts"
import { Reads } from "../../shared/Reload.ts"

/** One table's fields. Relation choices come from the linked records, so a record write refreshes them. */
export class ListFields extends Query.Service<ListFields>()("tables/ListFields", {
	args: { table: TableName },
	success: Schema.Array(Property),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, FieldsTag, RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table }) => base.fields(table)))
}
