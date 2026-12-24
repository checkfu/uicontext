import { Query } from "effect/ui"
import { Schema } from "effect"
import { Item } from "../../../domain/Record.ts"
import { RecordsTag, TableName } from "../domain/Base.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Base } from "../services/Base.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every record of one table. Views filter, sort and group it on the client. */
export class ListRecords extends Query.Service<ListRecords>()("tables/ListRecords", {
	args: { table: TableName },
	success: Schema.Array(Item),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table }) => base.records(table)))
}
