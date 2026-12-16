import { cn } from '@/lib/utils';

/** 无真实图标时的彩色首字母方块（设计稿里的 pin-ico / p-tile） */
const TILE_COLORS = [
  '#2BA471',
  '#12A4E8',
  '#1E8E9C',
  '#4A5FD8',
  '#E0453C',
  '#2F74C0',
  '#7450D0',
  '#B05A14',
];

function hashString(value: string) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function initials(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  // 中文名取首字
  if (/[\u3400-\u9fff]/.test(trimmed[0])) return trimmed[0];
  const words = trimmed.split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export function AppTile({
  hit,
  className,
}: {
  hit: Pick<Nvmd.LauncherHit, 'name' | 'kind' | 'icon'>;
  className?: string;
}) {
  if (hit.icon) {
    return (
      <span className={cn(className, 'nvmd-tile-img')} aria-hidden='true'>
        <img src={hit.icon} alt='' draggable={false} />
      </span>
    );
  }
  const color = TILE_COLORS[hashString(hit.name) % TILE_COLORS.length];
  return (
    <span
      className={className}
      style={{ background: color }}
      aria-hidden='true'
    >
      {initials(hit.name)}
    </span>
  );
}
