import { Skeleton, SkeletonGroup, SkeletonList } from "../../../src/native/Skeleton.ts"
import { screen } from "../demo.ts"

export default screen(
	(h) => SkeletonGroup(h, { label: "Loading issues" }).children(Skeleton(h, { shape: "circle" }), Skeleton(h, { text: "base", lines: 3 })),
	(h) => SkeletonList(h, { label: "Loading members", shape: "rows", count: 3 }),
)
