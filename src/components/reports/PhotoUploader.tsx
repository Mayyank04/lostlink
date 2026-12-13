'use client';

import React, { useState, useRef } from 'react';
import { UploadCloud, Camera, X, RefreshCw, AlertCircle, Lock } from 'lucide-react';

interface PhotoUploaderProps {
  images: string[];
  onChange: (images: string[]) => void;
  maxImages?: number;
  label?: string;
  helperText?: string;
  isPrivate?: boolean;
  prefix?: string;
}

interface PendingUpload {
  id: string;
  file: File;
  name: string;
  progress: number;
  error?: string;
  xhr?: XMLHttpRequest;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const PUBLIC_MAX_DIMENSION = 1280; // Section 27: ~1280px long edge, ~100-200 KB average
const PRIVATE_MAX_DIMENSION = 1800; // Preserve higher detail for private ownership evidence

/**
 * Resizes and re-encodes an image on an HTML canvas, reducing bandwidth (100-200 KB target)
 * and stripping EXIF/GPS camera metadata before upload.
 */
async function compressAndStripExif(file: File, isPrivate = false): Promise<File> {
  if (typeof window === 'undefined' || !ALLOWED_TYPES.has(file.type)) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = isPrivate ? PRIVATE_MAX_DIMENSION : PUBLIC_MAX_DIMENSION;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      // Prefer WebP for smaller footprint when supported; fall back to JPEG cleanly
      const supportsWebp = canvas.toDataURL('image/webp').startsWith('data:image/webp');
      const outputType = isPrivate
        ? file.type === 'image/png'
          ? 'image/png'
          : 'image/jpeg'
        : supportsWebp
        ? 'image/webp'
        : 'image/jpeg';
      const quality = isPrivate ? 0.88 : 0.76;
      const ext = outputType === 'image/webp' ? '.webp' : outputType === 'image/png' ? '.png' : '.jpg';

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const cleanName = file.name.replace(/\.[^.]+$/, ext);
          resolve(new File([blob], cleanName, { type: outputType }));
        },
        outputType,
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export const PhotoUploader: React.FC<PhotoUploaderProps> = ({
  images,
  onChange,
  maxImages = 3,
  label = 'Item Photographs (Optional)',
  helperText = 'Upload up to 3 clear JPEG, PNG, or WebP images (max 5 MB each). Images are compressed to ~1280px and GPS/EXIF metadata is stripped automatically.',
  isPrivate = false,
  prefix = 'items',
}) => {
  const [dragOver, setDragOver] = useState(false);
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const imagesRef = useRef<string[]>(images);
  imagesRef.current = images;

  const updatePending = (id: string, patch: Partial<PendingUpload>) => {
    setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  };

  const removePending = (id: string) => {
    setUploads((prev) => prev.filter((u) => u.id !== id));
  };

  const uploadSingleFile = async (rawFile: File, existingPendingId?: string) => {
    setUploadError(null);

    const lowerName = rawFile.name.toLowerCase();
    if (lowerName.endsWith('.heic') || lowerName.endsWith('.heif') || rawFile.type === 'image/heic' || rawFile.type === 'image/heif') {
      setUploadError(
        `"${rawFile.name}" is in Apple HEIC format. On iPhone/iPad, select "Most Compatible" (JPEG) in Camera settings or share/export as JPEG before uploading.`
      );
      return;
    }

    if (!ALLOWED_TYPES.has(rawFile.type)) {
      setUploadError(`"${rawFile.name}" is not a supported image format. Please use JPEG, PNG, or WebP.`);
      return;
    }

    const pendingId = existingPendingId || `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!existingPendingId) {
      setUploads((prev) => [
        ...prev,
        { id: pendingId, file: rawFile, name: rawFile.name, progress: 5 },
      ]);
    } else {
      updatePending(pendingId, { progress: 5, error: undefined });
    }

    try {
      const processedFile = await compressAndStripExif(rawFile, isPrivate);
      if (processedFile.size > MAX_UPLOAD_BYTES) {
        updatePending(pendingId, {
          error: 'Image exceeds 5 MB limit even after compression.',
          progress: 0,
        });
        return;
      }

      updatePending(pendingId, { progress: 15 });

      // Step 1: Request authorized direct-to-storage upload grant
      const presignRes = await fetch('/api/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: processedFile.name,
          contentType: processedFile.type,
          sizeBytes: processedFile.size,
          isPrivate,
          prefix,
        }),
      });

      const presignData = await presignRes.json().catch(() => ({}));
      if (!presignRes.ok || !presignData.grant) {
        throw new Error(presignData.error || 'Could not authorize image upload.');
      }

      const grant = presignData.grant as {
        mode: 'supabase_signed' | 's3_presigned' | 'server_upload';
        uploadUrl: string;
        method: 'PUT' | 'POST';
        accessUrl: string;
      };

      // Step 2: Upload via XHR for real progress and cancellation support
      const finalUrl = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        updatePending(pendingId, { xhr, progress: 25 });

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable) {
            const pct = Math.min(95, Math.round(25 + (evt.loaded / evt.total) * 70));
            updatePending(pendingId, { progress: pct });
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            if (grant.mode === 'server_upload') {
              try {
                const body = JSON.parse(xhr.responseText);
                if (body?.url) {
                  resolve(body.url);
                  return;
                }
              } catch {
                // fallback
              }
            }
            resolve(grant.accessUrl);
          } else {
            let errMsg = `Upload failed (HTTP ${xhr.status})`;
            try {
              const parsed = JSON.parse(xhr.responseText);
              if (parsed?.error) errMsg = parsed.error;
            } catch {
              // ignore
            }
            reject(new Error(errMsg));
          }
        };

        xhr.onerror = () => reject(new Error('Network error while uploading image.'));
        xhr.onabort = () => reject(new Error('CANCELLED'));

        if (grant.mode === 'server_upload') {
          const formData = new FormData();
          formData.append('file', processedFile);
          formData.append('isPrivate', String(isPrivate));
          formData.append('prefix', prefix);
          xhr.open('POST', grant.uploadUrl);
          xhr.send(formData);
        } else {
          xhr.open(grant.method || 'PUT', grant.uploadUrl);
          xhr.setRequestHeader('Content-Type', processedFile.type);
          xhr.send(processedFile);
        }
      });

      removePending(pendingId);
      if (imagesRef.current.length < maxImages) {
        const next = [...imagesRef.current, finalUrl];
        imagesRef.current = next;
        onChange(next);
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        removePending(pendingId);
        return;
      }
      updatePending(pendingId, {
        progress: 0,
        error: err instanceof Error ? err.message : 'Upload failed',
        xhr: undefined,
      });
    }
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remainingSlots = Math.max(0, maxImages - images.length - uploads.length);
    const chosen = Array.from(fileList).slice(0, remainingSlots);
    chosen.forEach((file) => {
      void uploadSingleFile(file);
    });
  };

  const handleCancelUpload = (item: PendingUpload) => {
    item.xhr?.abort();
    removePending(item.id);
  };

  const handleRemove = (index: number) => {
    onChange(images.filter((_, i) => i !== index));
  };

  const canAddMore = images.length + uploads.length < maxImages;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          {isPrivate && <Lock className="w-3.5 h-3.5 text-amber-600" />}
          <span>
            {label} ({images.length}/{maxImages})
          </span>
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {images.map((img, index) => (
          <div
            key={`${img}-${index}`}
            className="relative h-28 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden group bg-slate-100 dark:bg-slate-800"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img}
              alt={`Uploaded image ${index + 1}`}
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => handleRemove(index)}
              className="absolute top-1.5 right-1.5 p-1 rounded-full bg-slate-900/80 text-white hover:bg-rose-600 transition-colors"
              aria-label={`Remove image ${index + 1}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        {uploads.map((item) => (
          <div
            key={item.id}
            className="relative h-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2.5 flex flex-col justify-between"
          >
            <div className="flex items-start justify-between gap-1">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate">
                {item.name}
              </span>
              <button
                type="button"
                onClick={() => handleCancelUpload(item)}
                className="p-0.5 rounded text-slate-400 hover:text-rose-600"
                aria-label="Cancel upload"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {item.error ? (
              <div className="space-y-1.5">
                <p className="text-[10px] text-rose-600 dark:text-rose-400 line-clamp-2 leading-tight">
                  {item.error}
                </p>
                <button
                  type="button"
                  onClick={() => void uploadSingleFile(item.file, item.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
                >
                  <RefreshCw className="w-3 h-3" /> Retry
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-brandTeal-600 transition-all duration-150"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
                <p className="text-[10px] font-mono text-slate-500 tabular-nums">
                  Uploading {item.progress}%
                </p>
              </div>
            )}
          </div>
        ))}

        {canAddMore && (
          <>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFilesSelected(e.dataTransfer.files);
              }}
              className={`h-28 rounded-xl border-2 border-dashed flex flex-col items-center justify-center p-3 cursor-pointer transition-colors ${
                dragOver
                  ? 'border-brandTeal-600 bg-brandTeal-50/50 dark:bg-brandTeal-950/20'
                  : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 bg-slate-50/50 dark:bg-slate-900/50'
              }`}
            >
              <UploadCloud className="w-5 h-5 text-slate-500 mb-1" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 text-center">
                Upload Photo
              </span>
              <span className="text-[10px] text-slate-500">JPEG, PNG, WebP (5 MB)</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple={maxImages - images.length > 1}
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>

            <label className="sm:hidden h-28 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-slate-400 bg-slate-50/50 dark:bg-slate-900/50 flex flex-col items-center justify-center p-3 cursor-pointer transition-colors">
              <Camera className="w-5 h-5 text-brandTeal-600 dark:text-brandTeal-400 mb-1" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 text-center">
                Take Photo
              </span>
              <span className="text-[10px] text-slate-500">Rear camera</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </>
        )}
      </div>

      {uploadError && (
        <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{uploadError}</span>
        </div>
      )}

      {helperText && (
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {helperText}
        </p>
      )}
    </div>
  );
};
