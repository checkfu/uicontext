import { Query } from "effect/ui"
import { Schema } from "effect"
import { RecordDetail, RecordNotFound, RecordsTag, TableName } from "../domain/Base.ts"
import { Base } from "../services/Base.ts"
import { Reads } from "../../shared/Reload.ts"

/** One record with the records it links to, for its page. */
export class GetRecord extends Query.Service<GetRecord>()("tables/GetRecord", {
	args: { table: TableName, id: Schema.String },
	success: RecordDetail,
	error: RecordNotFound,
	staleTime: "30 seconds",
	tags: [Reads, RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, id }) => base.record(table, id)))
}
