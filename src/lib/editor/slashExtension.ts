import { Extension, type Editor, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { OPEN_SYMBOLS, type SlashId } from "./slashItems";

/** What the "/" menu needs to know while it is open. */
export interface SlashState {
  query: string;
  rect: DOMRect | null;
  inTable: boolean;
  /** Removes the typed "/..." and makes the chosen block. */
  pick: (id: SlashId) => void;
}

interface Options {
  onChange: (state: SlashState | null) => void;
  /** Gets arrow keys, Enter and Escape while the menu is open. Return true when the key was used. */
  onKey: (event: KeyboardEvent) => boolean;
  /** The menu can be switched off in the settings. */
  isEnabled: () => boolean;
  /** Things only the page can do. */
  onPicture: () => void;
}

/** Makes the block for a menu item, in place of the typed "/...". */
export function applySlash(editor: Editor, id: SlashId, range: Range, opts: Pick<Options, "onPicture">) {
  const chain = editor.chain().focus().deleteRange(range);
  switch (id) {
    case "h1": chain.toggleHeading({ level: 1 }).run(); break;
    case "h2": chain.toggleHeading({ level: 2 }).run(); break;
    case "h3": chain.toggleHeading({ level: 3 }).run(); break;
    case "paragraph": chain.setParagraph().run(); break;
    case "bullet": chain.toggleBulletList().run(); break;
    case "numbered": chain.toggleOrderedList().run(); break;
    case "checklist": chain.toggleTaskList().run(); break;
    case "quote": chain.toggleBlockquote().run(); break;
    case "divider": chain.setHorizontalRule().run(); break;
    case "code": chain.toggleCodeBlock().run(); break;
    case "table": chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); break;
    case "picture": chain.run(); opts.onPicture(); break;
    case "symbol": chain.run(); window.dispatchEvent(new Event(OPEN_SYMBOLS)); break;
    case "notelink": chain.insertContent("[[").run(); break; // opens the note menu
  }
}

/** Typing "/" at the start of a line, or after a space, opens a menu of blocks to insert. */
export const SlashMenu = Extension.create<Options>({
  name: "slashMenu",

  addOptions() {
    return { onChange: () => {}, onKey: () => false, isEnabled: () => true, onPicture: () => {} };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      Suggestion({
        editor: this.editor,
        pluginKey: new PluginKey("slashMenu"),
        char: "/",
        allowSpaces: false,
        allowedPrefixes: [" "],
        allow: ({ state, range }) => {
          if (!options.isEnabled()) return false;
          const $from = state.doc.resolve(range.from);
          return !($from.parent.type.spec.code || $from.marks().some((m) => m.type.spec.code));
        },
        command: ({ editor, range, props }) => applySlash(editor, props.id as SlashId, range, options),
        render: () => {
          const toState = (p: SuggestionProps): SlashState => {
            const $from = p.editor.state.doc.resolve(p.range.from);
            let inTable = false;
            for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "table") inTable = true;
            return { query: p.query, rect: p.clientRect?.() ?? null, inTable, pick: (id) => p.command({ id }) };
          };
          return {
            onStart: (p) => options.onChange(toState(p)),
            onUpdate: (p) => options.onChange(toState(p)),
            onKeyDown: ({ event }) => options.onKey(event),
            onExit: () => options.onChange(null),
          };
        },
      }),
    ];
  },
});
