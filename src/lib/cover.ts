export interface CoverLoad {
  mime?: string | null;
  base64?: string;
  error?: string;
}

export interface Cover {
  mime: string;
  bytes: Buffer;
}

export function coverStore(load: () => Promise<CoverLoad>): (key: string) => Promise<Cover | null> {
  let kept: { key: string; cover: Cover } | null = null;
  return async (key) => {
    if (kept?.key === key) return kept.cover;
    const result = await load();
    if (result.error) throw new Error(result.error);
    if (!result.mime) return null;
    const cover = { mime: result.mime, bytes: Buffer.from(result.base64 ?? '', 'base64') };
    kept = { key, cover };
    return cover;
  };
}
