import { createContext } from "react";

/** Opens the full-screen viewer on a picture, by its id. Provided by the editor. */
export const ImageViewerContext = createContext<(id: string) => void>(() => {});

export interface ViewerImage {
  id: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
}
