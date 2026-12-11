import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { DEFAULT_IMAGE_ALIGN, DEFAULT_IMAGE_SIZE } from "@/lib/images/attrs";
import type { AddedImage } from "@/lib/images/service";

/** The pictures in a file drop or a paste. */
export function imageFilesFrom(data: DataTransfer | null | undefined): File[] {
  return Array.from(data?.files ?? []).filter((f) => f.type.startsWith("image/"));
}

/**
 * Puts pictures into the note as their own blocks: after the paragraph the cursor is in, or in place of an empty
 * paragraph. If `at` is given (a drop), the nearest block edge to that position is used. Returns false if they didn't fit.
 */
export function insertImages(editor: Editor, images: AddedImage[], at?: number): boolean {
  if (images.length === 0) return false;
  const { doc, selection } = editor.state;
  let from: number;
  let to: number;

  if (at !== undefined) {
    const $at = doc.resolve(Math.max(0, Math.min(at, doc.content.size)));
    from = to = $at.parent.isTextblock ? $at.after() : $at.pos;
  } else {
    const $to = selection.$to;
    if ($to.parent.isTextblock) {
      if (selection.empty && $to.parent.content.size === 0) {
        from = $to.before();
        to = $to.after();
      } else {
        from = to = $to.after();
      }
    } else {
      from = to = selection.to;
    }
  }

  const content: object[] = images.map((i) => ({
    type: "noteImage",
    attrs: { id: i.id, width: i.width, height: i.height, size: DEFAULT_IMAGE_SIZE, align: DEFAULT_IMAGE_ALIGN, alt: "", caption: "", blur: i.blur },
  }));
  // Leave somewhere to keep typing if the pictures end the note (or the section they are in).
  if (!doc.resolve(to).nodeAfter) content.push({ type: "paragraph" });

  return editor.chain().focus().insertContentAt({ from, to }, content).run();
}

export interface ViewerPicture {
  id: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
}

/** Every picture in the note, in reading order, for the full-screen viewer. */
export function collectPictures(doc: PMNode): ViewerPicture[] {
  const out: ViewerPicture[] = [];
  doc.descendants((node) => {
    if (node.type.name === "noteImage" && node.attrs.id) {
      out.push({ id: node.attrs.id, alt: node.attrs.alt, caption: node.attrs.caption, width: node.attrs.width, height: node.attrs.height });
    }
  });
  return out;
}
