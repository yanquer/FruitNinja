// 使用独立解码夹具验证高级素材的原子加载、缓存复用、失败重试与超时。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const decode = vi.fn<() => Promise<void>>();
const drawImage = vi.fn();
const fetchImage = vi.fn<typeof fetch>();

beforeEach((): void => {
  vi.resetModules(); vi.useFakeTimers();
  decode.mockReset().mockResolvedValue(); drawImage.mockReset(); fetchImage.mockReset();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('fetch', fetchImage.mockImplementation(async (): Promise<Response> => new Response(new Blob(['fixture']))));
  vi.stubGlobal('Image', class {
    width = 768; height = 1024; src = ''; decode = decode;
  });
  vi.stubGlobal('document', { createElement: (): object => ({ width: 0, height: 0, getContext: (): object => ({ drawImage }) }) });
  vi.spyOn(console, 'warn').mockImplementation((): void => {});
});
afterEach((): void => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('高级美术加载', (): void => {
  it('并发调用共用一次请求，解码完成前不暴露半套素材', async (): Promise<void> => {
    const art = await import('../src/game/advanced-art');
    let release!: () => void;
    decode.mockReturnValue(new Promise<void>((resolve): void => { release = resolve; }));
    const first = art.loadAdvancedArt(); const second = art.loadAdvancedArt();
    expect(first).toBe(second); expect(art.advancedSprite('apple', false)).toBeUndefined();
    release(); await first;
    expect(fetchImage).toHaveBeenCalledTimes(2); expect(drawImage).toHaveBeenCalledTimes(12);
    expect(art.advancedSprite('apple', false)?.width).toBe(256);
    expect(art.advancedSprite('kiwi', true)?.height).toBe(256);
    await art.loadAdvancedArt(); expect(fetchImage).toHaveBeenCalledTimes(2);
  });
  it('一张图片失败不启用高级版，重新加载可以成功', async (): Promise<void> => {
    const art = await import('../src/game/advanced-art');
    fetchImage.mockResolvedValueOnce(new Response('', { status: 404 }));
    await expect(art.loadAdvancedArt()).rejects.toThrow('404');
    expect(art.advancedSprite('watermelon', false)).toBeUndefined();
    await art.loadAdvancedArt(); expect(art.advancedSprite('watermelon', false)).toBeDefined();
    expect(console.warn).toHaveBeenCalled();
  });
  it('损坏图像拒绝启用，解码挂起在十五秒后超时并释放 URL', async (): Promise<void> => {
    const art = await import('../src/game/advanced-art');
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    decode.mockRejectedValueOnce(new Error('Invalid image'));
    await expect(art.loadAdvancedArt()).rejects.toThrow('Invalid image');
    decode.mockImplementation((): Promise<void> => new Promise((): void => {}));
    const pending = expect(art.loadAdvancedArt()).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(15000); await pending;
    expect(revoke).toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
  });
});
