import { describe, expect, it } from 'vitest';
import { dataUrlBlob } from './api';

describe('dataUrlBlob', () => {
  it('turns a base64 data URL into its bytes and type', async () => {
    const blob = dataUrlBlob(`data:image/png;base64,${btoa('\x89PNG\x00\xff')}`)!;
    expect(blob.type).toBe('image/png');
    // jsdom's Blob has no arrayBuffer()
    const buf = await new Promise<ArrayBuffer>(r => { const f = new FileReader(); f.onload = () => r(f.result as ArrayBuffer); f.readAsArrayBuffer(blob); });
    expect([...new Uint8Array(buf)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);
  });

  it('is null for anything else', () => {
    expect(dataUrlBlob('file:abc')).toBeNull();
    expect(dataUrlBlob('data:image/png;base64,***')).toBeNull();
  });
});
