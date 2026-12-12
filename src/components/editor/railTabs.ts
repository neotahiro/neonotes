import { Asterisk, Download, MessageSquare, Paintbrush, Plus, Table as TableIcon, type LucideIcon } from "lucide-react";

/** The tools in the right-hand side panel. */
export type RailTab = "format" | "insert" | "table" | "comments" | "footnote" | "export";
/** What the panel is showing: one tool, or the list of tools. */
export type RailView = RailTab | "menu";

export const RAIL_TABS: { id: RailTab; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "format", label: "Format", hint: "Text, fonts, colours, alignment, indent", icon: Paintbrush },
  { id: "insert", label: "Insert", hint: "Pictures, links, dividers and more", icon: Plus },
  { id: "table", label: "Table", hint: "Make or change a table", icon: TableIcon },
  { id: "comments", label: "Comments", hint: "Notes to yourself on your text", icon: MessageSquare },
  { id: "footnote", label: "Footnote", hint: "Add and edit footnotes", icon: Asterisk },
  { id: "export", label: "Export", hint: "Save this note as a file", icon: Download },
];
