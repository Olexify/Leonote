// A fenced code block as the parser sees it: any length of fence (``` or ````), ~~~, and one inside a quote or a list.

/** -> its opening marks, the closing ones ({from, to}, null when it is still open) and what a new line of it starts with. */
export function fenceOf(node, doc) {
  const marks = node.getChildren("CodeMark"), open = marks[0], close = marks.length > 1 ? marks[marks.length - 1] : null;
  const first = doc.lineAt(node.from);
  return {
    mark: open ? doc.sliceString(open.from, open.to) : "```",
    close: close && { from: close.from, to: close.to },
    lead: first.text.slice(0, node.from - first.from).replace(/[^>\s]/g, " "),
    /** the marks of the quote it is in, one a line */
    quotes: node.getChildren("QuoteMark"),
    /** the code alone, without the marks of a quote or the indent of a list */
    code: () => node.getChildren("CodeText").map((c) => doc.sliceString(c.from, c.to)).join(""),
  };
}

/** What to write at the end of an open block to close it and start a line after. */
export const closeWith = (f) => "\n" + f.lead + f.mark + "\n";
