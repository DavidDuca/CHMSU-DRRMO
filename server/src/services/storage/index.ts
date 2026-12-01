import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { ApiError } from '../../utils/ApiError';

export interface StoredImage {
  url: string;
  publicId: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
}

/** Storage abstraction: Cloudinary today, replaceable later. */
export interface StorageProvider {
  upload(buffer: Buffer, opts: { folder: string }): Promise<StoredImage>;
  /** Deletes images. Returns the ids that could NOT be deleted (already-missing images count as deleted). */
  destroy(publicIds: string[]): Promise<void | { failed: string[] }>;
}

class CloudinaryStorage implements StorageProvider {
  private configured = false;

  private ensureConfigured() {
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      throw new ApiError(503, 'Image storage is not configured on the server.', 'STORAGE_NOT_CONFIGURED');
    }
    if (!this.configured) {
      cloudinary.config({
        cloud_name: env.CLOUDINARY_CLOUD_NAME,
        api_key: env.CLOUDINARY_API_KEY,
        api_secret: env.CLOUDINARY_API_SECRET,
        secure: true,
      });
      this.configured = true;
    }
  }

  upload(buffer: Buffer, opts: { folder: string }): Promise<StoredImage> {
    this.ensureConfigured();
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: opts.folder, resource_type: 'image', allowed_formats: ['jpg', 'jpeg', 'png', 'webp'], overwrite: false },
        (err, result) => {
          if (err || !result) return reject(err ?? new Error('Empty upload result'));
          resolve({
            url: result.secure_url,
            publicId: result.public_id,
            width: result.width,
            height: result.height,
            format: result.format,
            bytes: result.bytes,
          });
        },
      );
      stream.end(buffer);
    });
  }

  async destroy(publicIds: string[]): Promise<{ failed: string[] }> {
    if (publicIds.length === 0) return { failed: [] };
    this.ensureConfigured();
    const results = await Promise.allSettled(publicIds.map((id) => cloudinary.uploader.destroy(id, { invalidate: true })));
    const failed: string[] = [];
    results.forEach((r, i) => {
      // "not found" means it is already gone, which is the outcome we want
      if (r.status === 'rejected' || (r.value?.result !== 'ok' && r.value?.result !== 'not found')) {
        failed.push(publicIds[i]);
        logger.error({ publicId: publicIds[i], err: r.status === 'rejected' ? r.reason : r.value }, 'Failed to delete image');
      }
    });
    return { failed };
  }
}

let active: StorageProvider = new CloudinaryStorage();
export const getStorage = () => active;
/** Test seam / provider swap. */
export function setStorage(p: StorageProvider | null) {
  active = p ?? new CloudinaryStorage();
}

export async function uploadImages(
  files: Express.Multer.File[],
  folderSuffix: string,
): Promise<StoredImage[]> {
  const folder = `${env.CLOUDINARY_FOLDER}/${folderSuffix}`;
  const results = await Promise.allSettled(files.map((f) => getStorage().upload(f.buffer, { folder })));
  const ok = results.filter((r): r is PromiseFulfilledResult<StoredImage> => r.status === 'fulfilled').map((r) => r.value);
  const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
  if (failed) {
    // Roll back anything that did upload so no orphaned images remain
    await getStorage().destroy(ok.map((i) => i.publicId)).catch(() => undefined);
    if (failed.reason instanceof ApiError) throw failed.reason;
    logger.error({ err: failed.reason }, 'Image upload failed');
    throw new ApiError(502, 'Image upload failed. Please try again.', 'UPLOAD_FAILED');
  }
  return ok;
}
