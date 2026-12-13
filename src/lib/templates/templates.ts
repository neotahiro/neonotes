import { joinSettings, DEFAULT_SETTINGS } from "../editor/noteSettings";
import type { WorkspaceNode } from "../types";

/**
 * Note templates. The built-in ones are written here. Your own live in an ordinary top-level folder called
 * "Templates", so they sync with Google Drive like any other note, show up in search and can be edited by opening them.
 * Pure code (no browser, no editor), so it can be tested on its own.
 */

export const TEMPLATE_FOLDER_NAME = "Templates";

export interface BuiltinTemplate {
  id: string;
  name: string;
  description: string;
  /** The note's title when it is made. */
  title: (now: Date) => string;
  /** The note's saved text (HTML, with its settings in front when it has any). */
  content: (now: Date) => string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const h = (level: 1 | 2 | 3, text: string, attrs = "") => `<h${level}${attrs}>${esc(text)}</h${level}>`;
const p = (text = "", attrs = "") => (text ? `<p${attrs}>${text}</p>` : `<p${attrs}></p>`);
const bullets = (...items: string[]) => `<ul>${items.map((t) => `<li><p>${esc(t)}</p></li>`).join("")}</ul>`;
const numbered = (...items: string[]) => `<ol>${items.map((t) => `<li><p>${esc(t)}</p></li>`).join("")}</ol>`;
const tasks = (...items: string[]) =>
  `<ul data-type="taskList">${items
    .map((t) => `<li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>${esc(t)}</p></div></li>`)
    .join("")}</ul>`;
const label = (name: string, value = "") => p(`<strong>${esc(name)}:</strong> ${esc(value)}`.trimEnd());

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Written out by hand so the result is the same on every device and language setting.
const shortDate = (d: Date): string => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
export const longDate = (d: Date): string => `${DAYS[d.getDay()]} ${shortDate(d)}`;

const centered = ' style="text-align: center"';

const APA_SETTINGS = { ...DEFAULT_SETTINGS, spacing: { lineHeight: 2, paragraph: 0, word: 0 } };

export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  {
    id: "blank",
    name: "Blank note",
    description: "An empty note.",
    title: () => "Untitled",
    content: () => "",
  },
  {
    id: "journal",
    name: "Daily journal",
    description: "Today’s date, what happened, how you feel, what you’re grateful for.",
    title: (d) => `Journal, ${longDate(d)}`,
    content: () =>
      [h(2, "What happened today"), p(), h(2, "How I feel"), p(), h(2, "Grateful for"), bullets(""), h(2, "Tomorrow"), tasks("")].join(""),
  },
  {
    id: "meeting",
    name: "Meeting notes",
    description: "Date, attendees, agenda, decisions and action items.",
    title: (d) => `Meeting, ${shortDate(d)}`,
    content: (d) =>
      [label("Date", longDate(d)), label("Attendees"), h(2, "Agenda"), bullets(""), h(2, "Notes"), p(), h(2, "Decisions"), bullets(""), h(2, "Action items"), tasks("")].join(""),
  },
  {
    id: "research",
    name: "Research notes",
    description: "Question, sources, findings, quotes and your own thoughts.",
    title: () => "Research notes",
    content: () =>
      [h(2, "Research question"), p(), h(2, "Sources"), numbered(""), h(2, "Key findings"), bullets(""), h(2, "Quotes"), "<blockquote><p></p></blockquote>", h(2, "My thoughts"), p(), h(2, "Next steps"), tasks("")].join(""),
  },
  {
    id: "book",
    name: "Book notes",
    description: "Author, summary, key ideas, quotes and what you think.",
    title: () => "Book notes",
    content: () =>
      [label("Author"), label("Started"), label("Finished"), label("Rating"), h(2, "Summary"), p(), h(2, "Key ideas"), bullets(""), h(2, "Quotes (with page numbers)"), "<blockquote><p></p></blockquote>", h(2, "What I think"), p(), h(2, "Takeaways"), bullets("")].join(""),
  },
  {
    id: "essay",
    name: "Essay",
    description: "Thesis, introduction, three points, conclusion and references.",
    title: () => "Essay",
    content: () =>
      [h(2, "Thesis"), p(), h(2, "Introduction"), p(), h(2, "Body"), h(3, "First point"), p(), h(3, "Second point"), p(), h(3, "Third point"), p(), h(2, "Conclusion"), p(), h(2, "References"), p("", ' data-indent-style="hanging"')].join(""),
  },
  {
    id: "apa",
    name: "APA paper",
    description: "Title page, centred headings, first-line indents, double spacing and a hanging-indent reference list.",
    title: () => "Title of your paper",
    content: () =>
      joinSettings(
        [
          p("<strong>Title of Your Paper</strong>", centered),
          p("Your Name", centered),
          p("Department, University", centered),
          p("Course Number and Name", centered),
          p("Instructor Name", centered),
          p("Due Date", centered),
          p("<strong>Title of Your Paper</strong>", centered),
          p("Start your introduction here. Indent the first line of every paragraph.", ' data-indent-style="first"'),
          h(1, "Method", centered),
          p("", ' data-indent-style="first"'),
          h(2, "Participants"),
          p("", ' data-indent-style="first"'),
          h(3, "Sampling"),
          p("", ' data-indent-style="first"'),
          h(1, "Results", centered),
          p("", ' data-indent-style="first"'),
          h(1, "Discussion", centered),
          p("", ' data-indent-style="first"'),
          h(1, "References", centered),
          p("Author, A. A. (Year). <em>Title of the book</em>. Publisher.", ' data-indent-style="hanging"'),
          p("Author, B. B., &amp; Author, C. C. (Year). Title of the article. <em>Journal Name, 12</em>(3), 45–67. https://doi.org/xxxxx", ' data-indent-style="hanging"'),
        ].join(""),
        APA_SETTINGS,
      ),
  },
  {
    id: "project",
    name: "Project plan",
    description: "Goal, why it matters, milestones, tasks and risks.",
    title: () => "Project plan",
    content: () =>
      [h(2, "Goal"), p(), h(2, "Why it matters"), p(), h(2, "Milestones"), tasks(""), h(2, "Tasks"), tasks(""), h(2, "Risks"), bullets(""), h(2, "Notes"), p()].join(""),
  },
  {
    id: "weekly",
    name: "Weekly review",
    description: "Wins, challenges, lessons and next week’s priorities.",
    title: (d) => `Weekly review, ${shortDate(d)}`,
    content: () =>
      [h(2, "Wins"), bullets(""), h(2, "Challenges"), bullets(""), h(2, "Lessons"), bullets(""), h(2, "Priorities for next week"), tasks(""), h(2, "Notes"), p()].join(""),
  },
];

/** The top-level "Templates" folder, if there is one (capital letters ignored). */
export function templatesFolder(nodes: WorkspaceNode[]): WorkspaceNode | null {
  return nodes.find((n) => n.kind === "folder" && n.parentId === null && n.name.trim().toLowerCase() === TEMPLATE_FOLDER_NAME.toLowerCase()) ?? null;
}

/** Your own templates: the notes in the Templates folder, in name order. */
export function userTemplates(nodes: WorkspaceNode[]): WorkspaceNode[] {
  const folder = templatesFolder(nodes);
  if (!folder) return [];
  return nodes.filter((n) => n.kind === "doc" && n.parentId === folder.id).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}

/** A note's text, made ready to be a template (or to start a new note from one): comments are taken out, the word goal is dropped. */
export function cleanForTemplate(content: string): string {
  const noComments = content.replace(/<span\b[^>]*\bdata-comment-id=[^>]*>/g, (tag) =>
    tag.replace(/\sdata-(?:comment-id|comment|created|resolved)="[^"]*"/g, ""),
  );
  return noComments.replace(/^(\s*<!--neonotes:)(\{[^}]*\})(-->)/, (whole, a: string, json: string, c: string) => {
    try {
      const data = JSON.parse(json) as Record<string, unknown>;
      delete data.goal;
      return `${a}${JSON.stringify(data)}${c}`;
    } catch {
      return whole;
    }
  });
}

/** The title and text for a new note made from a built-in template. */
export function fromBuiltin(t: BuiltinTemplate, now: Date = new Date()): { name: string; content: string } {
  return { name: t.title(now), content: t.content(now) };
}

/** The title and text for a new note made from one of your own templates. */
export function fromUserTemplate(node: WorkspaceNode): { name: string; content: string } {
  return { name: node.name || "Untitled", content: cleanForTemplate(node.content) };
}
