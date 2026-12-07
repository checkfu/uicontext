import { Schema } from "effect"

// A computer an agent works on, with no host: where its screen comes from, its state, and who drives.

export const ComputerSource = /* @__PURE__ */ Schema.Union([
	/** a live MJPEG stream or the latest frame (a URL, or a blob: or data: URL) */
	Schema.TaggedStruct("Image", { src: Schema.String }),
	/** a recording */
	Schema.TaggedStruct("Video", { src: Schema.String, poster: Schema.optional(Schema.String) }),
	/** an interactive remote view the app serves, for a person in control */
	Schema.TaggedStruct("Frame", { src: Schema.String }),
])
export type ComputerSource = typeof ComputerSource.Type

// The machine's own lifecycle (booting, live, asleep, offline...), not the status of a run: the work it
// does shows elsewhere with RunStatus, while this says whether there's a screen to watch.
export const ComputerState = /* @__PURE__ */ Schema.Literals([
	/** no machine yet */
	"unassigned",
	"booting",
	"live",
	/** on, with nothing running */
	"idle",
	/** stopped to save resources; the last frame shows dimmed */
	"asleep",
	/** busy with its own upkeep (updating, recovering, resetting) */
	"maintenance",
	/** the view lost its connection and is trying again; the last frame shows dimmed */
	"reconnecting",
	/** the view can't reach the machine; the person can try again (`can` "reconnect") */
	"offline",
	"ended",
])
export type ComputerState = typeof ComputerState.Type

export const ComputerControl = /* @__PURE__ */ Schema.Literals([
	/** the agent drives; the person watches */
	"agent",
	/** the agent asks the person to take over */
	"offered",
	/** the person drives; the agent waits */
	"person",
	/** nobody can take control here */
	"none",
])
export type ComputerControl = typeof ComputerControl.Type
