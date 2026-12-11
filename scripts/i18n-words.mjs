// Does a string read as words a person sees? (the rule the catalogue and the build share)
// A string that reads as words: letters, a space or a capital start, and nothing that looks like code, a class list,
// a path, an address, CSS or a key name.
// font names and key names: the code hands them to the browser as they are
const NAMES = new Set(["Inter", "Georgia", "Arial", "Arial Black", "Segoe UI", "Segoe UI Emoji", "Consolas", "Impact", "Comic Sans MS", "Times New Roman",
  "Verdana", "Trebuchet MS", "Courier New", "JetBrains Mono", "Cascadia Code", "Cascadia Mono", "Helvetica", "Tahoma", "Calibri", "Cambria", "Garamond",
  "Palatino", "Roboto", "Noto Sans", "Fira Code", "Menlo", "Monaco", "Lucida Console", "Segoe Script", "Segoe Print",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Backspace", "PageUp", "PageDown", "Escape", "Control", "Meta", "CapsLock"]);
// CSS values and words the code passes around in lower case
const CSSWORDS = /^(none|auto|hidden|visible|block|inline|flex|grid|center|left|right|top|bottom|middle|start|end|normal|bold|italic|solid|dashed|absolute|relative|fixed|sticky|pointer|default|transparent|inherit|nowrap|wrap|both|smooth|instant|forwards|backwards|ease|linear|contain|cover|horizontal|vertical|row|column|open|closed|true|false|null|undefined|on|off|yes|no|asc|desc|before|after|beforebegin|afterbegin|beforeend|afterend|anonymous|stretch|baseline)( |$)/;
export function isWords(s) {
  if (NAMES.has(s)) return false;
  if (/^(span|repeat|minmax) /.test(s)) return false; // CSS grid
  if (/--|^ ?-[a-z]/.test(s) || /^(claude|codex|gemini|git|npm|winget) [a-z]+ /.test(s)) return false; // command-line flags, a command to copy
  if (/\b(linear-gradient|radial-gradient|conic-gradient|var|calc|rgba?|hsla?|url)\(/.test(s)) return false; // CSS anywhere in it
  if (/^ ?[a-z0-9-]+ ?$/.test(s) && s !== s.trim()) return false; // " is-on", "btn " - a piece of a class list
  // a tooltip of several lines is words when each line is ("Your task.\nClick to give it to AI"); Markdown, front
  // matter, a blank line or a list is note text the code writes
  if (s.includes("\n")) {
    if (/\n\s*\n|^\s*([#>|*`-]|\d+\.|[a-z_][\w-]*:)/m.test(s)) return false;
    const lines = s.split("\n").filter((l) => !/^[\s{}\d.,·:()-]*$/.test(l));
    return lines.length > 0 && lines.every((l) => isWords(l.trim()));
  }
  if (/^(# |- \[|---|[a-z_][\w-]*: )/.test(s) && !/ [a-z]+ [a-z]+/.test(s)) return false; // note text the code writes: front matter, a template
  if (s.length < 2 || s.length > 600) return false;
  if (!/\p{L}/u.test(s)) return false;
  if (!/[A-ZÀ-ɏЀ-ӿ]/.test(s[0]) && !/ /.test(s)) return false; // "btn", "is-on": no
  // "btn btn-primary" is a class list; "done this week" (lower-case letters and spaces only) is words
  if (/^[a-z0-9_-]+( [a-z0-9_.:-]+)+$/.test(s) && /[_.:-]|[a-z][0-9]|[0-9][a-z]/.test(s)) return false;
  if (/^[a-z]+( [a-z]+)*$/.test(s) && CSSWORDS.test(s)) return false; // "flex center", "auto hidden"
  if (/^(https?:|mailto:|file:|data:|\.|\/|#|--|@|\$|[a-z]+:\/\/)/i.test(s)) return false;
  // a ";" is code unless it joins two clauses of a sentence ("Pick the rest; the others hide"); CSS declarations stay out
  if (/[{}<>=]|=>|\(\)|\\[nt]|;(?! [A-Za-z])/.test(s.replace(/ \.\/ /g, " X ").replace(/\{\d+\}|\{q\}|\{\{\w+\}\}| > |\(=\)|\{d{2,4}\}|\{[A-Z]{2,4}\}/g, "X")) || /\b[a-z-]+: [^;\s]+( [^;\s]+){0,4};/.test(s) || /^[a-z-]+(; [a-z-]+)+$/.test(s)) return false; // "autoplay; fullscreen": an iframe's allow list
  if (/^[A-Z][a-zA-Z]+(\+[A-Z][a-zA-Z0-9]+)+$/.test(s)) return false; // "Ctrl+KeyF"
  if (/^(Ctrl|Shift|Alt|Cmd|Meta)\b/.test(s) && s.length < 20 && !/ [a-z]{3,}/.test(s)) return false; // "Ctrl Shift F"
  if (/^\S+\.(js|css|json|md|png|svg|wav|ogg|html|exe|dll)$/i.test(s)) return false;
  if (/^[A-Z_]{2,}$/.test(s)) return false; // "TODO", constants
  if (/^(rgba?|hsla?|var|calc|url|translate|rotate|scale)\(/.test(s)) return false;
  if (/^[\w.-]+\/[\w./-]+$/.test(s)) return false; // a path
  if (/^[\w ]+\/\{\d+\}/.test(s) || (/\.(md|canvas|png|jpe?g|json|pdf|txt|leovideo|webm|mp4|wav|ogg|mp3)$/i.test(s) && !/ [a-z]+ [a-z]+ /.test(s))) return false; // "Workspaces/{0}", "{0} board.canvas"
  if (/url\(| \/[A-Z][a-z]+ /.test(s)) return false; // CSS, PDF operators
  return true;
}

