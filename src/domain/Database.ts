import { Schema } from "effect"

// A collection's saved views, with no host: each host lays the records out its own way.

export const DatabaseLayout = Schema.Literals(["table", "board", "gallery", "list", "calendar"])
export type DatabaseLayout = typeof DatabaseLayout.Type

/** A saved view of the collection: its name and how it lays the records out. */
export const DatabaseView = Schema.Struct({ id: Schema.String, label: Schema.String, layout: DatabaseLayout })
export type DatabaseView = typeof DatabaseView.Type
