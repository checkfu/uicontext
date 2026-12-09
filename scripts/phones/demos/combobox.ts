import type { ComboboxOption } from "../../../src/Picker.core.ts"
import { Combobox } from "../../../src/native/Picker.ts"
import { padded, press } from "../demo.ts"

const status = (value: string, label: string, progress: number): ComboboxOption => ({ value, label, glyph: { _tag: "Ring", color: "#5e6ad2", progress, label } })

export default padded((h) => Combobox(h, { props: { name: "Status", options: [status("todo", "Todo", 0), status("doing", "In progress", 0.5), status("done", "Done", 1)], selected: "todo", empty: status("none", "No status", 0) } }), press("Status: Todo"))
