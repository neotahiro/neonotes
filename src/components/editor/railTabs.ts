import { Asterisk, BookMarked, Download, Hash, History, Hourglass, LayoutTemplate, ListTree, MessageSquare, Paintbrush, Plus, SpellCheck, Table as TableIcon, type LucideIcon } from "lucide-react";

/** The tools in the right-hand side panel. */
export type RailTab = "format" | "outline" | "insert" | "table" | "comments" | "footnote" | "citations" | "spellcheck" | "statistics" | "templates" | "history" | "capsule" | "export";
/** What the panel is showing: one tool, or the list of tools. */
export type RailView = RailTab | "menu";

export const RAIL_TABS: { id: RailTab; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "format", label: "Format", hint: "Text, fonts, colours, alignment, indent", icon: Paintbrush },
  { id: "outline", label: "Outline", hint: "Headings; jump to a section", icon: ListTree },
  { id: "insert", label: "Insert", hint: "Pictures, links, dividers and more", icon: Plus },
  { id: "table", label: "Table", hint: "Make or change a table", icon: TableIcon },
  { id: "comments", label: "Comments", hint: "Notes to yourself on your text", icon: MessageSquare },
  { id: "footnote", label: "Footnote", hint: "Add and edit footnotes", icon: Asterisk },
  { id: "citations", label: "Citations", hint: "Your sources in APA 7; make a reference list", icon: BookMarked },
  { id: "spellcheck", label: "Spellcheck", hint: "Spelling mistakes and My words", icon: SpellCheck },
  { id: "statistics", label: "Statistics", hint: "Words, reading time, common words", icon: Hash },
  { id: "templates", label: "Templates", hint: "Start from a template or save one", icon: LayoutTemplate },
  { id: "history", label: "Version history", hint: "Earlier versions; go back to one", icon: History },
  { id: "capsule", label: "Time capsule", hint: "Seal this note until a day you choose", icon: Hourglass },
  { id: "export", label: "Export", hint: "Save this note as a file", icon: Download },
];
