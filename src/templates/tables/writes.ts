import { Command } from "effect/ui"
import { Schema } from "effect"
import { Item, Value } from "../../domain/Record.ts"
import { RecordNotFound, RecordRefused, RecordsTag, TableName } from "./domain/Base.ts"
import { Base } from "./services/Base.ts"

// The writes both hosts make, over the template's service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

/** One field of one record: the record screen's edits. */
export class EditRecord extends Command.Service<EditRecord>()("tables/EditRecord", {
	args: { table: TableName, id: Schema.String, key: Schema.String, value: Value },
	success: Item,
	error: Schema.Union([RecordRefused, RecordNotFound]),
	mode: "queue",
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, id, key, value }) => base.update(table, { id, key, value })))
}

/** A new record in a table, with its title and any values it starts with. */
export class CreateRecord extends Command.Service<CreateRecord>()("tables/CreateRecord", {
	args: { table: TableName, title: Schema.String, values: Schema.Record(Schema.String, Value) },
	success: Item,
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, title, values }) => base.create(table, { title, values })))
}

/** A form's response as the record it creates: its title, and every other answer as a value. */
export const responseRecord = (table: TableName, values: Readonly<Record<string, Value>>) => {
	const { title, ...rest } = values
	return { table, title: typeof title === "string" ? title : "", values: rest }
}

/** Records gone from a table, one or several. */
export class RemoveRecords extends Command.Service<RemoveRecords>()("tables/RemoveRecords", {
	args: { table: TableName, ids: Schema.Array(Schema.String) },
	success: Schema.Void,
	invalidates: () => [RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ table, ids }) => base.remove(table, ids)))
}
