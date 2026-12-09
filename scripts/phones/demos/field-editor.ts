import { FieldEditor } from "../../../src/native/FieldEditor.ts"
import { fields, scene } from "../demo.ts"

export default scene((h) => FieldEditor(h, { props: { open: true, field: fields[0]!, fields, can: ["delete"] } }))
