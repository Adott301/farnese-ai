/**
 * lib/shareScript.ts
 * Client-side script sharing via URL query param.
 * No backend/DB needed — script content lives entirely in the URL.
 */

export type ScriptType = 'lyric' | 'radio';

export interface SharedScript {
    type:    ScriptType;
    title:   string;
    content: string;
}

// ── Encode ──────────────────────────────────────────────────────────
/**
 * Encode a script to a safe base64 URL param.
 * encodeURIComponent → handles Vietnamese / Unicode chars before btoa.
 */
export function encodeScriptToParam(data: SharedScript): string {
    try {
        return btoa(encodeURIComponent(JSON.stringify(data)));
    } catch {
        return '';
    }
}

// ── Decode ──────────────────────────────────────────────────────────
/**
 * Decode a base64 URL param back to a SharedScript object.
 * Returns null on any error — protects against tampered URLs.
 */
export function decodeScriptFromParam(encoded: string): SharedScript | null {
    try {
        const json = decodeURIComponent(atob(encoded));
        const data = JSON.parse(json) as SharedScript;

        // Minimal validation — ensure required fields exist
        if (
            typeof data.content === 'string' &&
            typeof data.title   === 'string' &&
            (data.type === 'lyric' || data.type === 'radio')
        ) {
            return data;
        }
        return null;
    } catch {
        return null;
    }
}

// ── Build URL ────────────────────────────────────────────────────────
/**
 * Construct the full shareable URL.
 * Example: https://vibescript.app/vi/generator?script=<encoded>
 */
export function buildShareUrl(
    locale:  string,
    route:   'generator' | 'generator/radio',
    encoded: string,
): string {
    const origin =
        typeof window !== 'undefined'
            ? window.location.origin
            : 'http://localhost:3000';

    return `${origin}/${locale}/${route}?script=${encoded}`;
}
