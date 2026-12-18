/**
 * Markdown 预览里的图片：相对路径经 `web_ide_read_asset` 转成 base64 data URL，
 * 远程地址直接原样渲染；同一路径缓存结果，避免打字时重复读取。
 */
import { useEffect, useState, type ImgHTMLAttributes } from 'react';

import { imageMimeForPath } from '@/lib/ide-media';
import {
  isExternalMarkdownSrc,
  resolveMarkdownAssetPath,
} from '@/lib/ide-markdown';
import { getIdeWorkspaceRoot } from '@/lib/ide-workspace-context';
import { webIdeReadAsset } from '@/services/cmds';

const dataUrlCache = new Map<string, string>();
const pendingLoads = new Map<string, Promise<string>>();

function readAssetAsDataUrl(path: string): Promise<string> {
  const cached = dataUrlCache.get(path);
  if (cached) return Promise.resolve(cached);
  let pending = pendingLoads.get(path);
  if (!pending) {
    pending = webIdeReadAsset(path)
      .then((base64) => {
        const mime = imageMimeForPath(path) ?? 'application/octet-stream';
        const url = `data:${mime};base64,${base64}`;
        dataUrlCache.set(path, url);
        pendingLoads.delete(path);
        return url;
      })
      .catch((error: unknown) => {
        pendingLoads.delete(path);
        throw error;
      });
    pendingLoads.set(path, pending);
  }
  return pending;
}

/** 文件保存后清掉缓存，图片更新能重新读取 */
export function clearIdeMarkdownAssetCache(): void {
  dataUrlCache.clear();
  pendingLoads.clear();
}

type IdeMarkdownImageProps = {
  markdownPath: string;
  node?: unknown;
  src?: string;
} & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> &
  Record<string, unknown>;

export const IdeMarkdownImage: React.FC<IdeMarkdownImageProps> = ({
  markdownPath,
  node: _node,
  src,
  alt,
  width,
  ...rest
}) => {
  const rawSrc = typeof src === 'string' ? src : '';
  const localPath =
    rawSrc && !isExternalMarkdownSrc(rawSrc)
      ? resolveMarkdownAssetPath(markdownPath, rawSrc, getIdeWorkspaceRoot())
      : null;
  const [loaded, setLoaded] = useState<{ path: string; url: string } | null>(
    null,
  );
  const [failure, setFailure] = useState<{
    path: string;
    message: string;
  } | null>(null);
  const cachedSrc = localPath ? (dataUrlCache.get(localPath) ?? null) : null;
  const resolvedSrc =
    cachedSrc ?? (loaded && loaded.path === localPath ? loaded.url : null);
  const error = failure && failure.path === localPath ? failure.message : null;

  useEffect(() => {
    if (!localPath) return;
    if (dataUrlCache.get(localPath)) return;
    let alive = true;
    void readAssetAsDataUrl(localPath)
      .then((url) => {
        if (alive) setLoaded({ path: localPath, url });
      })
      .catch((reason: unknown) => {
        if (!alive) return;
        setFailure({
          path: localPath,
          message: reason instanceof Error ? reason.message : String(reason),
        });
      });
    return () => {
      alive = false;
    };
  }, [localPath]);

  if (!rawSrc) return null;

  if (!localPath) {
    return (
      <img
        {...(rest as ImgHTMLAttributes<HTMLImageElement>)}
        src={rawSrc}
        alt={alt}
        width={width}
      />
    );
  }

  if (resolvedSrc) {
    return (
      <img
        {...(rest as ImgHTMLAttributes<HTMLImageElement>)}
        src={resolvedSrc}
        alt={alt}
        width={width}
      />
    );
  }

  const placeholderWidth =
    typeof width === 'string' || typeof width === 'number' ? width : undefined;
  return (
    <span
      className={`nvmd-ide-md-image${error ? ' is-error' : ''}`}
      title={error ?? alt ?? rawSrc}
      style={placeholderWidth ? { width: placeholderWidth } : undefined}
    >
      {alt || (error ? '图片读取失败' : '加载图片…')}
    </span>
  );
};
