// What the app needs from Settings at startup (defaults, accents, migrations) - kept apart so the Settings page
// itself (settings.js) loads only when it is first opened.

export const ACCENTS = {
  amber: "#e0a84a",
  violet: "#9b87f5",
  blue: "#5b9cf6",
  teal: "#3fbfa8",
  rose: "#ee6b8b",
  graphite: "#a1a1aa",
  // unlocked by the ranks (stats.js RANKS): a colour for each, a small thing for getting there
  leaf: "#6cc070", ember: "#f07a3c", savanna: "#d9b45f", ocean: "#3a8ee6", dusk: "#b276e8", pride: "#e04f5f",
  gold: "#f2c94c", aurora: "#4fd6c4", steel: "#8fa6c4", blossom: "#ff8ad8", evergreen: "#7ee081", sky: "#9ad0ff", sun: "#ffb020",
};
/** What each accent is called where people see it (the keys stay as they are in settings). */
export const ACCENT_NAMES = {
  amber: "Amber", violet: "Violet", blue: "Blue", teal: "Teal", rose: "Rose", graphite: "Graphite",
  leaf: "Leaf", ember: "Ember", savanna: "Savanna", ocean: "Ocean", dusk: "Dusk", pride: "Pride",
  gold: "Gold", aurora: "Aurora", steel: "Steel", blossom: "Blossom", evergreen: "Evergreen", sky: "Sky", sun: "Sun",
};
/** The colours a rank unlocks: accent key -> [rank, level]. */
export const ACCENT_UNLOCKS = {
  leaf: ["Lion cub", 3], ember: ["Apprentice", 7], savanna: ["Explorer", 12], ocean: ["Hunter", 18], dusk: ["Disciplined", 26], pride: ["Steady", 36],
  gold: ["Scholar", 50], aurora: ["Guardian", 70], steel: ["Veteran", 95], blossom: ["Strategist", 125], evergreen: ["Leader", 160], sky: ["Master", 200], sun: ["Leader", 250],
};

/* ── heading styles ──────────────────────────────────────────────────────
   Six designs, applied as <html data-headings> and drawn entirely in CSS -
   nothing in the file changes, so a note is still plain `# Heading` in
   Obsidian, and switching costs one attribute write. Numbered counts with
   CSS counters, so the numbers are a view, never text. */
export const HEADING_STYLES = [
  ["accent", "Accent", "A coloured bar in the margin, fading down the levels"],
  ["plain", "Plain", "Just the sizes"],
  ["underline", "Underlined", "A hairline under H1 and H2"],
  ["number", "Numbered", "1. / 1.1 / 1.1.1 counted for you"],
  ["boxed", "Boxed", "H1 on a soft panel, H2 as a chip"],
  ["serif", "Serif display", "H1 and H2 in the serif face"],
  ["tinted", "Tinted", "Headings in the accent colour"],
  ["caps", "Small caps", "Spaced capitals, quiet and even"],
  ["hash", "Hashes", "The # marks kept, in colour, as in the source"],
  ["rule", "Ruled", "A line on the side of every heading"],
];
export const HEADING_SIZES = ["compact", "normal", "large"];

/** Never let junk in the settings file turn into a bad data-headings. */
export const resolveHeadingStyle = (v) => (HEADING_STYLES.some(([k]) => k === v) ? v : "plain");
export const resolveHeadingSize = (v) => (HEADING_SIZES.includes(v) ? v : "normal");

export const DATA_DIRS = {
  user: { label: "User folder", icon: "home", help: "Tasks, habits and stats stay in your user folder. The vault holds only notes." },
  vault: { label: "Vault, visible", icon: "folder", help: "A Leonote folder inside the vault: Obsidian sees it and it travels with the vault." },
  "vault-hidden": { label: "Vault, hidden", icon: "eye", help: "A .leonote folder inside the vault: it travels with the vault, and both apps hide it." },
};

/** Where media lives when its field in Settings is left empty. */
export const MEDIA_DIRS = { imageFolder: "Utilities/Media/Images", compressedImageFolder: "Utilities/Media/ImagesCompressed", videoFolder: "Utilities/Media/Videos", audioFolder: "Utilities/Media/Music", docFolder: "Utilities/Media/Documents", playlistFolder: "Utilities/Media/Playlists" };
export const DEFAULTS = {
  theme: "dark",
  accent: "amber",
  fontSize: 16,
  lineWidth: "normal",
  editorFont: "inter",
  headingStyle: "accent",
  headingSize: "normal",
  livePreview: true,
  spellcheck: false,
  scriptMenu: true, // "Read as script" in the menus of a note, its tab and its row in the tree
  tabMenuPrint: true, // "Print or save as PDF…" in a note tab's menu
  tabMenuTrash: false, // "Move to trash" in a note or file tab's menu
  // the bar that floats over selected text, and how a highlight is painted
  formatBar: true,
  // the player: how big a video is, and where the little window sits
  playerVideoSize: "small",
  onlineRemoveAsk: true, // the trash on an online card asks first
  playerKeepPreviews: true, // online videos' pictures copied into <vault>/.leonote/previews as their tiles show (and when played)
  playerOpenedJoins: false, // a file opened while something plays stays in the queue (true) or plays and gives way (false)
  playerYtControls: true, // YouTube's own controls drawn over the picture (the big pause, its bar); off leaves the picture clean
  navSize: 31,
  youtubeAuth: {},
  vaultsExtra: [],
  vaultsHidden: [],
  vaultOrder: [],
  playerFloatPos: null,
  playerDockW: 0, // the docked player's width, 0 = the usual
  playerBrowser: true, // the browser in the Player's Online tab is open
  playerBrowserH: 520, // and this tall
  playerBrowserZoom: 40, // drawn smaller: the room is small
  playerBrowserZoomHosts: {}, // a site's own zoom, set with the browser's − and + and kept
  playerBrowserSound: true, // the Player's browser pages sound
  playerBrowserTake: "none", // a video opened in the Player's browser: "play" here at once, "add" to Online media only, "none"
  playerBrowserPause: true, // the page's own video stops when the Player plays
  veLibrary: true, // the video editor's library panel
  veLibTab: "reuse",
  phoneDest: "", // where "Move to computer" last put a phone's files
  phoneKind: "all",
  phoneThumbs: true, // the phone's own tiny thumbnails on the tiles
  phoneTile: 150,
  phoneFullPhoto: false, // opening a photo reads the whole of it (else its thumbnail, large)
  phoneVideoPreview: 0, // seconds of a video made watchable on a double-click: 0 off, -1 all of it
  phoneVideoThumbs: "phone", // "phone": its own thumbnails; "made": a frame made from each video (reads it whole)
  phoneSkipSystem: true, // the whole-phone scan leaves out Android's own and hidden folders
  phoneMode: "folders",
  phoneTintNames: true, // tiles whose names share a shape (a camera's VID2026…) share a tint
  phoneMarkBig: false, // a glow on the tiles of big files (10-100 MB, over 100 MB)
  captionLang: "", // the video editor's captions from speech: the language spoken ("" finds it)
  phoneFindSort: "new", // the phone's Search: newest | oldest | big | small | name | folder | kind
  phoneFindList: false,
  phoneHideDeleted: false, // after deleting on the phone, files go from the list (else they stay, marked deleted) // the drawer: folders | photos | videos | largest | dupes | compress
  phonePicking: false,
  phoneCompress: null, // the last compress choices: { codec, level, photo } // the Phone view's Select mode: a click picks instead of opening
  phoneSort: "date",
  playerTileSize: 210, // the Online tiles' width, px
  ytPushQueue: [], // changes waiting to be sent to YouTube playlists
  cornerHoverResets: true, // a corner card hovered gets its whole time again
  treeRootIndent: 8, // px the whole tree starts from
  splitSide: "right",
  ribbonGap: "small",
  ribbonSize: "normal", // the side ribbon's buttons: small, normal, large, huge
  highlightStyle: "marker",
  taskPrio: "plain", // the line beside a task with a priority: plain (none, the wash only), glow, fade, edge, corner, underline, thick
  // "auto" means nobody has chosen: boot turns it into full or reduced
  // depending on the system's prefers-reduced-motion. See util.js resolveMotion.
  motion: "auto",
  dailyFolder: "Diary",
  newNoteDir: "current",
  newNoteFolder: "",
  templateFolder: "Templates",
  zettelFolder: "Zettelkasten",
  referenceFolder: "Reference Notes",
  agentToasts: true,
  closeToTray: true,
  settingsInVault: true, // the look, the tabs, the folders, the bookmarks: in <vault>/.leonote/settings.json, each vault its own
  tabMinWidth: 90,
  tabGap: 3,
  newTabAt: "end",
  linkTabAt: "after",
  linkTabBackground: false, // a link opened in a new tab stays behind; the tab you are on keeps the front // a link opened in a new tab: "after" the current one (as browsers do), or at the "end"
  spaceProjects: {},
  spaceSidebar: {},
  projectSettings: {},
  projectSidebarFirst: true,
  spacesLayout: "stack",
  spacesPopH: 0,
  spacesSplit: 0.5,
  spacesGitInfo: true,
  deletedSpaces: [],
  activeTabColor: "",
  tabGroupNames: false,
  tabColorStyle: "glow",
  tabGroupOnDrop: "hold",
  showAllFiles: true,
  navHidden: ["phone"],
  pluginPictures: true, // the plugin store shows the plugins' pictures (from GitHub)
  imageFormat: "webp",
  imageQuality: 80,
  trashKeepDays: 30,
  trashMode: "trash",
  imageMaxSide: 1600,
  imagePasteWidth: 420, // a pasted picture's width in the note; 0 = as wide as the text
  imagePasteSide: "left", // where a pasted picture sits: "" in the flow, "left" or "right" with the text beside it
  linkPreviews: false, // a card under a link that stands on its own line
  webPictures: "click", // a picture on the web in a note: loaded on a click, or "always"
  noteYtPreviews: true, // a YouTube link on its own line shows the video's picture and title (asked of YouTube when the note is shown)
  floatContain: true, // a picture beside text kept inside its own line (no jump when a tall one scrolls away)
  codeWrap: true, // long lines wrap in code and text files (the Wrap button there, remembered for all of them)
  csvAsText: false, // a .csv opens as a table (false) or as its raw text
  noteIds: true, // only read once, for vaults from before the question (noteids.js answerOf) - the answer is in the vault's ids.json: a linked note gets `id:` in its header: found again, links mended, if renamed outside the app
  linkOpen: "tab", // "browser": your default browser; "tab": a Leonote tab
  linkAutoTitle: true, // a pasted address becomes [the page's title](address)
  webHistoryFoldHosts: ["youtube.com"], // sites that keep only their last visit in the history
  imageFolder: "", // empty = MEDIA_DIRS, like the three below
  compressedImageFolder: "",
  videoFolder: "", // where videos pasted into notes go; empty = with the pictures
  audioFolder: "",
  docFolder: "", // documents and code dropped in (pdf, docx, md, code…); empty = MEDIA_DIRS
  playlistFolder: "", // where the Player exports .m3u8 playlists; empty = MEDIA_DIRS
  aiInline: true, // the note menu's Assistant answers in a card beside the text
  aiKeepChats: true, // a thread asked beside a note kept as a note in AI_Chats
  aiLayout: "full", // the Assistant: tabs and projects on top, chats on the left; "projects" (no tabs, the views in the panel), "folders" (both on the left) or "tabs" (as browser tabs)
  aiLook: "plain", // plain | islands | tinted
  aiPanel: true, // its left panel is open
  aiHomeProject: "*", // the project chosen there: "*" every chat, "" those without one, or a project's id
  aiQuickTo: "", // where a new chat from the AI box goes: "" (no project), "temp", or a project's id
  sortLists: [], // the notes a checkbox was last put in from "Tell my day", newest first
  aiQuickNote: true, // the note on screen goes along with what is asked in the AI box
  aiBubbleAt: null, // where the chat bubble was left, as parts of the window { x, y }
  webMemWarnGB: 2, // a page using more than this many GB is pointed out, with a way to stop it; 0 = never
  playerBrowserRestore: true, // the Player's browser tabs come back next start
  dropInto: "ask",
  importClashAsk: true, // a file arriving under a name its folder already has: a dialog says what it becomes // a file dropped or opened from outside: "ask" (a card offers), "vault" (straight into its media folder), "outside" (stays where it is) // the same for music
  imageInvertDark: false,
  imageLayout: "column",
  uiSounds: true,
  compressReplace: false,
  videoCustom: null, // the last Custom… choice for a video: { short, crf, fps, sound, slow }
  videoOriginal: "keep", // a compressed video's original: "keep", "trash" or "forever"
  uiSoundVolume: 35,
  cornerSecs: 6,
  gameNotices: false, // messages for a level, a challenge met, the day's streak
  taskFolders: [], // the folders whose checkbox lines show in Tasks › From notes ("" is the whole vault)
  taskAddOptions: true, // the options under the task box while writing one (mine/AI's, priority, due)
  aiTaskGrace: 1, // minutes before a task given to AI reaches agents
  tasksDefaultOwner: "human",
  trashUndoRemember: false, // the Ctrl+Z list of deletions (the last 30) kept after a restart, paths only
  trashUndoStack: [],
  pasteUndoTrash: true, // Ctrl+Z right after a paste takes the saved picture to the trash as well
  pictureDelete: "link", // Delete on a picture in a note: "link" (the file stays) or "trash" (the file goes to the trash too)
  pictureDeleteAsk: true, // Delete asks which, each time; off: it does the usual one at once
 // how long a card at the top right stays (a pasted picture's size, a file opened from outside)
  navRibbon: true,
  navOrder: [],
  tabReplaceKinds: [],
  hiddenPaths: [],
  showHidden: false,
  showDotFolders: false, // .leonote, .trash, .obsidian and the like at the foot of the tree - for looking, and opening as outside files
  treeFontSize: 13.5,
  treeRowHeight: "cozy",
  treeIndent: 14,
  treeFolderWeight: "medium",
  treeDimFiles: false,
  treeShowExt: "other",
  treeExtStyle: "tag",
  treeCounts: true,
  treeFolderIcons: false,
  treeGuides: false,
  treeAutoReveal: false,
  treeAccordion: false,
  treeExpandAll: "previous", // Expand all folders: "previous" = the ones open before Collapse all, "all" = every folder
  treePhoneButton: true, // a Phone button in the file tree's header (its menu hides it)
  folderStyles: { Diary: { dim: true, size: "xs" } },
  settingsInRibbon: false,
  spacesAt: ["titlebar"],
  boardsFolder: "",
  backupIncludeVault: true,
  backupCompression: "balanced",
  backupPlans: [], // what to back up, how often, ask or auto - see backupplans.js
  backupDir: "",
  historyCopies: 60, // task-list history folders kept (one per compaction; a launch and an exit each make one) // where plans put their zips; empty = a Leonote Backups folder beside the vault
  dailyMode: "yearly",
  yearlyPath: "Diary/{YYYY}.md",
  onePath: "Diary/Diary.md",
  dailyCal: "week",
  dailyHeading: "# {DD}.{MM}.{YYYY}",
  dailyInsert: "bottom",
  launchAtLogin: false,
  sidebar: true,
  rightPanel: true,
  sidebarWidth: 256,
  rightPanelWidth: 276,
  pinned: [],
  expanded: [],
  recent: [],
  // "This PC" search: extra folders to index, on top of the defaults
  searchLastTab: true, // Ctrl+Shift+F opens on the tab used last (searchTab)
  searchTab: "search",
  pcSearchRoots: [],
  // web panels: shortcuts you added yourself; nothing is preconfigured
  webShortcuts: [],
  webBookmarks: [],
  webHistory: [],
  webHistoryOn: true,
  pwOffer: true, // a sign-in in a web tab: offer to keep it in the vault
  pwNever: [], // sites never asked about
  webPasswords: false, // the browser's own password saving (WebView2, encrypted by Windows) - off until the user turns it on
  webSearch: "google",
  tabSleepMin: 1, // minutes a browser tab is out of sight before it sleeps (its page paused, memory given back); 0 never
  tabAwakeMax: 10, // browser tabs kept awake at once; past that the longest unseen sleep at once; 0 no limit
  downloadHosts: [], // sites whose downloads go without the dialog (its "always" tick adds one)
  calWeekStart: 1, // the Calendar's first column: 1 Monday, 0 Sunday
  calHide: [], // sources left out of the Calendar: tasks, recurring, daily, google
  googleClientId: "", // the user's own Google app (an OAuth client of type Desktop app), for Google Calendar
  googleClientSecret: "",
  // ponytail: kept plain in this computer's settings (a quota key, not a sign-in); seal it if it ever opens more
  ytApiKey: "", // the Store build: the user's own YouTube Data API key
  gcal: null, // the Google Calendar sign-in: { access, refresh, expires, who, calendars, show, push }
  fitUnit: "kg", // what a bare weight means in the Workout view: kg or lb
  foodKcalGoal: 2000, // the Food tab's daily bar; 0 hides it
  fastHours: 16, // hours a fast is meant to last
  fastQuick: null, // fasting on the break cards and the Timer page: true, false, or null - by itself once it is used a few times
  deskBreaks: false, // the Timer names something to do in each break (deskbreak.js)
  deskBreakAuto: false, // true: each break is ticked on trust, to be unticked if skipped
  deskBreakKinds: ["move", "eyes", "water"],
  deskMoves: [], // exercises of one's own for the breaks: { ex, need, reps, dur, w, unit }
  deskRemindMins: 0, // eyes and water every so many minutes of a running work block; 0 never
  deskDefaults: {}, // an exercise's numbers made its default (keyOf name -> { reps, dur, w, unit }), over last time's
  deskVoice: true, // a voice says the break and what it asks for (web/voice), and counts a timer's end down
  deskCardZoom: 1, // how big the break card in the window is (its corner)
  deskPopStay: false, // the desktop break card stays until closed (no running-down line)
  deskPopOut: true, // with Leonote minimized or in the tray, a break shows in a small window at the top right (breakpop.html)
  deskEquipment: [], // of mat, dumbbells, bar, band, kettlebell, barbell, bench
  deskPreset: "", // a ready-made set from deskbreak.js PRESETS ("oleks", "home", ...): its exercises only, "" = the built-in list
  fitAutoRest: 0, // seconds of rest started by itself after every set logged; 0 only by hand
  speech: { provider: "local", tier: "fast", lang: "", prompt: "" }, // the mic's ears: Whisper on this computer by default (free, private; installed on the first click): Windows, or a cloud model and which of its two
  webCustomEngines: [], // [{ id, label, url with %s }] - your own, beside the built-in ones
  webQuick: null, // the engine chips under the box; null = the usual row
  webBoxEngine: "lens", // the button at the end of the box
  webBoxEngineOn: true,
  webActsHidden: [], // start page buttons put away
  webActsOrder: [],
  webActsExtra: [], // parts of Leonote put on the buttons row: "v:<view>" // the buttons row in your order; "m:<url>" is a bookmark shown there
  webGroups: [], // bookmark groups on the start page
  webBaseGroup: null, // the base group's folded/wide/colour
  webMarkInto: "",
  webMarksOff: false, // no bookmarks section on the start page
  webExtIcons: {}, // add-on id -> a data URL of the icon you chose
  webExtPinned: [], // add-ons shown on the browser's bar (the rest wait under the puzzle piece)
  webExtOrder: [], // the pinned ones, in your order
  webExtPopSize: null, // { w, h } of an add-on's popup, once you resized it
  webExtPopZoom: 80, // the popup's own zoom, in percent
  webExtAutoUpdate: false, // on demand by default: Check for updates; switched on, the add-ons are looked at once a day and updated in place
  webExtCheckedAt: 0,
  workFolder: "Workplace",
  launchDelay: 0, // seconds Leonote waits after login before starting (launch at login only)
  docsFolder: "Docs", // the Docs hub: ready texts, a folder of notes; each folder in it a category
  pluginsUnchecked: false, // plugins nobody checked (not on the official list, or from a folder): allowed only after two yeses
  pluginsAskUnchecked: true, // and then one more yes before each such download
  pluginSources: [], // lists the user added: GitHub repos (their plugins.json) or https addresses of a list
  themeId: "", // the store theme in use ("" = Leonote's own colours)
  themesInstalled: [], // themes from the store, as themes.js cleanTheme keeps them
  quickNoteDir: "",
  quickSketchDir: "",
  quickBoardDir: "",
  quickDrawingDir: "",
  quickAnimationDir: "",
  newTabWallpaper: "lion",
};

/**
 * Defaults that changed after people already had settings saved: moved over
 * once, at start (not when the Settings page happens to be opened).
 */
// Settings search: the words someone types, mapped onto the words the settings use ("start with windows" finds
// Launch at login); filler words drop out unless nothing else is left
const SEARCH_FILLER = new Set(["mode", "with", "the", "a", "an", "to", "of", "on", "in", "my", "at", "for", "and", "setting", "settings"]);
const SEARCH_ALIASES = {
  windows: ["windows", "login", "startup"], startup: ["startup", "login", "start"], boot: ["login", "start"], autostart: ["login", "start"],
  sync: ["sync", "backup", "drive", "phone"], update: ["update"], updates: ["update"], upgrade: ["update"],
  color: ["color", "colour", "accent"], colour: ["colour", "color", "accent"], colors: ["color", "colour", "accent"],
  hotkey: ["shortcut"], hotkeys: ["shortcut"], keybinding: ["shortcut"], keybindings: ["shortcut"],
  delete: ["delete", "trash"], deleted: ["deleted", "trash"], night: ["dark"], dark: ["dark"], tray: ["tray", "hidden"],
};
export function searchWords(q) {
  const all = String(q || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const kept = all.filter((w) => !SEARCH_FILLER.has(w));
  return kept.length ? kept : all;
}
export const wordsHit = (words, text) => { const t = String(text).toLowerCase(); return words.every((w) => (SEARCH_ALIASES[w] || [w]).some((a) => t.includes(a))); };

export function migrateSettings(app) {
  const S = app.settings;
  // the mic moved to a cloud model by default; a saved "windows" from before follows once
  if (S.speech && S.speech.provider === "windows" && !S.speechV) { app.setSetting("speechV", 1); app.setSetting("speech", { ...S.speech, provider: "groq" }); }
  // Whisper on this computer became the default: the old default (Groq) moves over once; a chosen OpenAI, Mistral or Windows stays
  if ((S.speechV || 0) < 2) { app.setSetting("speechV", 2); if (!S.speech || S.speech.provider === "groq") app.setSetting("speech", { ...(S.speech || {}), provider: "local" }); }
  // pictures beside text stay in their line by default now (the note no longer corrects scrolling twice): on once for everyone
  if (!S.floatContainV) { app.setSetting("floatContainV", 1); app.setSetting("floatContain", true); }
  // the Assistant starts with tabs and projects on top and the chats on the left: on once for everyone
  if (!S.aiLayoutV) { app.setSetting("aiLayoutV", 1); app.setSetting("aiLayout", "full"); }
  // a link opened in a Leonote tab goes to it
  if ((Number(S.linkGoV) || 0) < 2) { app.setSetting("linkGoV", 2); app.setSetting("linkTabBackground", false); }
  if (S.linkOpen === "browser" && !S.linkOpenV) { app.setSetting("linkOpenV", 1); app.setSetting("linkOpen", "tab"); }
}
