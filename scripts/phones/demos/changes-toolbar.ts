import { type ChangesView, ChangesToolbar } from "../../../src/native/ChangesToolbar.ts"
import { scene } from "../demo.ts"

export default scene((h, s) => h.view.style({ padding: 16 }).children(ChangesToolbar(h, {
	view: s.get("view", "files") as ChangesView, files: 6, commits: 3, additions: 214, deletions: 37, onView: s.set("view"),
})))
