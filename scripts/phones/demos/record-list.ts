import { RecordList } from "../../../src/native/RecordList.ts"
import { fields, issues, scene } from "../demo.ts"

export default scene((h) => RecordList(h, { props: { label: "Issues", records: issues, fields, view: { groupBy: "status" }, create: "New issue" } }))
