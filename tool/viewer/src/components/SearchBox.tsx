import { t } from '../lib/lang';
// 列表检索框：按编号或关键词过滤，跟各页原有的状态筛选叠加使用。
export default function SearchBox({
  value,
  onChange,
  placeholder = t('Search ID or keyword'),
  result,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  result?: string;
}) {
  return (
    <label className="search-box">
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10.5 10.5 L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      {value ? (
        <button type="button" className="search-clear" onClick={() => onChange('')} aria-label={t("Clear search")}>
          ×
        </button>
      ) : null}
      {result ? <span className="muted small">{result}</span> : null}
    </label>
  );
}
