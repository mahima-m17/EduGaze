/**
 * Centralized color tokens – consumed via CSS custom properties.
 * 
 * For theme-aware colors, use the CSS variables defined in index.css:
 *   var(--wg-bg)          – page background
 *   var(--wg-bg-card)     – card / elevated surface
 *   var(--wg-bg-input)    – input field background
 *   var(--wg-border)      – standard border
 *   var(--wg-border-subtle)– very faint border
 *   var(--wg-text)        – primary text
 *   var(--wg-text-muted)  – secondary / muted text
 *   var(--wg-overlay)     – overlay / glass panel bg
 * 
 * The constants below remain for non-theme-aware contexts (charts, extension, etc.)
 */

// Semantic status (these don't change between light/dark)
export const COLOR_SUCCESS = '#10b981'; // emerald-500
export const COLOR_DANGER = '#ef4444';  // red-500
export const COLOR_DANGER_LIGHT = '#f87171'; // red-400
export const COLOR_WARNING = '#f59e0b'; // amber-500
export const COLOR_PRIMARY = '#3b82f6'; // blue-500
export const COLOR_PRIMARY_LIGHT = '#60a5fa'; // blue-400

// Accent palette (charts, file badges)
export const COLOR_VIOLET = '#8b5cf6';
export const COLOR_VIOLET_LIGHT = '#a78bfa';
export const COLOR_PINK = '#ec4899';
export const COLOR_ORANGE = '#f97316';
export const COLOR_CYAN = '#06b6d4';
export const COLOR_EMERALD_LIGHT = '#34d399';

export const CHART_PALETTE = [COLOR_PRIMARY, COLOR_VIOLET, COLOR_SUCCESS, COLOR_WARNING, COLOR_PINK, COLOR_CYAN];

export const FILE_TYPE_COLORS: Record<string, string> = {
    pdf: COLOR_DANGER, docx: COLOR_PRIMARY, doc: COLOR_PRIMARY,
    pptx: COLOR_ORANGE, ppt: COLOR_ORANGE,
    xlsx: COLOR_SUCCESS, xls: COLOR_SUCCESS,
    mp4: COLOR_VIOLET, mov: COLOR_VIOLET,
    zip: COLOR_WARNING,
    jpg: COLOR_PINK, png: COLOR_PINK, jpeg: COLOR_PINK,
};

/** Returns a semantic color for an attention score. */
export function attentionColor(score: number): string {
    if (score >= 85) return COLOR_SUCCESS;
    if (score >= 70) return COLOR_WARNING;
    if (score > 0)  return COLOR_DANGER;
    return 'var(--wg-text-muted)';
}

/** Ternary shorthand: score-based color for big numbers. */
export function scoreColor(score: number): string {
    if (score > 75) return COLOR_SUCCESS;
    if (score > 40) return COLOR_WARNING;
    return COLOR_DANGER;
}
