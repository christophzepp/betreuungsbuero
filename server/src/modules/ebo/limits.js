'use strict';
// ERVB 2025 Nr. 3. Dezimale MB, XJustiz wird als Anlage mitgezählt.
// Der technische ZIP-/MIME-Umschlag und spätere Belege sind keine Fachanlagen.
const MAX_FILES=1000, MAX_BYTES=200_000_000;
const budget={maxFiles:MAX_FILES,maxBytes:MAX_BYTES,maxOriginalBytes:300_000_000};
const wrapper=name=>/\.(zip|eml)$/i.test(name);
module.exports={MAX_FILES,MAX_BYTES,budget,wrapper};
