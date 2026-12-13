// 英文艺术字标 "Linehead"（line + head，两个英文词，不是拼音）：衬线斜体 + 一条抽出的手绘线。
// 全部走矢量与系统字体，离线快照在任何设备上都不用联网加载字体：
// 英文衬线字体（Georgia / Times New Roman）在 Windows / Mac / Linux 都是标配，跨设备稳定。
// 颜色跟随 currentColor，顶栏用强调赤陶色，无需单独配色。
export default function LineheadWordmark({ color = 'currentColor' }: { color?: string }) {
  return (
    <svg
      viewBox="0 0 176 46"
      height={30}
      role="img"
      aria-label="Linehead"
      focusable="false"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <text
        x="1"
        y="31"
        fill={color}
        fontFamily="Georgia, 'Times New Roman', serif"
        fontSize="31"
        fontStyle="italic"
        fontWeight="700"
        letterSpacing="0.2"
      >
        Linehead
      </text>
      {/* 从首字母下方抽出的一根线，末端绕成小线头，手绘曲线保留不规则感 */}
      <path
        d="M3 38 C 30 43, 58 34, 92 39 C 120 43, 146 35, 170 40"
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="171" cy="40" r="2.6" fill={color} />
    </svg>
  );
}
