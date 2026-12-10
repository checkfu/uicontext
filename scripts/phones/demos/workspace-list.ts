import { arrangeWorkspaces, defaultWorkspaceDisplay, dueToArchive, statusGroupName, type WorkspaceDisplay } from "../../../src/WorkspaceList.core.ts"
import { WorkspaceDisplayMenu, WorkspaceList } from "../../../src/native/WorkspaceList.ts"
import { sampleNow, sampleWorkspaces } from "../../../www/src/examples/_shared/workspaces.ts"
import { only } from "../../../src/Emit.ts"
import { padded } from "../demo.ts"

export default padded((h, s) => {
	const display = s.get<WorkspaceDisplay>("display", { ...defaultWorkspaceDisplay, foldWorking: true })
	const done = s.get<ReadonlyArray<string>>("done", [])
	const collapsed = s.get<ReadonlyArray<string>>("collapsed", [])
	// Select on a long press starts picking; picking the last one off stops it
	const picked = s.get<ReadonlyArray<string>>("picked", [])
	const gone = new Set([...done, ...dueToArchive(sampleWorkspaces, display.archiveAfter, sampleNow)])
	const groups = arrangeWorkspaces(sampleWorkspaces.filter((w) => !gone.has(w.id)), display, { statusName: statusGroupName, allName: "Workspaces", collapsed: new Set(collapsed) })
	return h.view.children(
		h.view.style({ flexDirection: "row", justifyContent: "flex-end" }).children(WorkspaceDisplayMenu(h, { key: "display", display, onChange: s.set("display") })),
		WorkspaceList(h, {
			key: "list",
			props: { label: "Workspaces", groups, current: "audit", can: ["select", "done", "archive"], display, ...(picked.length > 0 ? { selected: picked } : {}) },
			onEmit: only({
				RequestedDone: ({ workspace }) => s.to("done", [...done, workspace]),
				RequestedArchive: ({ workspace }) => s.to("done", [...done, workspace]),
				RequestedPick: ({ workspace, picked: on }) => s.to("picked", on ? [...picked, workspace] : picked.filter((id) => id !== workspace)),
				RequestedToggleGroup: ({ group, collapsed: fold }) => s.set("collapsed")(fold ? [...collapsed, group] : collapsed.filter((g) => g !== group)),
			}),
		}),
	)
})
