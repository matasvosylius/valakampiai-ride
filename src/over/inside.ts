/** In the address of the page with the other map, see link.ts. */
export const SIDE = 'side';
/** This page is the one inside. */
export const INSIDE = typeof location !== 'undefined' && new URLSearchParams(location.search).has(SIDE) && window.parent !== window;
