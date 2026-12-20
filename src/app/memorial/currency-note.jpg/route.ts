import { samuratCurrencyNoteBase64 } from "../currency-note-data";

export function GET() {
  const bytes = Buffer.from(samuratCurrencyNoteBase64, "base64");
  return new Response(bytes, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
