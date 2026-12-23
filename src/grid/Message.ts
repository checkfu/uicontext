import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Value } from "../domain/Record.ts"

// The Data Grid's messages, in a file of their own so the key rules and the views under src/grid/
// import them without a cycle. DataGrid.ts exports them again from where apps, templates and tests
// import them.

export const DataGridMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	FocusedCell: { item: Schema.String, key: Schema.String },
	PressedCell: { item: Schema.String, key: Schema.String, shift: Schema.optional(Schema.Boolean) },
	ClickedCell: { item: Schema.String, key: Schema.String, shift: Schema.optional(Schema.Boolean) },
	EnteredCell: { item: Schema.String, key: Schema.String },
	ReleasedPointer: {},
	DoubleClickedCell: { item: Schema.String, key: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean, mod: Schema.Boolean },
	ClickedSelect: { item: Schema.String, shift: Schema.Boolean },
	ClickedSelectAll: {},
	RequestedSelection: { items: Schema.Array(Schema.String) },
	ClickedClearSelection: {},
	ClickedAction: { action: Schema.String },
	ActivatedRow: { item: Schema.String },
	ClickedHeader: { key: Schema.String, shift: Schema.optional(Schema.Boolean) },
	ClickedSort: { key: Schema.String, direction: Schema.NullOr(Schema.Literals(["asc", "desc"])) },
	ClickedCellAction: { item: Schema.String, key: Schema.String, action: Schema.String },
	CommittedEdit: { item: Schema.String, key: Schema.String, value: Value },
	UpdatedDraft: { text: Schema.String },
	SubmittedDraft: {},
	PressedEditorKey: { key: Schema.String, shift: Schema.Boolean },
	BlurredEditor: {},
	/** a key pressed on New row while the row it asked for is not here yet */
	HeldCreateKey: { key: Schema.String },
	/** focus left New row: nothing more is held for its row */
	LeftCreate: {},
	RequestedCloseEditor: {},
	PickedEditorOption: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
	RequestedEditorQuery: { query: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
	ClickedCreate: { group: Schema.optional(Schema.String) },
	ToggledGroup: { group: Schema.String },
	PastedText: { text: Schema.String },
	PressedResize: { key: Schema.String, x: Schema.Number },
	ClickedAddColumn: {},
	ToggledColumnMenu: { key: Schema.String, open: Schema.Boolean },
	ToggledCalcMenu: { key: Schema.String, open: Schema.Boolean },
	PickedCalculation: { key: Schema.String, calculation: Schema.NullOr(Schema.String) },
	ClickedColumnAction: { key: Schema.String, action: Schema.String },
	ClickedHideColumn: { key: Schema.String },
	ClickedFreezeColumn: { key: Schema.String },
	StartedColumnDrag: { key: Schema.String },
	EndedColumnDrag: {},
	DroppedColumn: { key: Schema.String, on: Schema.String, after: Schema.Boolean },
	ClickedUndo: {},
	PressedEditorUndo: {},
	ClickedRowNumber: { item: Schema.String },
	CompletedMeasurePointer: { coarse: Schema.Boolean },
	ClickedDismissNotice: {},
	ClickedRedo: {},
	MovedResize: { x: Schema.Number },
	ReleasedResize: {},
	ClickedPeek: { item: Schema.String },
	/** the pointer came onto a row while the peek card is open: it shows that row */
	HoveredRow: { item: Schema.String },
	ClosedPeek: {},
	SteppedPeek: { by: Schema.Literals([1, -1]) },
	OpenedPeekRecord: {},
	RefusedEdits: { requests: Schema.Array(Schema.String) },
	CompletedFocus: { found: Schema.Boolean, item: Schema.String, key: Schema.String, retry: Schema.Number },
	CompletedWaitForPaint: { item: Schema.String, key: Schema.String, retry: Schema.Number },
	/** the app sorts another way */
	ChangedSort: {},
	/** the first cell of the record `focusRecord` names is in the document, ready to take focus */
	MountedRow: { item: Schema.String },
})
export type DataGridMessage = typeof DataGridMessage.Type
