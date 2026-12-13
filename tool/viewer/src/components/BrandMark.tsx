import { t } from '../lib/lang';
// 手绘线团标记：一团缠绕的线加一根抽出的线头，呼应「线头」这个名字。
// 全部用矢量路径，离线快照在任何设备上显示一致；颜色跟随 currentColor，
// 顶栏用强调色、侧栏用白字，无需单独配色。
export default function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label={t("Linehead mark")}
      focusable="false"
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* 线团外轮廓：略微不圆，保留手绘感 */}
        <path d="M19 10 C10 10 6 17 8 25 C10 33 19 36 26 32 C33 28 34 18 28 13 C25 10 21 10 19 10 Z" />
        {/* 团内缠绕的三道线，交叉出毛线的层次 */}
        <path d="M9 19 C15 12 25 12 31 19" />
        <path d="M8 26 C14 19 25 19 31 26" />
        <path d="M18 11 C12 18 13 28 20 33" />
        <path d="M25 12 C20 19 21 28 27 31" />
        {/* 从团上抽出的一根线，末端一个小线头 */}
        <path d="M29 15 C35 12 36 6 33 4" />
      </g>
      <circle cx="33" cy="4" r="2.4" fill="currentColor" />
    </svg>
  );
}
