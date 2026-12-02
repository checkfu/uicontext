// What each component page says about the keyboard, screen readers and agents. Plain sentences about
// using the component, for the page's Accessibility section.

export const accessibility: Readonly<Record<string, ReadonlyArray<string>>> = {
	editor: [
		"The page is one `textbox` with `aria-multiline`; the `/` and `@` menus keep focus in the text and mark the active option with `aria-activedescendant`.",
		"Escape chooses the blocks the caret is in: Up and Down move, Shift extends, Alt+Shift+Up and Down move them, Mod+D duplicates, Backspace deletes and Enter goes back to the text.",
		"Mod+/ opens the block menu, and Escape then Tab reaches the add button and the handle, so every pointer action has a keyboard path.",
		"Each comment bubble names how many comments it holds and the text they're about.",
	],
	"page-tree": [
		"Each section is a WAI-ARIA tree and one Tab stop: Up and Down move, Right opens or moves in, Left closes or moves out, Home and End jump, and typing jumps to a title.",
		"F2 renames in place (Enter keeps it, Escape cancels) and Shift+F10 opens a row's menu. Alt with the arrow keys moves a page, and focus follows it.",
		"Drops show a line before or after a row, or highlight the row for inside, and every drag has a keyboard twin.",
	],
	breadcrumbs: [
		"A `nav` landmark named Breadcrumb holding an ordered list; the page itself is `aria-current=\"page\"`.",
		"Folded steps sit in a menu button that names how many it holds.",
	],
	"page-title": [
		"The title is a labelled text field; Enter or Down at its end moves into the page's body.",
		"Add icon and Add cover show on hover and on keyboard focus. The icon and cover pickers are popovers that close with Escape.",
		"A database page's properties are a description list of names and values.",
	],
	"inline-database": [
		"The views are tabs: one Tab stop, the arrow keys move between them and show each.",
		"The title is a button that turns into a field; Enter keeps the new name and Escape cancels.",
	],
	button: [
		"Renders a native `<button>`, so Enter and Space press it and it joins the tab order. `ButtonLink` renders a real `<a>` with the same look.",
		"An icon-only button needs an `aria-label`.",
	],
	"form-controls": [
		"Each field connects its label, hint and error to the control with `for`, `aria-describedby` and `aria-invalid`.",
		"Errors are announced as they appear. Forms set `novalidate`, so your validation decides what to show.",
	],
	dialog: [
		"A modal `<dialog>` in the top layer: focus moves inside and stays there, and the page behind takes no presses and is hidden from screen readers.",
		"Escape and a click on the dimmed page send `onClose`; your Model decides whether it closes. An alert dialog closes only on Escape or its buttons.",
		"Menus opened from inside it and toasts posted while it's open show above it and stay usable.",
		"Name it with a title and describe it with `labelledBy` and `describedBy`, or give it a `label`.",
	],
	tabs: [
		"Follows the tabs pattern: arrow keys move between tabs, Home and End jump to the ends, Enter or Space selects.",
		"Each panel is labelled by its tab. Set `keepMounted` on a tab whose panel holds unsaved input.",
	],
	thread: [
		"The thread is a list; each message names its author and time for screen readers, and agent messages say who they acted for.",
		"Message actions appear on hover and on keyboard focus, and always on touch screens.",
		"Agents can read recent messages and take an action, naming the message it applies to.",
	],
	composer: [
		"Enter sends and Shift+Enter adds a line. The send button says why it's disabled when you can't send.",
		"A refused message keeps its draft, so the person can fix it and send again.",
	],
	approval: [
		"The exact action shows before the choices, so the person reads what they're allowing.",
		"An answer applies only to the action named by `digest`: an agent can't answer a different action than the one it read.",
		"After an answer the card says who answered and when, and its buttons go away.",
	],
	table: [
		"A grid: arrow keys move between cells and headers, Enter or F2 edits, typing starts an edit, Escape cancels, Tab saves and moves on.",
		"Mod+C copies the selected cells, and pasting tab-separated text fills a block.",
		"Shift+F10 on a header opens its column actions; Alt+Left and Alt+Right resize a column.",
		"A refused edit puts the old value back and says why.",
		"A cell that can't be edited is read-only, and says why as its description and in a tip under it while it has focus, by keyboard or touch.",
	],
	board: [
		"Each card is a button. Mod+Left and Mod+Right move it between columns; Alt+Up and Alt+Down reorder it in a column.",
		"Every move is announced, and a refused move puts the card back with the reason.",
		"A locked card says why when it has focus or is tapped, and screen readers read the reason as its description.",
	],
	list: [
		"A tree grid: arrows move between rows and cells, Enter edits or opens, Space or X selects, Shift extends the selection, Mod+A selects all.",
		"A locked cell, a refused edit or a note on a value shows its reason when the cell has focus or is tapped, and is read as the cell's description.",
	],
	calendar: [
		"Previous, Today and Next move by a month; PageUp and PageDown do the same from anywhere in the calendar, and Shift moves by a year.",
		"The month is a table: each weekday is a column header, each day says its full date, and today is marked as the current date.",
		"Each record is a link or a button named by its title; its other fields are in its tooltip.",
	],
	timeline: [
		"Each bar is focusable and says its dates and what blocks it. A locked bar says why when it has focus or is tapped.",
	],
	detail: [
		"Each field is a button that opens its editor; Escape closes it without saving.",
		"A read-only field says why when it has focus or is tapped, read as its description, and a refused edit restores the old value.",
	],
	"command-menu": [
		"⌘K or Ctrl+K opens it anywhere on the page. Arrows move, Enter runs, Escape goes back a level or closes.",
		"The input is a combobox and the commands its listbox, so screen readers announce the active command.",
		"Disabled commands stay in the list and say why they can't run.",
	],
	canvas: [
		"Each step is a button that says its number, kind and title, and whether its setup is open (`aria-pressed`).",
		"A step moves from its handle without a pointer: press the handle to pick it up, the arrow keys move it, the handle again drops it and Escape cancels. Each move is announced.",
		"Removing a step asks first, and every add button names the step it adds after.",
		"The up and down arrows move between steps, and each step's menu duplicates, turns off, moves or deletes it without a pointer.",
		"The bar above the board announces how many steps need setup, and its button opens the next one.",
	],
	"step-picker": [
		"The search box is a combobox: the arrows move through the results, Enter opens an app or picks an event, and Escape clears the search, then goes back, then asks to close.",
		"Results are a listbox in labelled groups; the number of results is announced as you type.",
		"Apps and events the workspace doesn't allow stay listed, marked unavailable, with the reason.",
	],
	mapper: [
		"Setup, fields and test are fieldsets with legends; each field's hint, type warning and error are tied to it with `aria-describedby`.",
		"A field's text and pills are one labelled group. Backspace at the start of a text run removes the pill before it, and the arrow keys step over pills.",
		"Insert data opens a searchable list of earlier steps' outputs; the arrows and Enter insert one at the caret.",
		"A text field sends its value when you leave it, so typing never sends a request per key. The test result is announced when it arrives.",
	],
	routine: [
		"Each routine is a labelled card; its schedule, time zone and next run are a description list, and every time is a `<time>`.",
		"Editing a schedule is a form: the app's reading of it and its next runs are announced as you type.",
		"Deleting asks first, and agents must name the routine they end.",
	],
	settings: [
		"The page title is the page's `h1`, and each section is a region named by its heading.",
		"Sections hold native controls, so they keep the browser's keyboard and form behavior.",
	],
	"setting-list": [
		"On and off rows are switches (`role=\"switch\"`); choice rows are native selects. Each is described by its row's description.",
		"A row waiting on the app is marked busy, and a refusal is announced under it.",
		"A read-only list says why once, above it.",
	],
	scope: [
		"The setting is a fieldset with radios for a few options or a select for many; where its value comes from is tied to it with `aria-describedby`.",
		"Locked options stay in the list and say why they can't be chosen.",
		"The tree is a `nav` of links, the scope being edited marked `aria-current=\"page\"`.",
	],
	members: [
		"Roles are native selects named for the person they change.",
		"Removing someone asks first, inline; the invite link is copied with a button that says whether it worked.",
		"Refusals are announced, and agents must name the person they remove.",
	],
	connect: [
		"Each connector is a labelled group; its status is text, never color alone.",
		"Disconnecting asks first and says what stops.",
		"The catalog's search is a `search` landmark, and its count of results is announced as you filter.",
	],
	secret: [
		"The value is a masked input with a Show button (`aria-pressed`); nothing typed is kept after it's sent.",
		"Saved secrets show their name and who saved them, never their value.",
		"A value shown once is selected when focused, and copying it says whether it worked.",
	],
	audit: [
		"The log is a captioned table; each time is a `<time>` in the reader's time zone.",
		"Filters are native selects inside a `search` landmark, and loading older entries is announced.",
	],
	usage: [
		"Usage is a native `<meter>` whose text says the figures, and near or at the limit is said in words too.",
		"The limit editor is a form with a labelled number input; an invalid limit is announced and marked `aria-invalid`.",
	],
	gate: [
		"The prompt is a note beside the feature, or a named region over a screen, with its next step as a real button or link.",
	],
	"compact-dashboard": [
		"Tables have a header row with `scope=\"col\"`, and fields tie their label, description and error to the control.",
	],
	"compact-page-header": [
		"The title is the page's `h1`; with `focus`, it takes focus after navigation so screen readers start there.",
		"The breadcrumb is a `nav` landmark named Breadcrumb.",
	],
	runs: [
		"The history is a captioned table with times in the reader's time zone.",
		"Replaying a run that has side effects, and deleting runs, ask first.",
		"Agents must name the runs they replay or delete.",
	],
	themes: [
		"Every theme sets `color-scheme`, so native controls and scrollbars match light or dark, and its focus ring color keeps 3:1 contrast against the theme's surfaces.",
		"Motion tokens drop to zero when the person asks for reduced motion, so anything timed with them stops animating.",
	],
	controls: [
		"These are styles for native elements, so buttons, inputs and selects keep the browser's keyboard, form and screen reader behavior.",
		"Each control shows a focus ring on keyboard focus only, and `Field` wraps its control in a `<label>`, so the label names it and a click on it focuses it.",
	],
	layout: [
		"The page sits in a `main` landmark and each page is a `section` with a `header`.",
		"A sidebar link to the current page is `aria-current=\"page\"`, and the `›` between crumbs is hidden from screen readers.",
	],
	"button-family": [
		"Renders a native `<button>` (type `button` unless you set it), so Enter and Space press it and it shows a focus ring on keyboard focus.",
		"`Toggle` sets `aria-pressed`, so screen readers say whether it's on. An icon-only button needs an `aria-label`.",
	],
	status: [
		"A status badge's dot is hidden from screen readers; its words carry the status.",
		"A notice is a `status`, or an `alert` when it's a refusal, so it's announced when it appears. `VisuallyHidden` holds text for screen readers only.",
		"The confirm dialog is a modal that names what goes; Escape and Cancel back out.",
	],
	glyph: [
		"A ring or bars glyph is an image named by its `label`, so a screen reader hears \"In progress\" or \"High priority\", not a shape.",
		"An avatar shows initials, or a picture with empty `alt`, and carries the name as a tooltip; say the name in text beside it where it matters. A swatch is decoration only.",
	],
	callout: [
		"An error callout is an `alert`, announced when it appears; any other callout is a `note`.",
		"The words must carry the meaning; the tone only colors it.",
	],
	states: [
		"A skeleton is one `status` marked `aria-busy` and named by its `label`; its bars are hidden from screen readers.",
		"An empty state's title can be an `h2` or `h3` when it stands for a whole page.",
		"An error banner is an `alert`, or a polite `status` with `urgent: false`; its next step is a real button or link and its dismiss button is labelled.",
		"Agents read the banner's sentence, next step and action, and can take the next step or dismiss it, as a person would.",
	],
	"copy-button": [
		"A native button; give it an `accessibleName` such as \"Copy API key\" when several copy buttons share a label.",
		"Whether the copy worked is announced in a `status` beside it. If the browser refuses, it says to select the text instead.",
	],
	checkbox: [
		"A button with `role=\"checkbox\"`: Tab reaches it and Space toggles it. A mixed box is announced as mixed.",
		"The visible label names it; without one, give it an `ariaLabel`. Inside a field, the field's label, hint and error are tied to it.",
		"A disabled checkbox can't be focused and is skipped when its form submits.",
	],
	switch: [
		"A button with `role=\"switch\"`: Tab reaches it, and Space or Enter flips it. Screen readers say on or off.",
		"The visible label names it; without one, give it an `ariaLabel`. Inside a field, the field's label, hint and error are tied to it.",
	],
	"radio-group": [
		"A radio group and one Tab stop: the arrow keys move between options and pick as they go, and Space picks.",
		"The group is named by its label and each option is described by its own description. Disabled options are skipped.",
	],
	"segmented-control": [
		"A radio group and one Tab stop: the arrow keys move and pick, and screen readers hear \"radio, 2 of 3\".",
		"The group is named by `label`; the sliding indicator and any icons are hidden from screen readers.",
	],
	kbd: [
		"A combination is a `<kbd>` of `<kbd>`s. The caps show symbols, and screen readers hear words instead: \"Command K\", never \"⌘ K\".",
		"`mod` shows ⌘ on a Mac and Ctrl elsewhere, and is spoken to match.",
	],
	badge: [
		"Screen readers hear only its text, so the words must carry the meaning; color and the dot only add to it.",
	],
	menu: [
		"Follows the menu button pattern: the arrow keys move, typing jumps to an item, Enter or Space picks, Right opens a submenu and Left closes it.",
		"Escape closes the menu and puts focus back on its button. Checkbox and radio items say whether they're checked, and shortcuts are read through `aria-keyshortcuts`.",
		"An icon-only trigger is named by its `label`.",
	],
	sheet: [
		"A modal dialog named by its title: focus moves in and stays, and goes back to what opened it when it closes.",
		"Escape, a press on the dimmed page, a swipe toward its edge or the Close button ask to close; your Model decides whether it does.",
	],
	toast: [
		"Toasts are read out politely, without interrupting, and never take focus.",
		"F6 moves focus to the stack and back. The timer pauses while focus or the pointer is on it, so there's time to reach an action like Undo.",
		"Each toast has a Dismiss button, and the stack stays usable above an open dialog.",
	],
	popover: [
		"The trigger is a real button, and the popover is a `dialog`; give it a `label` when its content has no heading.",
		"Escape, a click outside or another popover opening closes it, and focus goes back to the trigger.",
	],
	picker: [
		"The trigger is a button that names the field and its value, such as \"Status: In progress\". Opening it puts focus in a filter field over the list.",
		"Typing filters, the arrow keys move, Enter picks and Escape closes; the chosen option is marked checked.",
		"Agents read the current value and the choices, and pick one by value.",
	],
	"app-shell": [
		"The page sits in a `main` landmark and the side panel in a labelled `aside`.",
		"The sidebar's button says whether it's shown (`aria-expanded`), and Mod+\\ does the same. Its edge is a focusable separator: Left and Right resize it, Home and End jump, and Enter collapses it.",
		"On a narrow frame the sidebar is a drawer that closes with Escape or a click outside. Agents can show or hide the sidebar and close the panel.",
	],
	nav: [
		"A `nav` landmark whose sections are each a WAI-ARIA tree and one Tab stop: Up and Down move, Right opens or moves in, Left closes or moves out, Home and End jump, and typing jumps to an item.",
		"Enter follows the link, and the current page is `aria-current=\"page\"`. Shift+F10 opens an item's actions; Alt with the arrow keys moves a movable item.",
		"Counts and attention dots are read as words. Agents read the visible items and open one by id.",
	],
	"page-header": [
		"The title is a heading (`h1` unless you set `headingLevel`); with `focus`, it takes focus after navigation so screen readers start there.",
		"The breadcrumb is a `nav` landmark named Breadcrumb.",
	],
	"route-nav": [
		"A `nav` landmark named by its `label`, holding real links; the current page is `aria-current=\"page\"`.",
	],
	"account-menu": [
		"A button named for the workspace or person opens a menu: the arrow keys move, Enter picks, and Escape closes with focus back on the button.",
		"Workspaces are a radio group, so the current one reads as checked. Items with an `href` are real links.",
		"Agents can choose an item or switch workspace, but signing out is left to the person.",
	],
	search: [
		"The field is a combobox inside a `search` landmark: Up and Down move through the results and Enter opens one, while focus stays in the field.",
		"The source filters are toggle buttons (`aria-pressed`), the result count is a status, and the AI answer is a live region that says when it's still being written.",
		"Agents search, filter, open a result, and ask for or stop an answer.",
	],
	"data-table": [
		"A native table with a `caption`; column headers have `scope=\"col\"` and row headers `scope=\"row\"`.",
		"With no rows, it says so in one cell across the table.",
	],
	gallery: [
		"Cards are a labelled list; each card's title is a link or a button that opens the record.",
		"Covers are decorative, and outside links say which field and record they belong to.",
		"Agents read the cards and open one by id.",
	],
	peek: [
		"A modal dialog named by the record, opened with Space on a focused row or card; Escape closes it and focus goes back to the row.",
		"J and K or Up and Down move to the next or previous record, and the position is announced. Mod+Enter opens the record's page.",
	],
	property: [
		"Every value reads as words: a rating is an image named like \"4 of 5\", an empty value says what's missing (\"No assignee\"), and a broken formula reads its error.",
		"The marks beside a value say who filled it, whether it's still being filled and whether its inputs changed, as named images with the same words in a tooltip.",
	],
	filter: [
		"The filter bar is a `search` landmark named for its records; saved views are a `nav` of links with the open one marked `aria-current`, and an unsaved view says so.",
		"Each filter chip is a button named for the whole condition (\"Edit filter: Status is Done\") with a Remove button beside it; a rating value is a radio group.",
		"The count of matching records is a status, so it's announced as filters change. Sort, group and fields are menus.",
		"Agents add and remove conditions, switch and save views, and get the reason when a field doesn't exist or can't group.",
	],
	"form-view": [
		"Each field ties its label, help and error to the control, and marks it `aria-required` and `aria-invalid`.",
		"Choice cards and stars are radio groups: one Tab stop, and the arrow keys, Home and End move the choice.",
		"A field shows its error once you leave it. Submitting with errors lists them in an alert and moves focus to the first one; a refused response keeps what was typed.",
		"Agents fill fields by key, submit, and read any errors back from the page.",
	],
	"field-editor": [
		"A modal dialog titled for the field; its name field takes focus when it opens, and Escape closes it without saving.",
		"Each choice has a labelled text field, Move up, Move down and Remove buttons named for it, and a color picker whose swatches say their color.",
		"Problems and refusals are alerts, and the preview is announced as it changes. Deleting a field asks first, inline.",
		"Agents rename, change the kind, save or delete; deleting is marked as consequential.",
	],
	blocks: [
		"Headings are real `h2` to `h4`, code is `pre` and `code`, quotes are `blockquote`, and links are real links.",
		"A to-do's box is a disabled checkbox named Done, so screen readers say whether it's checked. Nothing in it is editable or focusable except its links.",
	],
	prose: [
		"Markdown becomes real paragraphs, headings, lists, quotes and code blocks, so screen readers can move by them.",
		"Links open in a new tab. Raw HTML and syntax it doesn't know show as plain text, never as markup.",
	],
	diff: [
		"Removed text is a `<del>` and added text an `<ins>`, so the change reads as words, not only as color.",
		"Each change has Accept and Reject buttons that name the line they apply to, and a decided change says so as a status.",
		"Agents accept or reject one change by its key, or all of them; with `final`, accepting is marked as consequential.",
	],
	cite: [
		"A chip is named for what it points to (\"Source 2: Q3 forecast\"), not only its number, and shows the quote or title as a tooltip.",
		"It's a link when the source has one and a button when the app opens it; a source that's gone is plain text that says so.",
		"The list of sources is an ordered list named Sources.",
	],
	comments: [
		"Comments are a named region; each thread is a section named for the text it's about, and each comment an article named for its author, with a `<time>`.",
		"Mod+Enter posts. Typing `@` opens a list of people and agents: Up and Down move, Enter or Tab picks, Escape closes, and the count of matches is announced.",
		"While editing, Escape cancels and Mod+Enter saves. A refused post puts the draft back with the reason as an alert.",
		"Agents post, edit, delete, resolve and stop, only on comments the reader owns; deleting is marked as consequential.",
	],
	activity: [
		"The history is an ordered list in a named section, and each time is a `<time>` with the full date as a tooltip.",
		"Restore is a real button; when restoring is off, the reason is tied to it as its description.",
		"Agents read the entries, who acted for whom, and must name the entry they restore.",
	],
	attribution: [
		"The line is plain text: what happened, who did it, who for and who approved it, with the time as a `<time>`.",
		"The compact mark is an image named with that whole sentence. Agents, routines and integrations have their own mark, so an agent never reads as a person.",
	],
	share: [
		"Opens as a modal dialog or sits inline, titled either way. Adding someone is a form with labelled selects for the person and the role.",
		"Each person has a role select and a Remove button named for them; roles above your own access are disabled, and locked entries say why.",
		"Removing someone and widening general access ask first, inline. Copying a link, a pending change and a refusal are announced.",
		"Agents read who has which role; adding, changing, removing and widening access are consequential and name the entry they change.",
	],
	"pull-request": [
		"The card is an article named by its title, a heading. Its state and each check's status are written in words, not shown by color alone.",
		"Request review is a real button, disabled when a review can't be asked for, and a refusal shows its reason.",
		"Agents read the state, checks and review, and the one action they can take is asking for a review.",
	],
	"conversation-viewport": [
		"The conversation is a named region that takes keyboard focus, so the arrow keys and Page Up and Page Down scroll it.",
		"Scrolling up stops following new messages; Jump to latest scrolls to the end and moves focus back to the conversation.",
	],
	stream: [
		"Screen readers hear the end state, not every word: the footer is a status that says Writing, then done, stopped (and by whom) or failed (and why).",
		"The message is marked busy while it runs, and Stop is a real button.",
		"The agent's reasoning folds into a `<details>` that opens with Enter or Space.",
	],
	steps: [
		"Steps are an ordered list, and each step is a native disclosure: Enter or Space on its title shows its input and result.",
		"Each step's status is said in words beside its title, never by color alone.",
		"A checklist is a live list, so screen readers hear the plan change as the agent works through it.",
	],
	ask: [
		"The question is a region named by the question. Its options are buttons; without options it's a labelled text field that Enter sends.",
		"Once answered, the card says the answer and who gave it, and the choices go away.",
		"Agents read the question and whether it's answered, and must answer with one of its options.",
	],
	suggest: [
		"Accept and Dismiss are buttons, and Why opens a popover with the reason that closes with Escape.",
		"Accepting, undoing and a refusal are announced as they happen.",
		"Agents see the field, the value and why it's suggested; accepting or dismissing must name the suggestion they read.",
	],
	artifact: [
		"Each card is an article named by its title; its status is announced, and a failure is read as an alert.",
		"Its actions sit behind a button named for the artifact, in a popover that closes with Escape.",
		"The viewer's version picker is a labelled select, and unsaved edits are announced. Agents can open, switch versions and run actions, and a destructive action waits for a person to confirm.",
	],
	channel: [
		"Each day is a named region with an ordered list of messages; each message names its author and time, and says when only you can see it.",
		"Message actions show on hover and on keyboard focus, and always on touch screens. Each is a named button: add a reaction, reply in thread, and the app's own.",
		"Who's typing is announced. Agents read the newest messages and can react, open a thread or take a message's action, naming the message.",
	],
	"thread-pane": [
		"The pane is a landmark named by its title; opening it moves focus to the title, and closing it returns focus to what opened it.",
		"Escape or the Close thread button closes it. On a narrow screen it opens as a sheet from the bottom instead.",
	],
	reactions: [
		"Each reaction is a toggle button (`aria-pressed`) that says the emoji, the count and who reacted, including you.",
		"Add a reaction opens a grid of emoji buttons in a popover that closes with Escape; emoji you've already used are marked pressed.",
	],
	"agent-tools": [
		"Agents in the browser get three tools: `page_snapshot` lists what's on the page and the actions they may take, `page_query` lists a component's choices, and `page_act` acts as a person would.",
		"Nothing is allowed until the app's allow list names it, and every action goes through the same controls and checks a person's click does.",
		"A consequential action names the exact state it applies to, and a person confirms it before it runs.",
	],
	"agent-confirm": [
		"The request shows in a modal alert dialog that says what the agent wants to do, on what, and the exact values it applies to.",
		"Deny has focus first, and Escape denies. A step nobody answers in time is refused.",
		"An action that can be undone can be allowed for the rest of the session; one that can't is asked every time. Agents can't answer it.",
	],
	"agent-editor": [
		"The settings are a labelled form: name, description and instructions are fields, and model, tools and knowledge are fieldsets with legends.",
		"The primary star is a toggle button (`aria-pressed`), and a disabled control says why.",
		"Deleting asks first, and can ask you to type the agent's name. Agents can edit, save and publish, and must name the agent they delete.",
	],
	computer: [
		"The screen is an image, video or frame named for the computer and the page it shows; what the agent is doing is announced as it changes.",
		"When the agent needs you, an alert says so with a Take over button. Taking control from a working agent asks first, and I'm done hands it back.",
		"Agents can take or return control and run its actions, and must name the computer when a step can't be undone.",
	],
	shell: [
		"The file tree is a `nav`: folders open and close as disclosures, and the open file is marked `aria-current`.",
		"The terminal is a focusable `log`, so new lines are announced and the keyboard can scroll it.",
		"The editor is a labelled text area; Mod+S saves. The pane switcher is a row of toggle buttons (`aria-pressed`).",
	],
	memory: [
		"Each entry's buttons name the entry they act on: approve, reject, correct or forget.",
		"Using memory is a switch, and a refusal or error is announced. Cancelling a correction returns focus to the heading.",
		"Forgetting asks first, and resetting asks twice. Agents must name the entry or memory they remove.",
	],
	skills: [
		"Each skill is an article named by its title; its on and off control is a switch, and every button names the skill it acts on.",
		"Scopes are a row of toggle buttons (`aria-pressed`). A missing name or description is announced and marked `aria-invalid`.",
		"Removing a skill asks first, and agents must name the skill they remove.",
	],
	"inline-ai": [
		"The prompt is a labelled field with a Send button, and the quick actions are a named group of buttons.",
		"The answer is announced as it's written. Escape stops it while it runs, and discards the proposal after.",
		"Keeping text in the document is consequential, so an agent must name what it keeps.",
	],
	summary: [
		"The summary is a region named by its title, marked busy while it's written; why it's out of date is said in words.",
		"Show more says whether it's expanded, and its sources are a disclosure of numbered citations.",
		"Agents can generate, regenerate or stop it.",
	],
	inbox: [
		"The rows are links in a list with one Tab stop: Up and Down (or J and K) move, Home and End jump, and Enter opens.",
		"E marks a row done and moves to the next, U toggles read, and S snoozes. Each row says whether it's unread or needs you.",
		"A row that waits on you carries its answers as buttons. Agents must name the row they answer.",
	],
	rules: [
		"Each tool is a fieldset whose modes are radio buttons; a mode that can't be chosen says why, read as its description.",
		"A read-only list says why above it, and a refused change is announced.",
		"Plain-language rules are a list with a labelled field to add one, and each Remove button names its rule. Agents must name the rule or tool they change.",
	],
}
