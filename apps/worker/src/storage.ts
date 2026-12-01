import { HttpError } from "./errors";

export interface StoredFile { url: string; id: string }

/** Storage port: business logic never touches KV (or any other provider) directly. */
export interface FileStorage {
  storeImage(bytes: Uint8Array, contentType: string, ownerId: string): Promise<StoredFile>;
  read(id: string): Promise<{ bytes: Uint8Array; contentType: string } | null>;
  /** Removes one stored file (e.g. a replaced logo). */
  delete(id: string): Promise<void>;
  /** Removes every file a user uploaded (account deletion). */
  deleteByOwner(ownerId: string): Promise<void>;
}

export const MAX_IMAGE_BYTES = 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];
const FILE_ID = /^[0-9a-f]{32}$/;

export function hasImageSignature(bytes: Uint8Array, type: string): boolean {
  const at = (i: number, ...v: number[]) => v.every((b, k) => bytes[i + k] === b);
  switch (type) {
    case "image/png": return bytes.length > 8 && at(0, 137, 80, 78, 71, 13, 10, 26, 10);
    case "image/jpeg": return bytes.length > 3 && at(0, 0xff, 0xd8, 0xff);
    case "image/webp": return bytes.length > 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50);
    default: return false;
  }
}

export function validateImage(bytes: Uint8Array, declaredType: string): string {
  const type = declaredType.toLowerCase();
  if (!ALLOWED.includes(type)) throw new HttpError(400, "VALIDATION_ERROR", "Upload a PNG, JPEG, or WebP image.");
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES || !hasImageSignature(bytes, type))
    throw new HttpError(400, "VALIDATION_ERROR", "Upload a valid PNG, JPEG, or WebP image smaller than 1 MB.");
  return type;
}

/** Cloudflare Workers KV implementation (free tier: 1 GB, no payment method required). */
export class KvFileStorage implements FileStorage {
  constructor(private kv: KVNamespace | undefined) {}

  async storeImage(bytes: Uint8Array, contentType: string, ownerId: string): Promise<StoredFile> {
    if (!this.kv) throw new HttpError(503, "LOGO_STORAGE_UNAVAILABLE", "Logo uploads are not configured yet.");
    const type = validateImage(bytes, contentType);
    // Generated, unguessable name: the client-supplied file name is never used.
    const id = crypto.randomUUID().replace(/-/g, "");
    await this.kv.put(id, bytes, { metadata: { contentType: type, ownerId } });
    return { id, url: `/api/v1/files/${id}` };
  }

  async delete(id: string): Promise<void> {
    if (this.kv && FILE_ID.test(id)) await this.kv.delete(id);
  }

  async deleteByOwner(ownerId: string): Promise<void> {
    if (!this.kv) return;
    let cursor: string | undefined;
    do {
      const page = await this.kv.list<{ ownerId?: string }>({ cursor, limit: 1000 });
      await Promise.all(page.keys.filter(k => k.metadata?.ownerId === ownerId).map(k => this.kv!.delete(k.name)));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }

  async read(id: string) {
    if (!this.kv || !FILE_ID.test(id)) return null;
    const { value, metadata } = await this.kv.getWithMetadata<{ contentType?: string }>(id, "arrayBuffer");
    if (!value) return null;
    const contentType = metadata?.contentType;
    return contentType && ALLOWED.includes(contentType) ? { bytes: new Uint8Array(value), contentType } : null;
  }
}

/** Extracts the stored-file id from a logo URL we generated; anything else is ignored (no SSRF). */
export function fileIdFromUrl(url: string | null | undefined): string | null {
  const m = /^\/api\/v1\/files\/([0-9a-f]{32})$/.exec(url ?? "");
  return m ? m[1] : null;
}
