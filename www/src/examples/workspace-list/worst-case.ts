import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type WorkspaceGroup, type WorkspaceRow, WorkspaceList } from "../../../../src/WorkspaceList.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space } from "../../../../src/tokens.stylex.ts"
import { longTitle } from "../_shared/worst-data.ts"

const styles = stylex.create({ side: { inlineSize: "min(100%, 18rem)", padding: space.sm, borderRadius: corner.card, backgroundColor: color.raised, borderWidth: 1, borderStyle: "solid", borderColor: color.line } })

// a long title and branch, a branch with nowhere to break, Chinese and Arabic, huge change counts, no
// counts or age at all, a long repository name, an empty group, a collapsed archive, and fifty rows
const many: ReadonlyArray<WorkspaceRow> = Array.from({ length: 50 }, (_, i) => ({
	id: `fix-${i}`, title: `Fix flaky test ${i + 1}`, branch: `maya/flaky-${i + 1}`, href: `#fix-${i}`,
	status: (["running", "checks", "ready", "idle", "stopped"] as const)[i % 5]!, additions: i, deletions: 0, age: `${i + 1}d`,
}))

const groups: ReadonlyArray<WorkspaceGroup> = [
	{
		id: "long", name: "northwind-industries-holdings/customer-escalations-billing-operations-service", workspaces: [
			{ id: "long", title: longTitle, branch: "aleksandra.wisniewska-kowalczyk/invoice-pdf-legal-entity-registration-number", href: "#long", status: "waiting",
				activity: "Needs you · Run a database migration that rewrites 1,284,000 invoice rows", unread: true, additions: 128_456, deletions: 99_999, age: "now" },
			{ id: "unbroken", title: "Benachrichtigungseinstellungenüberprüfung", branch: "feature/BenachrichtigungseinstellungenÜberprüfungUndAktualisierung", href: "#unbroken", status: "conflicts", activity: "Conflicts with main in 1,284 files", additions: 1, deletions: 1, age: "11mo" },
			{ id: "cjk", title: "請求書の会社名が切れる問題を修正", branch: "xiuying/请求书", href: "#cjk", status: "failed", activity: "单元测试失败", age: "2h" },
			{ id: "rtl", title: "إصلاح اسم الشركة في الفاتورة", branch: "nour/invoice-name", href: "#rtl", status: "ready", activity: "جاهز للدمج #509" },
			{ id: "bare", title: "x", branch: "x", href: "#bare", status: "setup" },
		],
	},
	{ id: "empty", name: "acme/empty", workspaces: [] },
	{ id: "many", name: "acme/web", workspaces: many },
	{ id: "archive", name: "Archive", readOnly: true, collapsed: true, workspaces: [
		{ id: "old", title: "Old migration", branch: "maya/old", href: "#old", status: "merged", age: "3y" },
	] },
]

export const WorkspaceListWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.side)).children(
		WorkspaceList(h, { props: { label: "Workspaces", groups, current: "long", can: ["done", "archive"], newShortcut: "n", agentId: "workspace-list-worst" } }),
	)

export const example = { title: "Worst case" }
