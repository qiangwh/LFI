import type { DocumentKind } from "../types";
import { File, FileImage, FilePdf } from "./Icons";

export function FileTypeIcon({ kind, size = 22 }: { kind: DocumentKind; size?: number }) {
  if (kind === "pdf") return <FilePdf size={size} weight="duotone" aria-hidden="true" />;
  if (kind === "image") return <FileImage size={size} weight="duotone" aria-hidden="true" />;
  return <File size={size} weight="duotone" aria-hidden="true" />;
}
