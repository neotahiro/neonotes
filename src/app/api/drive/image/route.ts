import { NextRequest } from "next/server";
import { BadRequestError } from "@/lib/drive/drive";
import { json, withDrive } from "@/lib/drive/http";
import { readImage, storeImage } from "@/lib/drive/images";
import { IMAGE_ID_RE, MAX_IMAGE_BYTES } from "@/lib/images/codec";

export const dynamic = "force-dynamic";

/** A picture. Its id never changes what it shows, so browsers may keep it for good. */
export function GET(req: NextRequest) {
  return withDrive(req, false, async ({ token }) => {
    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (!IMAGE_ID_RE.test(id)) return json({ error: "Bad request" }, 400);
    const image = await readImage(token, id);
    if (!image) return json({ error: "Not found" }, 404);
    return new Response(image.bytes, {
      headers: {
        "Content-Type": image.mime,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        // Even if something odd got served here, it could not run anything.
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  });
}

/** Saves a picture sent as the raw request body. */
export function POST(req: NextRequest) {
  return withDrive(req, true, async ({ token, rootId }) => {
    const declared = Number(req.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) throw new BadRequestError("That picture is too big");
    const bytes = new Uint8Array(await req.arrayBuffer());
    const claimed = req.headers.get("x-image-id");
    if (claimed !== null && !IMAGE_ID_RE.test(claimed)) throw new BadRequestError("Bad picture id");
    const num = (name: string) => {
      const n = Number(req.headers.get(name));
      return Number.isInteger(n) && n > 0 && n <= 20000 ? n : null;
    };
    const width = num("x-image-width");
    const height = num("x-image-height");
    return json(await storeImage(token, rootId, bytes, claimed, width && height ? { width, height } : undefined));
  });
}
