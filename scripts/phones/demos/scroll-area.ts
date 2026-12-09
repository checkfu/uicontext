import { ScrollArea } from "../../../src/native/ScrollArea.ts"
import { rows, screen } from "../demo.ts"

export default screen((h) => ScrollArea(h, { label: "Members", children: h.view.children(...rows(h, "Ana Lima", "Bo Chen", "Cy Park", "Di Okafor", "Eli Ross", "Fay Wu")) }))
