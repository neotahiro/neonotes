import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";

/** What the "@" menu needs to know while it is open. */
export interface CiteSuggestState {
  query: string;
  rect: DOMRect | null;
  /** Replaces the typed "@..." with a citation of this source: (Smith, 2021) or, narrative, Smith (2021). */
  pick: (sourceId: string, mode: "paren" | "narr") => void;
}

interface Options {
  onChange: (state: CiteSuggestState | null) => void;
  /** Gets arrow keys, Enter and Escape while the menu is open. Return true when the key was used. */
  onKey: (event: KeyboardEvent) => boolean;
  /** Lets the editor turn the menu off, for instance when there are no sources yet. */
  isEnabled: () => boolean;
  /** Puts the citation in the note. */
  insert: (sourceId: string, mode: "paren" | "narr") => void;
}

/** Typing "@" at the start of a word opens a menu of your sources. */
export const CiteSuggestion = Extension.create<Options>({
  name: "citeSuggestion",

  addOptions() {
    return { onChange: () => {}, onKey: () => false, isEnabled: () => true, insert: () => {} };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      Suggestion({
        editor: this.editor,
        pluginKey: new PluginKey("citeMenu"),
        char: "@",
        // A space ends the search, so "meet @ noon" and e-mail addresses are left alone.
        allowSpaces: false,
        allowedPrefixes: [" ", "(", "["],
        startOfLine: false,
        allow: () => options.isEnabled(),
        command: ({ editor, range, props }) => {
          editor.chain().focus().deleteRange(range).run();
          options.insert(props.id as string, props.mode as "paren" | "narr");
        },
        render: () => {
          const toState = (p: SuggestionProps): CiteSuggestState => ({
            query: p.query,
            rect: p.clientRect?.() ?? null,
            pick: (id, mode) => p.command({ id, mode }),
          });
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
