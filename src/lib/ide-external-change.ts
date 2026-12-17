/** 磁盘内容与编辑器基线 / 当前内容比较后的处理方式 */
export type ExternalChangeAction =
  | 'unchanged' // 磁盘还是已知基线内容
  | 'synced' // 磁盘内容已与编辑器当前内容一致（内部写盘竞态 / 外部改成相同内容）
  | 'apply' // 编辑器没有本地改动：直接用磁盘内容覆盖更新
  | 'prompt'; // 编辑器有未保存改动：弹窗询问「确认覆盖」还是「按当前保存」

export interface ExternalChangeInput {
  /** 刚从磁盘读到的内容 */
  diskContent: string;
  /** 最近一次与磁盘同步时记录的内容（savedRef） */
  savedContent: string;
  /** 编辑器当前内容 */
  modelContent: string;
}

/**
 * @description: 判断已打开文件被外部修改后应该怎么处理：
 * 没有本地改动时默认覆盖更新；有未保存改动时才需要询问
 */
export function classifyExternalChange({
  diskContent,
  savedContent,
  modelContent,
}: ExternalChangeInput): ExternalChangeAction {
  if (diskContent === savedContent) return 'unchanged';
  if (diskContent === modelContent) return 'synced';
  if (modelContent === savedContent) return 'apply';
  return 'prompt';
}
