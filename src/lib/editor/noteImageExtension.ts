import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { NoteImageView } from "@/components/editor/NoteImageView";
import { imageUrl } from "@/lib/images/codec";
import {
  DEFAULT_IMAGE_ALIGN, DEFAULT_IMAGE_SIZE, cleanAlign, cleanBlur, cleanDimension, cleanId, cleanSize, cleanText, readImageAttrs,
  MAX_ALT, MAX_CAPTION,
} from "@/lib/images/attrs";

/**
 * A picture in a note. The picture itself is a separate file in Google Drive; the note only remembers its id, its
 * shape, how it is shown, and its caption and description. Everything is checked when it is read back in.
 */
export const NoteImage = Node.create({
  name: "noteImage",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      id: { default: null, parseHTML: (el) => cleanId(el.getAttribute("data-note-image")), renderHTML: (a) => ({ "data-note-image": a.id }) },
      width: { default: 1200, parseHTML: (el) => cleanDimension(el.getAttribute("data-w"), 1200), renderHTML: (a) => ({ "data-w": String(a.width) }) },
      height: { default: 800, parseHTML: (el) => cleanDimension(el.getAttribute("data-h"), 800), renderHTML: (a) => ({ "data-h": String(a.height) }) },
      size: { default: DEFAULT_IMAGE_SIZE, parseHTML: (el) => cleanSize(el.getAttribute("data-size")), renderHTML: (a) => ({ "data-size": cleanSize(a.size) }) },
      align: { default: DEFAULT_IMAGE_ALIGN, parseHTML: (el) => cleanAlign(el.getAttribute("data-align")), renderHTML: (a) => ({ "data-align": cleanAlign(a.align) }) },
      blur: { default: "", parseHTML: (el) => cleanBlur(el.getAttribute("data-blur")), renderHTML: (a) => (cleanBlur(a.blur) ? { "data-blur": a.blur } : {}) },
      alt: { default: "", parseHTML: (el) => cleanText(el.querySelector("img")?.getAttribute("alt"), MAX_ALT), renderHTML: () => ({}) },
      caption: { default: "", parseHTML: (el) => cleanText(el.querySelector("figcaption")?.textContent, MAX_CAPTION), renderHTML: () => ({}) },
    };
  },

  parseHTML() {
    return [{ tag: "figure[data-note-image]", getAttrs: (el) => (readImageAttrs(el as Element) ? null : false) }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { id, alt, caption, width, height } = node.attrs;
    return [
      "figure",
      mergeAttributes({ class: "note-image" }, HTMLAttributes),
      ["img", { src: id ? imageUrl(id) : "", alt: alt ?? "", width: String(width), height: String(height), loading: "lazy" }],
      ...(caption ? ([["figcaption", {}, caption]] as const) : []),
    ];
  },

  renderText({ node }) {
    return node.attrs.caption || node.attrs.alt || "";
  },

  addNodeView() {
    return ReactNodeViewRenderer(NoteImageView);
  },
});
