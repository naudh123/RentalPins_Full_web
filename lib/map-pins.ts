/** Price labels and custom marker icons for map pins. */

export function formatPinPrice(price: number, homeIso?: string): string {
  if (price <= 0) return "Ask";
  const locale = homeIso === "IN" ? "en-IN" : undefined;
  if (price >= 10_000_000) {
    return `${(price / 10_000_000).toFixed(1)}Cr`;
  }
  if (price >= 100_000) {
    return `${Math.round(price / 100_000)}L`;
  }
  if (price >= 1000) {
    return `${Math.round(price / 1000)}k`;
  }
  return price.toLocaleString(locale, { maximumFractionDigits: 0 });
}

export interface PriceMarkerStyle {
  selected?: boolean;
  highlighted?: boolean;
  promoted?: boolean;
}

export function buildPriceMarkerIcon(
  priceLabel: string,
  style: PriceMarkerStyle,
  googleMaps: typeof google.maps
): google.maps.Icon {
  const { selected = false, highlighted = false, promoted = false } = style;

  const bg = selected
    ? "#E8501A"
    : highlighted
      ? "#2A4F8F"
      : promoted
        ? "#FFF4EE"
        : "#1E3A6E";
  const stroke = selected
    ? "#D34415"
    : highlighted
      ? "#E8501A"
      : promoted
        ? "#E8501A"
        : "#0F2554";
  const text = selected ? "#ffffff" : promoted && !highlighted ? "#1E3A6E" : "#ffffff";
  const strokeWidth = selected || highlighted ? 2 : 1;
  const w = Math.min(88, Math.max(44, priceLabel.length * 7 + 20));
  const h = 30;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h + 8}" viewBox="0 0 ${w} ${h + 8}">
  <rect x="1" y="1" width="${w - 2}" height="22" rx="11" fill="${bg}" stroke="${stroke}" stroke-width="${strokeWidth}"/>
  <text x="${w / 2}" y="15" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="600" fill="${text}">${escapeXml(priceLabel)}</text>
  <path d="M${w / 2 - 5} 23 L${w / 2 + 5} 23 L${w / 2} ${h + 6} Z" fill="${bg}" stroke="${stroke}" stroke-width="1"/>
</svg>`;

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new googleMaps.Size(w, h + 8),
    anchor: new googleMaps.Point(w / 2, h + 8),
  };
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
