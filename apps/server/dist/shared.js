"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeMeetingLink = normalizeMeetingLink;
function normalizeMeetingLink(link) {
    if (!link)
        return '';
    // Extract meeting ID (xxx-xxxx-xxx) or just use the cleaned pathname
    const match = link.match(/meet\.google\.com\/([a-z0-9-]+)/);
    if (match) {
        return match[1].toLowerCase();
    }
    // Fallback: strip query and hash
    try {
        const url = new URL(link);
        return (url.hostname + url.pathname).toLowerCase();
    }
    catch (e) {
        return link.split(/[?#]/)[0].toLowerCase();
    }
}
