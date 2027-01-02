// Pure zero-dependency ISO/IEC 15417 Code 128B linear barcode SVG generator.
// Produces crisp monochrome (#000000 on #FFFFFF) vector bars ideal for 203/300 dpi thermal printers.

// Each entry represents alternating bar/space module widths (6 elements, sum = 11; index 106 Stop has 7 elements, sum = 13).
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', // 0-9
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', // 10-19
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', // 20-29
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', // 30-39
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', // 40-49
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', // 50-59
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', // 60-69
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', // 70-79
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', // 80-89
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', // 90-99
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112', // 100-106 (104=START_B, 106=STOP)
];

const START_B = 104;
const STOP = 106;

/**
 * Sanitizes input to printable ASCII (codes 32-126) valid for Code 128B.
 */
function sanitizeCode128B(raw: string): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 40) : 'ORDER';
}

export interface Code128SvgResult {
  value: string;
  viewBoxWidth: number;
  svgInner: string;
  svgMarkup: string;
}

/**
 * Encodes a string into Code 128B bar rectangles suitable for pure B&W thermal SVG printing.
 */
export function buildCode128BSvg(rawText: string, barHeight = 52): Code128SvgResult {
  const value = sanitizeCode128B(rawText);
  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i) - 32;
    codes.push(code);
    checksum += code * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP);

  const quietZone = 10;
  let x = quietZone;
  const rects: string[] = [];

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let j = 0; j < pattern.length; j++) {
      const width = pattern.charCodeAt(j) - 48; // parse single digit 1..4
      if (j % 2 === 0) {
        // Bar (black)
        rects.push(`<rect x="${x}" y="0" width="${width}" height="${barHeight}" fill="#000000"/>`);
      }
      x += width;
    }
  }

  const totalWidth = x + quietZone;
  const svgInner = `<rect x="0" y="0" width="${totalWidth}" height="${barHeight}" fill="#FFFFFF"/>${rects.join('')}`;
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${barHeight}" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Barcode ${value.replace(/"/g, '&quot;')}">${svgInner}</svg>`;

  return {
    value,
    viewBoxWidth: totalWidth,
    svgInner,
    svgMarkup,
  };
}
