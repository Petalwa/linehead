import { t } from '../lib/lang';
// 通用排序控件：一个「排序字段」下拉 + 一个升/降序按钮。
// 控件只管呈现与回调，不碰数据；各页用 sortBy + 自己的 compare 函数实际排序。
export type SortDir = 'asc' | 'desc';
export type SortOption<T> = { key: string; label: string; compare: (a: T, b: T) => number };
type SortFieldOption = { key: string; label: string };

export function sortBy<T>(items: T[], options: SortOption<T>[], field: string, dir: SortDir): T[] {
  const option = options.find((item) => item.key === field) ?? options[0];
  if (!option) return items;
  const factor = dir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => option.compare(a, b) * factor);
}

export default function SortControl({
  options,
  field,
  dir,
  onChange,
}: {
  options: SortFieldOption[];
  field: string;
  dir: SortDir;
  onChange: (field: string, dir: SortDir) => void;
}) {
  return (
    <label className="select-label sort-control">{t("Sort")}<select value={field} onChange={(event) => onChange(event.target.value, dir)}>
        {options.map((option) => (
          <option key={option.key} value={option.key}>{option.label}</option>
        ))}
      </select>
      <button
        type="button"
        className="sort-dir"
        title={dir === 'asc' ? t('Ascending — click for descending') : t('Descending — click for ascending')}
        aria-label={dir === 'asc' ? t('Ascending, click to switch to descending') : t('Descending, click to switch to ascending')}
        onClick={() => onChange(field, dir === 'asc' ? 'desc' : 'asc')}
      >
        {dir === 'asc' ? t('Asc ↑') : t('Desc ↓')}
      </button>
    </label>
  );
}
