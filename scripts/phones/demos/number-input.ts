import { NumberInput } from "../../../src/native/NumberInput.ts"
import { screen } from "../demo.ts"

export default screen((h, s) => NumberInput(h, { label: "Seats", value: s.get<number | null>("seats", 2), min: 1, max: 10, onChange: s.set("seats") }))
