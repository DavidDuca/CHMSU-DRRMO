import multer from 'multer';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { ALLOWED_MIME_TYPES, detectImageType } from '../utils/imageValidation';

/** Memory storage: files are streamed to Cloudinary, never written to Render's ephemeral disk. */
const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_IMAGE_SIZE_MB * 1024 * 1024, files: env.MAX_IMAGES_PER_REPORT },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      return cb(ApiError.badRequest('Only JPEG, PNG, or WebP images are allowed.'));
    }
    cb(null, true);
  },
});

export const uploadPhotos = photoUpload.array('photos', env.MAX_IMAGES_PER_REPORT);
export const uploadPhoto = photoUpload.single('photo');

/** Second line of defence: verify the real file signature matches an allowed image type. */
export function assertValidImages(files: Express.Multer.File[] | undefined, opts: { min: number }): Express.Multer.File[] {
  const list = files ?? [];
  if (list.length < opts.min) {
    throw ApiError.badRequest(opts.min === 1 ? 'At least one photo is required.' : 'Photos are required.');
  }
  if (list.length > env.MAX_IMAGES_PER_REPORT) {
    throw ApiError.badRequest(`You can upload at most ${env.MAX_IMAGES_PER_REPORT} photos.`);
  }
  for (const f of list) {
    const real = detectImageType(f.buffer);
    if (!real) throw ApiError.badRequest(`"${f.originalname}" is not a valid JPEG, PNG, or WebP image.`);
  }
  return list;
}
