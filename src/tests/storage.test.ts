import { describe, it, expect } from 'vitest';
import { uploadFile } from '@/lib/storage/objectStorage';

describe('Object Storage Security & Uploads', () => {
  it('accepts valid JPEG and PNG buffers within size limits and generates randomized keys', async () => {
    const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const result = await uploadFile({
      buffer: jpegBuffer,
      filename: 'sample_macbook_photo.jpg',
      contentType: 'image/jpeg',
    });

    expect(result.url).toBeDefined();
    expect(result.key).toMatch(/\.jpg$/);
    // Randomized object key must not leak user-supplied original filename
    expect(result.key).not.toContain('sample_macbook_photo');
    expect(result.size).toBe(jpegBuffer.length);
  });

  it('rejects disallowed file types such as executables and scripts', async () => {
    const scriptBuffer = Buffer.from('malicious-payload');
    await expect(
      uploadFile({
        buffer: scriptBuffer,
        filename: 'malware.sh',
        contentType: 'application/x-sh',
      })
    ).rejects.toThrow(/Unsupported file type/);

    await expect(
      uploadFile({
        buffer: scriptBuffer,
        filename: 'invoice.pdf',
        contentType: 'application/pdf',
      })
    ).rejects.toThrow(/Unsupported file type/);
  });

  it('rejects files exceeding the 5MB size threshold', async () => {
    // 6 MB buffer > 5MB cap
    const largeBuffer = Buffer.alloc(6 * 1024 * 1024);
    largeBuffer[0] = 0x89;
    largeBuffer[1] = 0x50;
    largeBuffer[2] = 0x4e;
    largeBuffer[3] = 0x47;
    await expect(
      uploadFile({
        buffer: largeBuffer,
        filename: 'huge_camera_raw.png',
        contentType: 'image/png',
      })
    ).rejects.toThrow(/exceeds 5MB limit/);
  });

  it('neutralizes dangerous filenames and prevents path traversal via randomized keys', async () => {
    const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const result = await uploadFile({
      buffer: jpegBuffer,
      filename: '../../../../secret_config.jpg',
      contentType: 'image/jpeg',
    });

    // Traversal sequences and original filename must never appear in the generated storage key
    expect(result.key).not.toContain('../');
    expect(result.key).not.toContain('secret_config');
    expect(result.key).toMatch(/^items\/shared\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]+\.jpg$/);
  });
});

