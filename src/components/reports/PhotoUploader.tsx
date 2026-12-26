'use client';

import React, { useState, useRef } from 'react';
import { UploadCloud, Camera, X, RefreshCw, AlertCircle, Lock } from 'lucide-react';
import { ProgressBar } from '@/components/ui/Progress';

export interface PhotoUploaderProps {
  images: string[];
  onChange: (images: string[]) => void;
  maxImages?: number;
  label?: string;
  helperText?: string;
  isPrivate?: boolean;
  prefix?: string;
  collegeId?: string;
  onUploadedMeta?: (meta: { url: string; objectKey: string }) => void;
  customUploadHandler?: (file: File, onProgress: (pct: number) => void) => Promise<string>;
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
const PUBLIC_MAX_DIMENSION = 1280;
const PRIVATE_MAX_DIMENSION = 1800;

/**
 * Resizes and re-encodes an image on an HTML canvas, reducing bandwidth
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
      const supportsWebp = canvas.toDataURL('image/webp').startsWith('data:image/webp');
      const outputType = isPrivate
        ? file.type === 'image/png'
          ? 'image/png'
          : 'image/jpeg'
        : supportsWebp
        ? 'image/webp'
        : 'image/jpeg';
      const quality = isPrivate ? 0.88 : 0.76;
      const ext =
        outputType === 'image/webp' ? '.webp' : outputType === 'image/png' ? '.png' : '.jpg';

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
  label = 'Item photographs (optional)',
  helperText = 'Upload up to 3 clear JPEG, PNG, or WebP images (max 5 MB each). Photos are compressed and camera GPS/EXIF metadata is stripped automatically.',
  isPrivate = false,
  prefix = 'items',
  collegeId,
  onUploadedMeta,
  customUploadHandler,
}) => {
  const [dragOver, setDragOver] = useState(false);
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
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
    if (
      lowerName.endsWith('.heic') ||
      lowerName.endsWith('.heif') ||
      rawFile.type === 'image/heic' ||
      rawFile.type === 'image/heif'
    ) {
      setUploadError(
        `"${rawFile.name}" is in Apple HEIC format. Export as JPEG or enable "Most Compatible" in Camera settings before uploading.`
      );
      return;
    }

    if (!ALLOWED_TYPES.has(rawFile.type)) {
      setUploadError(`"${rawFile.name}" is not a supported image format. Use JPEG, PNG, or WebP.`);
      return;
    }

    const pendingId =
      existingPendingId || `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!existingPendingId) {
      setUploads((prev) => [
        ...prev,
        { id: pendingId, file: rawFile, name: rawFile.name, progress: 5 },
      ]);
    } else {
      updatePending(pendingId, { progress: 5, error: undefined });
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      updatePending(pendingId, {
        progress: 0,
        error: 'You are offline — reconnect and tap Retry to upload this photo.',
      });
      return;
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

      if (customUploadHandler) {
        const previewUrl = await customUploadHandler(processedFile, (pct) => {
          updatePending(pendingId, { progress: pct });
        });
        removePending(pendingId);
        if (imagesRef.current.length < maxImages) {
          const next = [...imagesRef.current, previewUrl];
          imagesRef.current = next;
          onChange(next);
        }
        return;
      }

      updatePending(pendingId, { progress: 15 });

      const presignRes = await fetch('/api/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: processedFile.name,
          contentType: processedFile.type,
          fileSize: processedFile.size,
          isPrivate,
          prefix,
          ...(collegeId ? { collegeId } : {}),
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
        objectKey: string;
        accessUrl: string;
      };

      const uploadedResult = await new Promise<{ url: string; objectKey: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        updatePending(pendingId, { xhr, progress: 25 });

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable) {
            const pct = Math.min(90, Math.round(25 + (evt.loaded / evt.total) * 65));
            updatePending(pendingId, { progress: pct });
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            if (grant.mode === 'server_upload') {
              try {
                const body = JSON.parse(xhr.responseText);
                if (body?.url) {
                  resolve({ url: body.url, objectKey: body.key || grant.objectKey });
                  return;
                }
              } catch {
                // fallback
              }
            }
            resolve({ url: grant.accessUrl, objectKey: grant.objectKey });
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
          if (collegeId) formData.append('collegeId', collegeId);
          xhr.open('POST', grant.uploadUrl);
          xhr.send(formData);
        } else {
          xhr.open(grant.method || 'PUT', grant.uploadUrl);
          xhr.setRequestHeader('Content-Type', processedFile.type);
          xhr.send(processedFile);
        }
      });

      // For direct presigned uploads, verify image magic bytes on the server before accepting
      if (grant.mode !== 'server_upload') {
        updatePending(pendingId, { progress: 95 });
        const confirmRes = await fetch('/api/uploads/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            objectKey: uploadedResult.objectKey,
            isPrivate,
            ...(collegeId ? { collegeId } : {}),
          }),
        });
        if (!confirmRes.ok) {
          const confirmErr = await confirmRes.json().catch(() => ({}));
          throw new Error(confirmErr.error || 'Uploaded image failed verification.');
        }
      }

      removePending(pendingId);
      if (imagesRef.current.length < maxImages) {
        onUploadedMeta?.(uploadedResult);
        const next = [...imagesRef.current, uploadedResult.url];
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
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-[var(--ll-ink)] inline-flex items-center gap-1.5">
          {isPrivate && <Lock className="w-3.5 h-3.5 text-[var(--ll-warning)]" aria-hidden="true" />}
          <span>{label}</span>
        </span>
        <span className="font-mono text-[12px] text-[var(--ll-ink-muted)] tabular-nums">
          {images.length}/{maxImages}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {images.map((img, index) => (
          <div
            key={`${img}-${index}`}
            className="relative h-28 rounded-xl border border-[var(--ll-border)] overflow-hidden group bg-[var(--ll-surface-subtle)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img}
              alt={`Uploaded image ${index + 1}`}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => handleRemove(index)}
              className="absolute top-1.5 right-1.5 h-9 w-9 rounded-full bg-[#111713]/85 text-white hover:bg-[#B91C1C] transition-colors flex items-center justify-center"
              aria-label={`Remove image ${index + 1}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}

        {uploads.map((item) => (
          <div
            key={item.id}
            className="relative h-28 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-3 flex flex-col justify-between"
          >
            <div className="flex items-start justify-between gap-1.5">
              <span className="text-[12px] font-medium text-[var(--ll-ink)] truncate">
                {item.name}
              </span>
              <button
                type="button"
                onClick={() => handleCancelUpload(item)}
                className="h-8 w-8 -mr-1.5 -mt-1.5 rounded-lg flex items-center justify-center text-[var(--ll-ink-muted)] hover:text-[var(--ll-danger)] shrink-0"
                aria-label="Cancel upload"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {item.error ? (
              <div className="space-y-1.5">
                <p className="text-[12px] text-[var(--ll-danger)] line-clamp-2 leading-snug">
                  {item.error}
                </p>
                <button
                  type="button"
                  onClick={() => void uploadSingleFile(item.file, item.id)}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" /> Retry
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <ProgressBar value={item.progress} size="sm" label={`Uploading ${item.name}`} />
                <p className="text-[12px] font-mono text-[var(--ll-ink-muted)] tabular-nums">
                  {item.progress}%
                </p>
              </div>
            )}
          </div>
        ))}

        {canAddMore && (
          <>
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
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
                  ? 'border-[#163D30] dark:border-[#DAF69A] bg-[var(--ll-info-bg)]'
                  : 'border-[var(--ll-border-strong)] hover:border-[#163D30] dark:hover:border-[#DAF69A] bg-[var(--ll-surface-subtle)]/60'
              }`}
            >
              <UploadCloud className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A] mb-1.5" aria-hidden="true" />
              <span className="text-[13px] font-semibold text-[var(--ll-ink)] text-center">
                Upload photo
              </span>
              <span className="text-[12px] text-[var(--ll-ink-muted)]">JPEG, PNG, WebP</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple={maxImages - images.length > 1}
                className="sr-only"
                tabIndex={-1}
                aria-label="Choose image files to upload"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            <label className="sm:hidden h-28 rounded-xl border-2 border-dashed border-[var(--ll-border-strong)] hover:border-[#163D30] dark:hover:border-[#DAF69A] bg-[var(--ll-surface-subtle)]/60 flex flex-col items-center justify-center p-3 cursor-pointer transition-colors">
              <Camera className="w-5 h-5 text-[#163D30] dark:text-[#DAF69A] mb-1.5" aria-hidden="true" />
              <span className="text-[13px] font-semibold text-[var(--ll-ink)] text-center">
                Take photo
              </span>
              <span className="text-[12px] text-[var(--ll-ink-muted)]">Rear camera</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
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
        <div
          role="alert"
          className="flex items-start gap-2.5 text-[13px] text-[var(--ll-danger)] bg-[var(--ll-danger-bg)] border border-[var(--ll-danger-border)] rounded-xl px-3.5 py-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{uploadError}</span>
        </div>
      )}

      {helperText && (
        <p className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">{helperText}</p>
      )}
    </div>
  );
};
