import { Extension, type CommandProps } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    caption: {
      /** Turns the paragraphs in the selection into small, muted caption text (or back into normal text). */
      setCaption: (on: boolean) => ReturnType;
    };
  }
}

/** A "Caption" paragraph style: smaller, quieter text for picture and table captions. Saved as data-caption="true". */
export const Caption = Extension.create({
  name: "caption",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          caption: {
            default: false,
            parseHTML: (el) => el.getAttribute("data-caption") === "true",
            renderHTML: (attrs) => (attrs.caption ? { "data-caption": "true" } : {}),
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setCaption: (on: boolean) => ({ state, dispatch }: CommandProps) => {
        const { from, to } = state.selection;
        const tr = state.tr;
        let changed = false;
        state.doc.nodesBetween(from, to, (node, pos) => {
          if (node.type.name !== "paragraph") return true;
          if (Boolean(node.attrs.caption) !== on) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, caption: on });
            changed = true;
          }
          return false;
        });
        if (changed && dispatch) dispatch(tr);
        return changed;
      },
    };
  },
});
