// packages/core/src/types.ts
var ThemeAnimationType = {
  /** 以触发元素为中心的圆形扩散；`reverse` 可改为从四周向内收拢（旧 CIRCLE_REVERT 的替代） */
  CIRCLE: 'circle',
  /** 圆形模糊扩散：边缘高斯模糊的圆形蒙版（只挂新截图层，旧层完整垫底） */
  CIRCLE_BLUR: 'circle-blur',
  /** 正方形，从触发点扩散 */
  SQUARE: 'square',
  /** 菱形，从触发点扩散 */
  DIAMOND: 'diamond',
  /** 矩形（贴合视口宽高比），从触发点扩散 */
  RECTANGLE: 'rectangle',
  /** 六边形（尖顶朝上），从触发点扩散 */
  HEXAGON: 'hexagon',
  /** 三角形（顶点朝上），从触发点扩散 */
  TRIANGLE: 'triangle',
  /** 五角星（顶点朝上），从触发点扩散 */
  STAR: 'star',
  /** 百叶窗：叶片逐条揭开（属性驱动蒙版，无触发点），direction 控制叶片方向与扫开方向，slatWidth 控制叶片宽度 */
  BLINDS: 'blinds',
  /** 扫描：硬边扫开 + 前缘半透明光束（属性驱动蒙版，无触发点），direction 控制扫开方向 */
  SCAN: 'scan',
  /** 方块格子：新主题以方块格子逐格生长揭开（类似百叶窗的二维版），direction 控制生长方位 */
  QR_GRID: 'qr-grid',
  /** 水滴涟漪：圆形扩散但前缘是主波 + 衰减余波的环带，waveWidth 控制波长 */
  RIPPLE: 'ripple',
  /** 时钟扇形：新主题以触发点为轴心顺时针扫出扇形揭开（conic-gradient，角度驱动） */
  CLOCK_SWEEP: 'clock-sweep',
  /** 扇叶：bladeCount 片楔形扇叶从轴心同时旋开拼成整屏（repeating-conic-gradient） */
  FAN: 'fan',
  /** 双开门：新主题自屏幕中线向两侧对称揭开（属性驱动蒙版，无触发点） */
  CURTAIN: 'curtain',
};
var ThemeAnimationDirection = {
  LTR: 'ltr',
  RTL: 'rtl',
  TTB: 'ttb',
  BTT: 'btt',
};
var SLAT_WIDTH_DEFAULT = 72;
var MIN_SLAT_WIDTH = 16;
var MAX_SLAT_WIDTH = 200;
var CELL_SIZE_DEFAULT = 64;
var MIN_CELL_SIZE = 16;
var MAX_CELL_SIZE = 200;
var WAVE_WIDTH_DEFAULT = 18;
var MIN_WAVE_WIDTH = 8;
var MAX_WAVE_WIDTH = 60;
var BLADE_COUNT_DEFAULT = 8;
var MIN_BLADE_COUNT = 4;
var MAX_BLADE_COUNT = 16;
var THEME_ANIMATION_DEFAULTS = Object.freeze({
  animationType: ThemeAnimationType.CIRCLE,
  darkClassName: 'dark',
  duration: 750,
  easing: 'ease-in-out',
  blurAmount: 2,
  direction: ThemeAnimationDirection.LTR,
  slatWidth: SLAT_WIDTH_DEFAULT,
  cellSize: CELL_SIZE_DEFAULT,
  cellShape: 'square',
  waveWidth: WAVE_WIDTH_DEFAULT,
  bladeCount: BLADE_COUNT_DEFAULT,
  reverse: false,
});
var THEME_STORAGE_KEY = 'theme-switch-animation';
var THEME_ANIMATION_STYLE_ID = 'theme-switch-animation';
var REVEAL_VAR = '--theme-switch-reveal';
var SWEEP_VAR = '--theme-switch-sweep';
function resolveAnimationOptions(options = {}) {
  return {
    animationType: isValidAnimationType(options.animationType)
      ? options.animationType
      : THEME_ANIMATION_DEFAULTS.animationType,
    darkClassName:
      options.darkClassName ?? THEME_ANIMATION_DEFAULTS.darkClassName,
    duration: isValidDuration(options.duration)
      ? options.duration
      : THEME_ANIMATION_DEFAULTS.duration,
    easing: isValidEasing(options.easing)
      ? options.easing
      : THEME_ANIMATION_DEFAULTS.easing,
    blurAmount: isValidBlurAmount(options.blurAmount)
      ? options.blurAmount
      : THEME_ANIMATION_DEFAULTS.blurAmount,
    direction: isValidDirection(options.direction)
      ? options.direction
      : THEME_ANIMATION_DEFAULTS.direction,
    slatWidth: isValidSlatWidth(options.slatWidth)
      ? options.slatWidth
      : THEME_ANIMATION_DEFAULTS.slatWidth,
    cellSize: isValidCellSize(options.cellSize)
      ? options.cellSize
      : THEME_ANIMATION_DEFAULTS.cellSize,
    cellShape: isValidCellShape(options.cellShape)
      ? options.cellShape
      : THEME_ANIMATION_DEFAULTS.cellShape,
    waveWidth: isValidWaveWidth(options.waveWidth)
      ? options.waveWidth
      : THEME_ANIMATION_DEFAULTS.waveWidth,
    bladeCount: isValidBladeCount(options.bladeCount)
      ? options.bladeCount
      : THEME_ANIMATION_DEFAULTS.bladeCount,
    reverse: isValidReverse(options.reverse)
      ? options.reverse
      : THEME_ANIMATION_DEFAULTS.reverse,
  };
}
function isValidReverse(value) {
  return value === true || value === false || value === 'auto';
}
function isValidAnimationType(value) {
  return value !== void 0 && Object.values(ThemeAnimationType).includes(value);
}
function isValidDuration(value) {
  return value !== void 0 && Number.isFinite(value) && value >= 0;
}
function isValidEasing(value) {
  if (value === void 0) return false;
  const css = globalThis.CSS;
  return css?.supports?.('transition-timing-function', value) === true;
}
function isDevEnvironment() {
  const proc = globalThis.process;
  return proc?.env?.NODE_ENV === 'development';
}
function isValidBlurAmount(value) {
  return value !== void 0 && Number.isFinite(value) && value > 0;
}
function isValidDirection(value) {
  return (
    value === ThemeAnimationDirection.LTR ||
    value === ThemeAnimationDirection.RTL ||
    value === ThemeAnimationDirection.TTB ||
    value === ThemeAnimationDirection.BTT
  );
}
function isValidSlatWidth(value) {
  return (
    value !== void 0 &&
    Number.isFinite(value) &&
    value >= MIN_SLAT_WIDTH &&
    value <= MAX_SLAT_WIDTH
  );
}
function isValidCellSize(value) {
  return (
    value !== void 0 &&
    Number.isFinite(value) &&
    value >= MIN_CELL_SIZE &&
    value <= MAX_CELL_SIZE
  );
}
function isValidCellShape(value) {
  return value === 'square' || value === 'dot';
}
function isValidWaveWidth(value) {
  return (
    value !== void 0 &&
    Number.isFinite(value) &&
    value >= MIN_WAVE_WIDTH &&
    value <= MAX_WAVE_WIDTH
  );
}
function isValidBladeCount(value) {
  return (
    value !== void 0 &&
    Number.isInteger(value) &&
    value >= MIN_BLADE_COUNT &&
    value <= MAX_BLADE_COUNT
  );
}

// packages/core/src/masks.ts
var CIRCLE_SIZE_FACTOR = 2.1;
var CIRCLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><circle cx="1" cy="1" r="1" fill="#fff"/></svg>';
var CIRCLE_MASK_IMAGE = `url("data:image/svg+xml,${encodeURIComponent(CIRCLE_SVG)}")`;
var SOLID_RECT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2" preserveAspectRatio="none"><rect width="2" height="2" fill="#fff"/></svg>';
var SOLID_RECT_MASK_IMAGE = `url("data:image/svg+xml,${encodeURIComponent(SOLID_RECT_SVG)}")`;
function polygonMaskImage(points) {
  const polygon = points
    .map((p) => `${roundTo(p.x, 4)},${roundTo(p.y, 4)}`)
    .join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><polygon points="${polygon}" fill="#fff"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
function polar(angleDeg, radius) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: 1 + radius * Math.cos(rad), y: 1 + radius * Math.sin(rad) };
}
var DIAMOND_MASK_IMAGE = polygonMaskImage([
  polar(-90, 1),
  polar(0, 1),
  polar(90, 1),
  polar(180, 1),
]);
var HEXAGON_MASK_IMAGE = polygonMaskImage(
  Array.from({ length: 6 }, (_, i) => polar(-90 + i * 60, 1)),
);
var TRIANGLE_MASK_IMAGE = polygonMaskImage([
  polar(-90, 1),
  polar(30, 1),
  polar(150, 1),
]);
var STAR_INNER_RATIO = 0.42;
var STAR_MASK_IMAGE = polygonMaskImage(
  Array.from({ length: 5 }, (_, i) => {
    const outerAngle = -90 + i * 72;
    return [polar(outerAngle, 1), polar(outerAngle + 36, STAR_INNER_RATIO)];
  }).flat(),
);
var px = (value) => `${Math.round(value)}px`;
function roundTo(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
function ceil4(k) {
  return Math.ceil(k * 1e4 - 1e-6) / 1e4;
}
function getMaxRadiusToCorners(center, viewport) {
  const { x, y } = center;
  const { width, height } = viewport;
  return Math.max(
    Math.hypot(x, y),
    Math.hypot(width - x, y),
    Math.hypot(x, height - y),
    Math.hypot(width - x, height - y),
  );
}
function getTriggerCenter(trigger, viewport) {
  if (!trigger) {
    return { x: viewport.width / 2, y: viewport.height / 2 };
  }
  const rect = trigger.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}
function getCircleMaskGeometry(center, viewport) {
  const endSize = getMaxRadiusToCorners(center, viewport) * CIRCLE_SIZE_FACTOR;
  return {
    maskImage: CIRCLE_MASK_IMAGE,
    startSize: '0px 0px',
    startPosition: `${px(center.x)} ${px(center.y)}`,
    endSize: `${px(endSize)} ${px(endSize)}`,
    endPosition: `${px(center.x - endSize / 2)} ${px(center.y - endSize / 2)}`,
  };
}
function pinCenterGeometry(maskImage, center, endSize) {
  return {
    maskImage,
    startSize: '0px 0px',
    startPosition: `${px(center.x)} ${px(center.y)}`,
    endSize: `${px(endSize.width)} ${px(endSize.height)}`,
    endPosition: `${px(center.x - endSize.width / 2)} ${px(center.y - endSize.height / 2)}`,
  };
}
function maxHalfExtent(center, viewport) {
  return {
    halfW: Math.max(center.x, viewport.width - center.x),
    halfH: Math.max(center.y, viewport.height - center.y),
  };
}
var SQUARE_COVERAGE_MARGIN = 1.05;
function getSquareMaskGeometry(center, viewport) {
  const { halfW, halfH } = maxHalfExtent(center, viewport);
  const side = Math.max(halfW, halfH) * 2 * SQUARE_COVERAGE_MARGIN;
  return pinCenterGeometry(SOLID_RECT_MASK_IMAGE, center, {
    width: side,
    height: side,
  });
}
var RECTANGLE_COVERAGE_MARGIN = 1.05;
function getRectangleMaskGeometry(center, viewport) {
  const { halfW, halfH } = maxHalfExtent(center, viewport);
  return pinCenterGeometry(SOLID_RECT_MASK_IMAGE, center, {
    width: halfW * 2 * RECTANGLE_COVERAGE_MARGIN,
    height: halfH * 2 * RECTANGLE_COVERAGE_MARGIN,
  });
}
var DIAMOND_COVERAGE_FACTOR = Math.SQRT2 * SQUARE_COVERAGE_MARGIN;
function getDiamondMaskGeometry(center, viewport) {
  const side =
    getMaxRadiusToCorners(center, viewport) * DIAMOND_COVERAGE_FACTOR * 2;
  return pinCenterGeometry(DIAMOND_MASK_IMAGE, center, {
    width: side,
    height: side,
  });
}
var HEXAGON_COVERAGE_FACTOR = Math.SQRT2 * SQUARE_COVERAGE_MARGIN;
function getHexagonMaskGeometry(center, viewport) {
  const side =
    getMaxRadiusToCorners(center, viewport) * HEXAGON_COVERAGE_FACTOR * 2;
  return pinCenterGeometry(HEXAGON_MASK_IMAGE, center, {
    width: side,
    height: side,
  });
}
var TRIANGLE_CIRCUMRADIUS_FACTOR = 2.2;
function getTriangleMaskGeometry(center, viewport) {
  const side =
    getMaxRadiusToCorners(center, viewport) * TRIANGLE_CIRCUMRADIUS_FACTOR * 2;
  return pinCenterGeometry(TRIANGLE_MASK_IMAGE, center, {
    width: side,
    height: side,
  });
}
var STAR_CIRCUMRADIUS_FACTOR = 2.5;
function getStarMaskGeometry(center, viewport) {
  const side =
    getMaxRadiusToCorners(center, viewport) * STAR_CIRCUMRADIUS_FACTOR * 2;
  return pinCenterGeometry(STAR_MASK_IMAGE, center, {
    width: side,
    height: side,
  });
}
function getCircleRevertHoleGeometry(center, viewport) {
  return {
    cx: roundTo(center.x, 2),
    cy: roundTo(center.y, 2),
    startRadius:
      (getMaxRadiusToCorners(center, viewport) * CIRCLE_SIZE_FACTOR) / 2,
  };
}
var BLUR_MASK_DEVIATION_FACTOR = 1.2;
var BLUR_MASK_CACHE_LIMIT = 64;
var blurMaskCache = /* @__PURE__ */ new Map();
function getBlurCircleMaskImage(blurAmount) {
  const stdDeviation = roundTo(blurAmount * BLUR_MASK_DEVIATION_FACTOR, 2);
  const cacheKey = String(stdDeviation);
  const cached = blurMaskCache.get(cacheKey);
  if (cached !== void 0) {
    blurMaskCache.delete(cacheKey);
    blurMaskCache.set(cacheKey, cached);
    return cached;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100"><defs><filter id="b"><feGaussianBlur stdDeviation="${stdDeviation}"/></filter></defs><circle cx="0" cy="0" r="25" fill="#fff" filter="url(#b)"/></svg>`;
  const maskImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  blurMaskCache.set(cacheKey, maskImage);
  if (blurMaskCache.size > BLUR_MASK_CACHE_LIMIT) {
    const oldestKey = blurMaskCache.keys().next().value;
    if (oldestKey !== void 0) blurMaskCache.delete(oldestKey);
  }
  return maskImage;
}
var BLUR_MAX_MASK_SIZE = 8e3;
function blurMaskEndSizePx(center, viewport) {
  const longestSide = Math.max(viewport.width, viewport.height);
  return Math.min(
    BLUR_MAX_MASK_SIZE,
    Math.max(
      (longestSide + 200) * 4,
      getMaxRadiusToCorners(center, viewport) * 2.5,
    ),
  );
}
function getBlurCircleMaskGeometry(center, viewport, blurAmount) {
  const endSize = blurMaskEndSizePx(center, viewport);
  return pinCenterGeometry(getBlurCircleMaskImage(blurAmount), center, {
    width: endSize,
    height: endSize,
  });
}
function getBlurCircleReverseRevealSpec(center, viewport, blurAmount) {
  const maxRadius = getMaxRadiusToCorners(center, viewport);
  const feather = roundTo(
    (blurAmount *
      BLUR_MASK_DEVIATION_FACTOR *
      blurMaskEndSizePx(center, viewport)) /
      100,
    2,
  );
  const v = `var(${REVEAL_VAR})`;
  return {
    from: roundTo(maxRadius + feather, 2),
    to: -feather,
    maskImage: `radial-gradient(circle at ${roundTo(center.x, 2)}px ${roundTo(center.y, 2)}px, transparent calc(${v} - ${feather}px), #000 calc(${v} + ${feather}px))`,
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
  };
}
var REVEAL_DIRECTION = {
  [ThemeAnimationDirection.LTR]: { angle: 90, axis: 'x' },
  [ThemeAnimationDirection.RTL]: { angle: 270, axis: 'x' },
  [ThemeAnimationDirection.TTB]: { angle: 180, axis: 'y' },
  [ThemeAnimationDirection.BTT]: { angle: 0, axis: 'y' },
};
var BLINDS_FEATHER_RATIO = 0.28;
var BLINDS_MAX_FEATHER_PX = 20;
function getBlindsFeatherPx(slatWidth) {
  return Math.min(
    BLINDS_MAX_FEATHER_PX,
    Math.round(slatWidth * BLINDS_FEATHER_RATIO),
  );
}
function getBlindsRevealSpec(direction, slatWidth) {
  const { angle, axis } = REVEAL_DIRECTION[direction];
  const feather = getBlindsFeatherPx(slatWidth);
  const v = `var(${REVEAL_VAR})`;
  return {
    from: -feather,
    to: slatWidth,
    maskImage: `linear-gradient(${angle}deg, #000 0 ${v}, transparent calc(${v} + ${feather}px))`,
    maskSize: axis === 'x' ? `${slatWidth}px 100%` : `100% ${slatWidth}px`,
    maskRepeat: 'repeat',
  };
}
var SCAN_BAND_WIDTH_PX = 12;
var SCAN_BAND_ALPHA = 0.4;
var SCAN_FADE_WIDTH_PX = 4;
function getScanRevealSpec(direction, viewport) {
  const { angle, axis } = REVEAL_DIRECTION[direction];
  const extent = axis === 'x' ? viewport.width : viewport.height;
  const v = `var(${REVEAL_VAR})`;
  return {
    from: 0,
    to: extent + SCAN_BAND_WIDTH_PX + SCAN_FADE_WIDTH_PX,
    maskImage: `linear-gradient(${angle}deg, #000 0 calc(${v} - ${SCAN_BAND_WIDTH_PX}px), rgba(0, 0, 0, ${SCAN_BAND_ALPHA}) calc(${v} - ${SCAN_BAND_WIDTH_PX}px), rgba(0, 0, 0, ${SCAN_BAND_ALPHA}) calc(${v} - ${SCAN_FADE_WIDTH_PX}px), transparent ${v})`,
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
  };
}
var CURTAIN_FEATHER_PX = 24;
function getCurtainRevealSpec(
  viewport,
  direction = ThemeAnimationDirection.LTR,
) {
  const f = CURTAIN_FEATHER_PX;
  const vertical = REVEAL_DIRECTION[direction].axis === 'y';
  return {
    from: 0,
    to: (vertical ? viewport.height : viewport.width) + 2 * f,
    maskImage: centerBandGradient(vertical ? 180 : 90, f),
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
  };
}
function getCurtainReverseRevealSpec(
  viewport,
  direction = ThemeAnimationDirection.LTR,
) {
  const v = `var(${REVEAL_VAR})`;
  const f = CURTAIN_FEATHER_PX;
  const vertical = REVEAL_DIRECTION[direction].axis === 'y';
  const [leadAngle, trailAngle] = vertical ? [180, 0] : [90, 270];
  const layerLead = `linear-gradient(${leadAngle}deg, #000 0 ${v}, transparent calc(${v} + ${f}px))`;
  const layerTrail = `linear-gradient(${trailAngle}deg, #000 0 ${v}, transparent calc(${v} + ${f}px))`;
  return {
    from: -f,
    to: (vertical ? viewport.height : viewport.width) / 2 + f,
    maskImage: `${layerLead}, ${layerTrail}`,
    maskSize: '100% 100%, 100% 100%',
    maskRepeat: 'no-repeat, no-repeat',
  };
}
function getCurtainMaskSpec(
  viewport,
  direction = ThemeAnimationDirection.LTR,
  reverse = false,
) {
  return reverse
    ? getCurtainReverseRevealSpec(viewport, direction)
    : getCurtainRevealSpec(viewport, direction);
}
var SHAPE_REVERSE_FEATHER_PX = 24;
function panelReverseRevealSpec(center, viewport, kx, ky) {
  const { halfW, halfH } = maxHalfExtent(center, viewport);
  const f = SHAPE_REVERSE_FEATHER_PX;
  const v = `var(${REVEAL_VAR})`;
  const term = (extent, k) =>
    k === 1
      ? `${roundTo(extent, 2)}px - ${v}`
      : `${roundTo(extent, 2)}px - ${v} * ${ceil4(k)}`;
  const layer = (angle, extent, k) =>
    `linear-gradient(${angle}deg, #000 0 calc(${term(extent, k)}), transparent calc(${term(extent, k)} + ${f}px))`;
  return {
    from: Math.max(halfW, halfH) + f,
    to: 0,
    maskImage: [
      layer(90, roundTo(center.x, 2), kx),
      layer(270, roundTo(viewport.width - center.x, 2), kx),
      layer(180, roundTo(center.y, 2), ky),
      layer(0, roundTo(viewport.height - center.y, 2), ky),
    ].join(', '),
    maskSize: '100% 100%, 100% 100%, 100% 100%, 100% 100%',
    maskRepeat: 'no-repeat, no-repeat, no-repeat, no-repeat',
  };
}
function getSquareReverseRevealSpec(center, viewport) {
  return panelReverseRevealSpec(center, viewport, 1, 1);
}
function getRectangleReverseRevealSpec(center, viewport) {
  const { halfW, halfH } = maxHalfExtent(center, viewport);
  const base = Math.max(halfW, halfH) + SHAPE_REVERSE_FEATHER_PX;
  return panelReverseRevealSpec(
    center,
    viewport,
    (halfW + SHAPE_REVERSE_FEATHER_PX) / base,
    (halfH + SHAPE_REVERSE_FEATHER_PX) / base,
  );
}
function isPanelReverseAnimationType(type) {
  return (
    type === ThemeAnimationType.SQUARE || type === ThemeAnimationType.RECTANGLE
  );
}
function getPanelReverseMaskSpec(type, center, viewport) {
  return type === ThemeAnimationType.RECTANGLE
    ? getRectangleReverseRevealSpec(center, viewport)
    : getSquareReverseRevealSpec(center, viewport);
}
var DIAMOND_REVERSE_COVERAGE_FACTOR = 1.05;
function getDiamondReverseRevealSpec(center, viewport) {
  const r2 = Math.SQRT1_2;
  const v0 =
    Math.max(
      Math.abs(center.x) + Math.abs(center.y),
      Math.abs(viewport.width - center.x) + Math.abs(center.y),
      Math.abs(center.x) + Math.abs(viewport.height - center.y),
      Math.abs(viewport.width - center.x) +
        Math.abs(viewport.height - center.y),
    ) * r2;
  const from = roundTo(v0 * DIAMOND_REVERSE_COVERAGE_FACTOR, 2);
  const lineHalf = roundTo(((viewport.width + viewport.height) * r2) / 2, 2);
  const v = `var(${REVEAL_VAR})`;
  const strip = (angle) => {
    const ux = Math.sin((angle * Math.PI) / 180);
    const uy = -Math.cos((angle * Math.PI) / 180);
    const s = roundTo(
      lineHalf +
        (center.x - viewport.width / 2) * ux +
        (center.y - viewport.height / 2) * uy,
      2,
    );
    return `linear-gradient(${angle}deg, #000 0 calc(${s}px - ${v} - 0.5px), transparent calc(${s}px - ${v} + 0.5px) calc(${s}px + ${v} - 0.5px), #000 calc(${s}px + ${v} + 0.5px))`;
  };
  return {
    from,
    to: 0,
    maskImage: `${strip(135)}, ${strip(45)}`,
    maskSize: '100% 100%, 100% 100%',
    maskRepeat: 'no-repeat, no-repeat',
  };
}
var TRIANGLE_REVERSE_COVERAGE_FACTOR = SQUARE_COVERAGE_MARGIN;
var TRIANGLE_REVERSE_INRADIUS_FACTOR = 0.5;
var TRIANGLE_REVERSE_EDGE_NORMALS = [0, 120, 240];
function getTriangleReverseRevealSpec(center, viewport) {
  const { width, height } = viewport;
  const k = TRIANGLE_REVERSE_INRADIUS_FACTOR;
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ];
  const normals = TRIANGLE_REVERSE_EDGE_NORMALS.map((angle) => {
    const rad = (angle * Math.PI) / 180;
    return { angle, ux: Math.sin(rad), uy: -Math.cos(rad) };
  });
  const needed = Math.max(
    ...normals.map(({ ux, uy }) =>
      Math.max(
        ...corners.map(([x, y]) => -(x - center.x) * ux - (y - center.y) * uy),
      ),
    ),
  );
  const from = roundTo((needed * TRIANGLE_REVERSE_COVERAGE_FACTOR) / k, 2);
  const v = `var(${REVEAL_VAR})`;
  const halfPlane = ({ angle, ux, uy }) => {
    const lineHalf = (Math.abs(width * ux) + Math.abs(height * uy)) / 2;
    const s = roundTo(
      lineHalf + (center.x - width / 2) * ux + (center.y - height / 2) * uy,
      2,
    );
    return `linear-gradient(${angle}deg, #000 0 calc(${s}px - ${v} * 0.5 - 0.5px), transparent calc(${s}px - ${v} * 0.5 + 0.5px))`;
  };
  return {
    from,
    to: 0,
    maskImage: normals.map(halfPlane).join(', '),
    maskSize: '100% 100%, 100% 100%, 100% 100%',
    maskRepeat: 'no-repeat, no-repeat, no-repeat',
  };
}
var HEXAGON_REVERSE_COVERAGE_FACTOR = SQUARE_COVERAGE_MARGIN;
var HEXAGON_REVERSE_APOTHEM_FACTOR = ceil4(Math.cos(Math.PI / 6));
var HEXAGON_REVERSE_STRIP_AXES = [90, 150, 210];
function getHexagonReverseRevealSpec(center, viewport) {
  const { width, height } = viewport;
  const k = HEXAGON_REVERSE_APOTHEM_FACTOR;
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ];
  const normals = HEXAGON_REVERSE_STRIP_AXES.map((angle) => {
    const rad = (angle * Math.PI) / 180;
    return { angle, ux: Math.sin(rad), uy: -Math.cos(rad) };
  });
  const needed = Math.max(
    ...normals.map(({ ux, uy }) =>
      Math.max(
        ...corners.map(([x, y]) =>
          Math.abs((x - center.x) * ux + (y - center.y) * uy),
        ),
      ),
    ),
  );
  const from = roundTo((needed * HEXAGON_REVERSE_COVERAGE_FACTOR) / k, 2);
  const v = `var(${REVEAL_VAR})`;
  const strip = ({ angle, ux, uy }) => {
    const lineHalf = (Math.abs(width * ux) + Math.abs(height * uy)) / 2;
    const s = roundTo(
      lineHalf + (center.x - width / 2) * ux + (center.y - height / 2) * uy,
      2,
    );
    return `linear-gradient(${angle}deg, #000 0 calc(${s}px - ${v} * ${k} - 0.5px), transparent calc(${s}px - ${v} * ${k} + 0.5px) calc(${s}px + ${v} * ${k} - 0.5px), #000 calc(${s}px + ${v} * ${k} + 0.5px))`;
  };
  return {
    from,
    to: 0,
    maskImage: normals.map(strip).join(', '),
    maskSize: '100% 100%, 100% 100%, 100% 100%',
    maskRepeat: 'no-repeat, no-repeat, no-repeat',
  };
}
function isRevealAnimationType(type) {
  return (
    type === ThemeAnimationType.BLINDS ||
    type === ThemeAnimationType.SCAN ||
    type === ThemeAnimationType.CURTAIN
  );
}
function getRevealMaskSpec(
  type,
  direction,
  slatWidth,
  viewport,
  reverse = false,
) {
  if (type === ThemeAnimationType.BLINDS)
    return getBlindsRevealSpec(direction, slatWidth);
  if (type === ThemeAnimationType.CURTAIN)
    return getCurtainMaskSpec(viewport, direction, reverse);
  return getScanRevealSpec(direction, viewport);
}
var QR_GRID_CELL_PX = CELL_SIZE_DEFAULT;
var QR_GRID_DIRECTION = {
  [ThemeAnimationDirection.LTR]: {
    leadAngle: 90,
    crossAngle: 180,
    leadIsX: true,
  },
  [ThemeAnimationDirection.RTL]: {
    leadAngle: 270,
    crossAngle: 180,
    leadIsX: true,
  },
  [ThemeAnimationDirection.TTB]: {
    leadAngle: 180,
    crossAngle: 90,
    leadIsX: false,
  },
  [ThemeAnimationDirection.BTT]: {
    leadAngle: 0,
    crossAngle: 90,
    leadIsX: false,
  },
};
function qrEdgeGradient(angle, feather) {
  const v = `var(${REVEAL_VAR})`;
  return `linear-gradient(${angle}deg, #000 0 ${v}, transparent calc(${v} + ${feather}px))`;
}
function centerBandGradient(axisAngle, feather) {
  const v = `var(${REVEAL_VAR})`;
  return `linear-gradient(${axisAngle}deg, transparent calc(50% - ${v} / 2 - ${feather}px), #000 calc(50% - ${v} / 2) calc(50% + ${v} / 2), transparent calc(50% + ${v} / 2 + ${feather}px))`;
}
function getQrGridMaskSpec(direction, cellSize = QR_GRID_CELL_PX) {
  const spec = QR_GRID_DIRECTION[direction];
  const feather = getBlindsFeatherPx(cellSize);
  const from = -2 * feather;
  const leadGradient = qrEdgeGradient(spec.leadAngle, feather);
  const crossGradient = centerBandGradient(spec.crossAngle, feather);
  const leadSize = spec.leadIsX ? `${cellSize}px 100%` : `100% ${cellSize}px`;
  const crossSize = spec.leadIsX ? `100% ${cellSize}px` : `${cellSize}px 100%`;
  return {
    from,
    to: cellSize,
    baselineImage: leadGradient,
    baselineSize: leadSize,
    cellImage: `${crossGradient}, ${leadGradient}`,
    cellSize: `${crossSize}, ${leadSize}`,
  };
}
function getQrGridDotRevealSpec(cellSize = QR_GRID_CELL_PX) {
  const feather = getBlindsFeatherPx(cellSize);
  const v = `var(${REVEAL_VAR})`;
  return {
    from: -feather,
    to: Math.ceil(cellSize * Math.SQRT1_2),
    maskImage: `radial-gradient(circle, #000 0 ${v}, transparent calc(${v} + ${feather}px))`,
    maskSize: `${cellSize}px ${cellSize}px`,
    maskRepeat: 'repeat',
  };
}
function isQrGridAnimationType(type) {
  return type === ThemeAnimationType.QR_GRID;
}
var RIPPLE_TRAIL_COUNT = 2;
var RIPPLE_CREST_ALPHA = 0.5;
var RIPPLE_TRAIL_DECAY = 0.55;
var RIPPLE_SOLID_LAG_WAVES = 1;
function getRippleFrontExtentPx(waveWidth) {
  return (RIPPLE_TRAIL_COUNT + 0.5) * waveWidth;
}
function rippleStop(waveWidth, waves) {
  const v = `var(${REVEAL_VAR})`;
  const offset = roundTo(waves * waveWidth, 2);
  if (offset === 0) return v;
  return `calc(${v} ${offset > 0 ? '+' : '-'} ${Math.abs(offset)}px)`;
}
function rippleStops(waveWidth, invert) {
  const at = (alpha) => {
    const a = invert ? 1 - alpha : alpha;
    return a === 0
      ? 'transparent'
      : a === 1
        ? '#000'
        : `rgba(0, 0, 0, ${roundTo(a, 3)})`;
  };
  const stops = [
    `${at(1)} 0 ${rippleStop(waveWidth, -RIPPLE_SOLID_LAG_WAVES)}`,
    `${at(0)} ${rippleStop(waveWidth, -0.5)}`,
  ];
  for (let wave = 0; wave <= RIPPLE_TRAIL_COUNT; wave += 1) {
    const alpha =
      wave === 0
        ? RIPPLE_CREST_ALPHA
        : RIPPLE_CREST_ALPHA * RIPPLE_TRAIL_DECAY ** wave;
    stops.push(`${at(alpha)} ${rippleStop(waveWidth, wave)}`);
    stops.push(`${at(0)} ${rippleStop(waveWidth, wave + 0.5)}`);
  }
  return stops.join(', ');
}
function getRippleRevealSpec(center, viewport, waveWidth) {
  return {
    from: 0,
    to:
      getMaxRadiusToCorners(center, viewport) * CIRCLE_SIZE_FACTOR +
      getRippleFrontExtentPx(waveWidth),
    maskImage: `radial-gradient(circle at ${roundTo(center.x, 2)}px ${roundTo(center.y, 2)}px, ${rippleStops(waveWidth, false)})`,
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
  };
}
function getRippleReverseRevealSpec(center, viewport, waveWidth) {
  const front = getRippleFrontExtentPx(waveWidth);
  return {
    from: getMaxRadiusToCorners(center, viewport) + front,
    to: -front,
    maskImage: `radial-gradient(circle at ${roundTo(center.x, 2)}px ${roundTo(center.y, 2)}px, ${rippleStops(waveWidth, true)})`,
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
  };
}
function getRippleMaskSpec(center, viewport, waveWidth, reverse = false) {
  return reverse
    ? getRippleReverseRevealSpec(center, viewport, waveWidth)
    : getRippleRevealSpec(center, viewport, waveWidth);
}
function isRippleAnimationType(type) {
  return type === ThemeAnimationType.RIPPLE;
}
var FULL_CIRCLE_DEG = 360;
function conicAt(center) {
  return `${roundTo(center.x, 2)}px ${roundTo(center.y, 2)}px`;
}
var CLOCK_SWEEP_TAIL_DEG = 12;
function getClockSweepRevealSpec(center) {
  const v = `var(${SWEEP_VAR})`;
  return {
    from: 0,
    to: FULL_CIRCLE_DEG + CLOCK_SWEEP_TAIL_DEG,
    maskImage: `conic-gradient(from 0deg at ${conicAt(center)}, #000 0 calc(${v} - ${CLOCK_SWEEP_TAIL_DEG}deg), transparent ${v})`,
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
    varName: SWEEP_VAR,
    unit: 'deg',
  };
}
function getFanBladeStepDeg(bladeCount) {
  return roundTo(FULL_CIRCLE_DEG / bladeCount, 4);
}
function getFanRevealSpec(center, bladeCount) {
  const v = `var(${SWEEP_VAR})`;
  const step = getFanBladeStepDeg(bladeCount);
  return {
    from: 0,
    to: step,
    maskImage: `repeating-conic-gradient(from 0deg at ${conicAt(center)}, #000 0 ${v}, transparent ${v} ${step}deg)`,
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
    varName: SWEEP_VAR,
    unit: 'deg',
  };
}
function isSweepAnimationType(type) {
  return (
    type === ThemeAnimationType.CLOCK_SWEEP || type === ThemeAnimationType.FAN
  );
}
function getFanReverseRevealSpec(center, bladeCount) {
  const v = `var(${SWEEP_VAR})`;
  const step = getFanBladeStepDeg(bladeCount);
  return {
    from: step,
    to: 0,
    maskImage: `repeating-conic-gradient(from 0deg at ${conicAt(center)}, transparent 0 ${v}, #000 ${v} ${step}deg)`,
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
    varName: SWEEP_VAR,
    unit: 'deg',
  };
}
function getClockSweepReverseRevealSpec(center) {
  const v = `var(${SWEEP_VAR})`;
  return {
    from: FULL_CIRCLE_DEG + CLOCK_SWEEP_TAIL_DEG,
    to: 0,
    maskImage: `conic-gradient(from 0deg at ${conicAt(center)}, transparent 0 calc(${v} - ${CLOCK_SWEEP_TAIL_DEG}deg), #000 ${v})`,
    maskSize: '100% 100%',
    maskRepeat: 'no-repeat',
    varName: SWEEP_VAR,
    unit: 'deg',
  };
}
function getSweepMaskSpec(type, center, bladeCount, reverse = false) {
  if (type === ThemeAnimationType.FAN) {
    return reverse
      ? getFanReverseRevealSpec(center, bladeCount)
      : getFanRevealSpec(center, bladeCount);
  }
  return reverse
    ? getClockSweepReverseRevealSpec(center)
    : getClockSweepRevealSpec(center);
}
var SHAPE_GEOMETRY = {
  [ThemeAnimationType.CIRCLE]: getCircleMaskGeometry,
  [ThemeAnimationType.SQUARE]: getSquareMaskGeometry,
  [ThemeAnimationType.DIAMOND]: getDiamondMaskGeometry,
  [ThemeAnimationType.RECTANGLE]: getRectangleMaskGeometry,
  [ThemeAnimationType.HEXAGON]: getHexagonMaskGeometry,
  [ThemeAnimationType.TRIANGLE]: getTriangleMaskGeometry,
  [ThemeAnimationType.STAR]: getStarMaskGeometry,
};
function isShapeAnimationType(type) {
  return type in SHAPE_GEOMETRY;
}
function isBlurAnimationType(type) {
  return type === ThemeAnimationType.CIRCLE_BLUR;
}
function getMaskGeometry(type, center, viewport, blurAmount = 2) {
  if (isShapeAnimationType(type)) return SHAPE_GEOMETRY[type](center, viewport);
  if (isBlurAnimationType(type))
    return getBlurCircleMaskGeometry(center, viewport, blurAmount);
  return getCircleMaskGeometry(center, viewport);
}

// packages/core/src/styles.ts
var DURATION_VAR = '--theme-switch-duration';
var EASING_VAR = '--theme-switch-easing';
var HOLE_RADIUS_VAR = '--theme-switch-radius';
function getAnimationName(type) {
  return `theme-switch-${type}`;
}
function buildHoleAnimationCSS(hole, duration, easing, name) {
  const safeDuration =
    Number.isFinite(duration) && duration >= 0
      ? duration
      : THEME_ANIMATION_DEFAULTS.duration;
  return `:root {
  ${DURATION_VAR}: ${safeDuration}ms;
  ${EASING_VAR}: ${easing};
}
@property ${HOLE_RADIUS_VAR} {
  syntax: "<length>";
  inherits: false;
  initial-value: 0px;
}
::view-transition-old(root),
::view-transition-new(root) {
  animation: none;
  mix-blend-mode: normal;
}
@keyframes ${name} {
  from {
    ${HOLE_RADIUS_VAR}: ${hole.startRadius}px;
  }
  to {
    ${HOLE_RADIUS_VAR}: 0px;
  }
}
::view-transition-new(root) {
  mask-image: radial-gradient(circle at ${hole.cx}px ${hole.cy}px, transparent calc(var(${HOLE_RADIUS_VAR}) - 0.5px), #000 calc(var(${HOLE_RADIUS_VAR}) + 0.5px));
  mask-size: 100% 100%;
  mask-position: 0 0;
  mask-repeat: no-repeat;
  animation: ${name} var(${DURATION_VAR}, ${THEME_ANIMATION_DEFAULTS.duration}ms) ease-in-out both;
  animation: ${name} var(${DURATION_VAR}, ${THEME_ANIMATION_DEFAULTS.duration}ms) var(${EASING_VAR}, ease-in-out) both;
}
`;
}
function buildRevealAnimationCSS(reveal, duration, easing, name) {
  const safeDuration =
    Number.isFinite(duration) && duration >= 0
      ? duration
      : THEME_ANIMATION_DEFAULTS.duration;
  const varName = reveal.varName ?? REVEAL_VAR;
  const unit = reveal.unit ?? 'px';
  const syntax = unit === 'deg' ? '<angle>' : '<length>';
  const zero = unit === 'deg' ? '0deg' : '0px';
  return `:root {
  ${DURATION_VAR}: ${safeDuration}ms;
  ${EASING_VAR}: ${easing};
}
@property ${varName} {
  syntax: "${syntax}";
  inherits: false;
  initial-value: ${zero};
}
::view-transition-old(root),
::view-transition-new(root) {
  animation: none;
  mix-blend-mode: normal;
}
@keyframes ${name} {
  from {
    ${varName}: ${reveal.from}${unit};
  }
  to {
    ${varName}: ${reveal.to}${unit};
  }
}
::view-transition-new(root) {
  mask-image: ${reveal.maskImage};
  mask-size: ${reveal.maskSize};
  mask-position: 0 0;
  mask-repeat: ${reveal.maskRepeat};
  animation: ${name} var(${DURATION_VAR}, ${THEME_ANIMATION_DEFAULTS.duration}ms) ease-in-out both;
  animation: ${name} var(${DURATION_VAR}, ${THEME_ANIMATION_DEFAULTS.duration}ms) var(${EASING_VAR}, ease-in-out) both;
}
`;
}
function buildQrGridAnimationCSS(spec, duration, easing, name) {
  const safeDuration =
    Number.isFinite(duration) && duration >= 0
      ? duration
      : THEME_ANIMATION_DEFAULTS.duration;
  const animation =
    () => `animation: ${name} var(${DURATION_VAR}, ${THEME_ANIMATION_DEFAULTS.duration}ms) ease-in-out both;
  animation: ${name} var(${DURATION_VAR}, ${THEME_ANIMATION_DEFAULTS.duration}ms) var(${EASING_VAR}, ease-in-out) both;`;
  return `:root {
  ${DURATION_VAR}: ${safeDuration}ms;
  ${EASING_VAR}: ${easing};
}
@property ${REVEAL_VAR} {
  syntax: "<length>";
  inherits: false;
  initial-value: 0px;
}
::view-transition-old(root),
::view-transition-new(root) {
  animation: none;
  mix-blend-mode: normal;
}
@keyframes ${name} {
  from {
    ${REVEAL_VAR}: ${spec.from}px;
  }
  to {
    ${REVEAL_VAR}: ${spec.to}px;
  }
}
::view-transition-new(root) {
  mask-image: ${spec.baselineImage};
  mask-size: ${spec.baselineSize};
  mask-position: 0 0;
  mask-repeat: repeat;
  ${animation()}
}
@supports (mask-composite: intersect) {
  ::view-transition-new(root) {
    mask-image: ${spec.cellImage};
    mask-size: ${spec.cellSize};
    mask-position: 0 0, 0 0;
    mask-repeat: repeat, repeat;
    mask-composite: intersect;
    ${animation()}
  }
}
`;
}
function buildAnimationCSS({
  animationType,
  geometry,
  duration,
  easing,
  holeGeometry,
  reveal,
  qrGrid,
}) {
  const name = getAnimationName(animationType);
  if (holeGeometry)
    return buildHoleAnimationCSS(holeGeometry, duration, easing, name);
  if (reveal) return buildRevealAnimationCSS(reveal, duration, easing, name);
  if (qrGrid) return buildQrGridAnimationCSS(qrGrid, duration, easing, name);
  if (!geometry)
    throw new TypeError(
      'buildAnimationCSS: mask-size \u9A71\u52A8\u7684\u7C7B\u578B\u5FC5\u987B\u63D0\u4F9B geometry\uFF08reveal / holeGeometry \u5206\u652F\u9664\u5916\uFF09',
    );
  const safeDuration =
    Number.isFinite(duration) && duration >= 0
      ? duration
      : THEME_ANIMATION_DEFAULTS.duration;
  return `:root {
  ${DURATION_VAR}: ${safeDuration}ms;
  ${EASING_VAR}: ${easing};
}
::view-transition-old(root),
::view-transition-new(root) {
  animation: none;
  mix-blend-mode: normal;
}
@keyframes ${name} {
  from {
    mask-size: ${geometry.startSize};
    mask-position: ${geometry.startPosition};
  }
  to {
    mask-size: ${geometry.endSize};
    mask-position: ${geometry.endPosition};
  }
}
::view-transition-new(root) {
  mask-image: ${geometry.maskImage};
  mask-repeat: no-repeat;
  will-change: mask-size, mask-position;
  animation: ${name} var(${DURATION_VAR}, ${THEME_ANIMATION_DEFAULTS.duration}ms) ease-in-out both;
  animation: ${name} var(${DURATION_VAR}, ${THEME_ANIMATION_DEFAULTS.duration}ms) var(${EASING_VAR}, ease-in-out) both;
}
`;
}
function removeAnimationStyle(doc) {
  doc
    .querySelectorAll(`style#${THEME_ANIMATION_STYLE_ID}`)
    .forEach((node) => node.remove());
}
function injectAnimationStyle(doc, css) {
  removeAnimationStyle(doc);
  const style = doc.createElement('style');
  style.id = THEME_ANIMATION_STYLE_ID;
  style.textContent = css;
  (doc.head ?? doc.documentElement).appendChild(style);
  return style;
}

// packages/core/src/uncontrolled.ts
function getStorage(doc) {
  try {
    return doc.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}
function readStoredTheme(doc, key = THEME_STORAGE_KEY) {
  try {
    const raw = getStorage(doc)?.getItem(key);
    return raw === 'dark' || raw === 'light' ? raw : null;
  } catch {
    return null;
  }
}
function writeStoredTheme(doc, isDark, key = THEME_STORAGE_KEY) {
  try {
    getStorage(doc)?.setItem(key, isDark ? 'dark' : 'light');
  } catch {}
}
function hasThemeClass(doc, className) {
  return doc.documentElement.classList.contains(className);
}
function applyThemeClass(doc, isDark, className) {
  doc.documentElement.classList.toggle(className, isDark);
}
function syncThemeOnMount(doc, className, key = THEME_STORAGE_KEY) {
  const stored = readStoredTheme(doc, key);
  if (stored === null) return null;
  const isDark = stored === 'dark';
  applyThemeClass(doc, isDark, className);
  return isDark;
}
function observeThemeClass(doc, className, onChange, key = THEME_STORAGE_KEY) {
  let last;
  const read = () => {
    const dark = hasThemeClass(doc, className);
    if (dark !== last) {
      last = dark;
      onChange(dark);
    }
  };
  read();
  let observer;
  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(read);
    observer.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }
  const onStorage = (event) => {
    if (event.key === key) read();
  };
  doc.defaultView?.addEventListener('storage', onStorage);
  return () => {
    observer?.disconnect();
    doc.defaultView?.removeEventListener('storage', onStorage);
  };
}

// packages/core/src/orchestrate.ts
var SKIP_TRANSITION = /* @__PURE__ */ Symbol.for(
  'theme-switch-animation.skip-transition',
);
function supportsViewTransition(doc) {
  return !!doc && typeof doc.startViewTransition === 'function';
}
function prefersReducedMotion(win) {
  if (!win || typeof win.matchMedia !== 'function') return false;
  try {
    return win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
function shouldSkipTransition(doc) {
  if (!supportsViewTransition(doc)) return true;
  return prefersReducedMotion(doc.defaultView);
}
function getViewportSize(doc) {
  const win = doc.defaultView;
  return {
    width: win?.innerWidth ?? doc.documentElement.clientWidth,
    height: win?.innerHeight ?? doc.documentElement.clientHeight,
  };
}
var pendingCleanups = /* @__PURE__ */ new WeakMap();
function scheduleCleanup(doc, delay, node) {
  const previous = pendingCleanups.get(doc);
  if (previous !== void 0) clearTimeout(previous);
  const timer = setTimeout(() => {
    if (pendingCleanups.get(doc) === timer) pendingCleanups.delete(doc);
    if (node.isConnected) removeAnimationStyle(doc);
  }, delay);
  pendingCleanups.set(doc, timer);
}
function cancelCleanup(doc) {
  const timer = pendingCleanups.get(doc);
  if (timer !== void 0) {
    clearTimeout(timer);
    pendingCleanups.delete(doc);
  }
}
function resolveDocument(doc) {
  if (doc !== void 0) return doc;
  return typeof document === 'undefined' ? null : document;
}
function isSkippedTransitionError(error) {
  if (error === null || typeof error !== 'object') return false;
  const name = error.name;
  if (typeof name === 'string' && name === 'AbortError') return true;
  const message = error.message;
  return (
    typeof message === 'string' &&
    /transition.*skip|skip.*transition/i.test(message)
  );
}
function runThemeTransition(params) {
  const { domUpdate, trigger, nextIsDark } = params;
  const doc = resolveDocument(params.doc);
  const resolved = resolveAnimationOptions(params.options);
  if (
    !supportsViewTransition(doc) ||
    (!params.force && prefersReducedMotion(doc.defaultView))
  ) {
    let finished2;
    try {
      finished2 = Promise.resolve(domUpdate()).then(() => void 0);
    } catch (error) {
      finished2 = Promise.reject(error);
    }
    finished2.catch(() => {});
    return { animated: false, finished: finished2 };
  }
  const viewport = getViewportSize(doc);
  const center = getTriggerCenter(trigger, viewport);
  const toDark = nextIsDark ?? !hasThemeClass(doc, resolved.darkClassName);
  const reverseCapable =
    resolved.animationType === ThemeAnimationType.CIRCLE ||
    resolved.animationType === ThemeAnimationType.FAN ||
    resolved.animationType === ThemeAnimationType.RIPPLE ||
    resolved.animationType === ThemeAnimationType.CLOCK_SWEEP ||
    resolved.animationType === ThemeAnimationType.CURTAIN ||
    isPanelReverseAnimationType(resolved.animationType) ||
    isBlurAnimationType(resolved.animationType) ||
    resolved.animationType === ThemeAnimationType.DIAMOND ||
    resolved.animationType === ThemeAnimationType.TRIANGLE ||
    resolved.animationType === ThemeAnimationType.HEXAGON;
  const collapse =
    reverseCapable &&
    (resolved.reverse === true || (resolved.reverse === 'auto' && !toDark));
  const holeGeometry =
    collapse && resolved.animationType === ThemeAnimationType.CIRCLE
      ? getCircleRevertHoleGeometry(center, viewport)
      : void 0;
  const qrGridDot =
    isQrGridAnimationType(resolved.animationType) &&
    resolved.cellShape === 'dot'
      ? getQrGridDotRevealSpec(resolved.cellSize)
      : void 0;
  const reveal = isRevealAnimationType(resolved.animationType)
    ? getRevealMaskSpec(
        resolved.animationType,
        resolved.direction,
        resolved.slatWidth,
        viewport,
        collapse,
      )
    : isRippleAnimationType(resolved.animationType)
      ? getRippleMaskSpec(center, viewport, resolved.waveWidth, collapse)
      : isSweepAnimationType(resolved.animationType)
        ? getSweepMaskSpec(
            resolved.animationType,
            center,
            resolved.bladeCount,
            collapse,
          )
        : (qrGridDot ??
          (collapse && isPanelReverseAnimationType(resolved.animationType)
            ? getPanelReverseMaskSpec(resolved.animationType, center, viewport)
            : collapse && isBlurAnimationType(resolved.animationType)
              ? getBlurCircleReverseRevealSpec(
                  center,
                  viewport,
                  resolved.blurAmount,
                )
              : collapse &&
                  resolved.animationType === ThemeAnimationType.DIAMOND
                ? getDiamondReverseRevealSpec(center, viewport)
                : collapse &&
                    resolved.animationType === ThemeAnimationType.TRIANGLE
                  ? getTriangleReverseRevealSpec(center, viewport)
                  : collapse &&
                      resolved.animationType === ThemeAnimationType.HEXAGON
                    ? getHexagonReverseRevealSpec(center, viewport)
                    : void 0));
  const qrGrid =
    isQrGridAnimationType(resolved.animationType) && !qrGridDot
      ? getQrGridMaskSpec(resolved.direction, resolved.cellSize)
      : void 0;
  const geometry =
    reveal || qrGrid
      ? void 0
      : getMaskGeometry(
          resolved.animationType,
          center,
          viewport,
          resolved.blurAmount,
        );
  const css = buildAnimationCSS({
    animationType: resolved.animationType,
    geometry,
    reveal,
    qrGrid,
    holeGeometry,
    duration: resolved.duration,
    easing: resolved.easing,
  });
  const node = injectAnimationStyle(doc, css);
  let transition;
  const wrapped = async () => {
    const result = await domUpdate();
    if (result === SKIP_TRANSITION) transition?.skipTransition?.();
  };
  try {
    transition = doc.startViewTransition(wrapped);
  } catch (error) {
    removeAnimationStyle(doc);
    domUpdate();
    throw error;
  }
  const finished = transition.finished.then(
    () => {
      scheduleCleanup(doc, resolved.duration, node);
    },
    (error) => {
      if (node.isConnected) {
        cancelCleanup(doc);
        removeAnimationStyle(doc);
      }
      if (isSkippedTransitionError(error)) return;
      throw error;
    },
  );
  finished.catch(() => {});
  transition.ready?.catch(() => {});
  transition.updateCallbackDone?.catch(() => {});
  return { animated: true, finished };
}

// packages/core/src/controlled-sync.ts
var THEME_SYNC_TIMEOUT_MS = 300;
function waitForThemeSync({
  doc,
  darkClassName,
  nextIsDark,
  timeoutMs = THEME_SYNC_TIMEOUT_MS,
}) {
  const themeAttributes = ['data-theme', 'data-color-mode', 'data-mode'];
  const hasExpectedThemeAttribute = () =>
    themeAttributes.some((name) => {
      const value = doc.documentElement.getAttribute(name);
      return nextIsDark
        ? value === 'dark' || value === darkClassName
        : value === 'light';
    });
  const synced = () =>
    hasThemeClass(doc, darkClassName) === nextIsDark ||
    hasExpectedThemeAttribute();
  if (synced()) return Promise.resolve(true);
  if (typeof MutationObserver === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        const name = mutation.attributeName;
        if (
          (name === 'class' ||
            (name !== null && themeAttributes.includes(name))) &&
          synced()
        ) {
          return settle(true);
        }
      }
    });
    const timer = setTimeout(() => settle(synced()), timeoutMs);
    function settle(value) {
      if (settled) return;
      settled = true;
      observer.disconnect();
      clearTimeout(timer);
      if (!value && isDevEnvironment()) {
        console.warn(
          `[theme-switch-animation] ${timeoutMs}ms \u5185\u672A\u89C2\u5BDF\u5230\u4E3B\u9898\u540C\u6B65\uFF08class / data-theme / data-color-mode / data-mode\uFF09\uFF0C\u672C\u6B21\u5207\u6362\u8DF3\u8FC7\u52A8\u753B\u3001\u76F4\u5207\u5904\u7406\u3002`,
        );
      }
      resolve(value);
    }
    observer.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ['class', ...themeAttributes],
    });
  });
}
export {
  BLADE_COUNT_DEFAULT,
  BLINDS_FEATHER_RATIO,
  BLINDS_MAX_FEATHER_PX,
  BLUR_MASK_DEVIATION_FACTOR,
  BLUR_MAX_MASK_SIZE,
  CELL_SIZE_DEFAULT,
  CIRCLE_MASK_IMAGE,
  CIRCLE_SIZE_FACTOR,
  CLOCK_SWEEP_TAIL_DEG,
  CURTAIN_FEATHER_PX,
  DIAMOND_COVERAGE_FACTOR,
  DIAMOND_MASK_IMAGE,
  DIAMOND_REVERSE_COVERAGE_FACTOR,
  DURATION_VAR,
  EASING_VAR,
  FULL_CIRCLE_DEG,
  HEXAGON_COVERAGE_FACTOR,
  HEXAGON_MASK_IMAGE,
  HEXAGON_REVERSE_APOTHEM_FACTOR,
  HEXAGON_REVERSE_COVERAGE_FACTOR,
  HOLE_RADIUS_VAR,
  MAX_BLADE_COUNT,
  MAX_CELL_SIZE,
  MAX_SLAT_WIDTH,
  MAX_WAVE_WIDTH,
  MIN_BLADE_COUNT,
  MIN_CELL_SIZE,
  MIN_SLAT_WIDTH,
  MIN_WAVE_WIDTH,
  QR_GRID_CELL_PX,
  RECTANGLE_COVERAGE_MARGIN,
  REVEAL_VAR,
  RIPPLE_CREST_ALPHA,
  RIPPLE_TRAIL_COUNT,
  SCAN_BAND_ALPHA,
  SCAN_BAND_WIDTH_PX,
  SCAN_FADE_WIDTH_PX,
  SHAPE_REVERSE_FEATHER_PX,
  SKIP_TRANSITION,
  SLAT_WIDTH_DEFAULT,
  SOLID_RECT_MASK_IMAGE,
  SQUARE_COVERAGE_MARGIN,
  STAR_CIRCUMRADIUS_FACTOR,
  STAR_INNER_RATIO,
  STAR_MASK_IMAGE,
  SWEEP_VAR,
  THEME_ANIMATION_DEFAULTS,
  THEME_ANIMATION_STYLE_ID,
  THEME_STORAGE_KEY,
  THEME_SYNC_TIMEOUT_MS,
  TRIANGLE_CIRCUMRADIUS_FACTOR,
  TRIANGLE_MASK_IMAGE,
  TRIANGLE_REVERSE_COVERAGE_FACTOR,
  TRIANGLE_REVERSE_INRADIUS_FACTOR,
  ThemeAnimationDirection,
  ThemeAnimationType,
  WAVE_WIDTH_DEFAULT,
  applyThemeClass,
  buildAnimationCSS,
  getAnimationName,
  getBlindsFeatherPx,
  getBlurCircleMaskGeometry,
  getBlurCircleMaskImage,
  getBlurCircleReverseRevealSpec,
  getCircleMaskGeometry,
  getCircleRevertHoleGeometry,
  getClockSweepRevealSpec,
  getClockSweepReverseRevealSpec,
  getCurtainMaskSpec,
  getCurtainRevealSpec,
  getCurtainReverseRevealSpec,
  getDiamondMaskGeometry,
  getDiamondReverseRevealSpec,
  getFanBladeStepDeg,
  getFanRevealSpec,
  getFanReverseRevealSpec,
  getHexagonMaskGeometry,
  getHexagonReverseRevealSpec,
  getMaskGeometry,
  getMaxRadiusToCorners,
  getPanelReverseMaskSpec,
  getQrGridDotRevealSpec,
  getQrGridMaskSpec,
  getRectangleMaskGeometry,
  getRectangleReverseRevealSpec,
  getRevealMaskSpec,
  getRippleFrontExtentPx,
  getRippleMaskSpec,
  getRippleRevealSpec,
  getRippleReverseRevealSpec,
  getSquareMaskGeometry,
  getSquareReverseRevealSpec,
  getStarMaskGeometry,
  getSweepMaskSpec,
  getTriangleMaskGeometry,
  getTriangleReverseRevealSpec,
  getTriggerCenter,
  getViewportSize,
  hasThemeClass,
  injectAnimationStyle,
  isBlurAnimationType,
  isDevEnvironment,
  isPanelReverseAnimationType,
  isQrGridAnimationType,
  isRevealAnimationType,
  isRippleAnimationType,
  isShapeAnimationType,
  isSweepAnimationType,
  observeThemeClass,
  prefersReducedMotion,
  readStoredTheme,
  removeAnimationStyle,
  resolveAnimationOptions,
  runThemeTransition,
  shouldSkipTransition,
  supportsViewTransition,
  syncThemeOnMount,
  waitForThemeSync,
  writeStoredTheme,
};
