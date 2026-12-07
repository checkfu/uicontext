import { Command } from "effect/ui"
import { Schema } from "effect"
import { Item, Value } from "../../../domain/Record.ts"
import { RecordNotFound, RecordRefused, RecordsTag, TableName } from "../domain/Base.ts"
import { Base } from "../services/Base.ts"

// The writes the phone's screens make, over the same `Base` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

/** One field of one record: the record screen's edits. */
export class EditRecord extends Command.Service<EditRecord>()("tables/native/EditRecord", {
	args: { table: TableName, id: Schema.String, key: Schema.String, value: Value },
	success: Item,
	error: Schema.Union([RecordRefused, RecordNotFound]),
	mode: "queue",
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, id, key, value }) => base.update(table, { id, key, value })))
}

/** A new record in a table, titled for the person to rename. */
export class CreateRecord extends Command.Service<CreateRecord>()("tables/native/CreateRecord", {
	args: { table: TableName, title: Schema.String },
	success: Item,
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, title }) => base.create(table, { title, values: {} })))
}
