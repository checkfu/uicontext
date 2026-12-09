import type { GalleryProps } from "../../../src/Gallery.core.ts"
import { Gallery } from "../../../src/native/Gallery.ts"
import { scene } from "../demo.ts"

const projects: GalleryProps = {
	label: "Projects",
	records: [
		{ id: "r1", title: "Atlas", prefix: "PRJ-1", values: { cover: "/atlas.jpg", status: "live", budget: 12000 } },
		{ id: "r2", title: "Beacon", prefix: "PRJ-2", values: { status: "draft", budget: 4800 } },
		{ id: "r3", title: "Comet", prefix: "PRJ-3", values: { cover: "/comet.jpg", status: "live", budget: 300 } },
		{ id: "r4", title: "Delta", prefix: "PRJ-4", values: { cover: "/delta.jpg", status: "draft", budget: 950 } },
	],
	fields: [
		{ key: "cover", label: "Cover", kind: "attachment" },
		{ key: "status", label: "Status", kind: "select", options: [{ value: "live", label: "Live" }, { value: "draft", label: "Draft" }] },
		{ key: "budget", label: "Budget", kind: "number" },
	],
	view: { cover: "cover" },
	create: "New project",
}

export default scene((h) => Gallery(h, { props: projects }))
