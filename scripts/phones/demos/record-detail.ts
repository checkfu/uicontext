import { Detail } from "../../../src/native/Detail.ts"
import { fields, scene } from "../demo.ts"

export default scene((h) => Detail(h, {
	props: { record: { id: "t1", title: "Fix the login loop", values: { status: "todo", labels: ["bug"], points: 3, urgent: false } }, fields, position: { index: 2, count: 40, previous: "t0", next: "t2" } },
	slots: { body: h.text.children("Users get sent back to sign in.") },
}))
