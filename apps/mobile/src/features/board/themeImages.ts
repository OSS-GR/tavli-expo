/**
 * Theme images for Metro.
 *
 * Metro can only bundle images named in a literal `require()`. The theme
 * manifest names its images as data, so this file maps every manifest
 * image key to its `require`. Metro picks the @2x / @3x file by itself.
 *
 * Add a block here when you add a theme. A test checks that every image of
 * every bundled theme is in this map.
 */

/** Metro asset ids by theme id, then by manifest image key. */
export const THEME_IMAGES: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'walnut-kafeneio': {
    boardPortrait: require('@tavli/themes/walnut-kafeneio/board-portrait.webp'),
    shadePortrait: require('@tavli/themes/walnut-kafeneio/shade-portrait.webp'),
    boardLandscape: require('@tavli/themes/walnut-kafeneio/board-landscape.webp'),
    shadeLandscape: require('@tavli/themes/walnut-kafeneio/shade-landscape.webp'),
    boardLandscapeWide: require('@tavli/themes/walnut-kafeneio/board-landscape-wide.webp'),
    shadeLandscapeWide: require('@tavli/themes/walnut-kafeneio/shade-landscape-wide.webp'),
    boardLandscapeDeep: require('@tavli/themes/walnut-kafeneio/board-landscape-deep.webp'),
    shadeLandscapeDeep: require('@tavli/themes/walnut-kafeneio/shade-landscape-deep.webp'),
    pointEbony: require('@tavli/themes/walnut-kafeneio/point-ebony.webp'),
    pointBone: require('@tavli/themes/walnut-kafeneio/point-bone.webp'),
  },
  'olive-inlay': {
    boardPortrait: require('@tavli/themes/olive-inlay/board-portrait.webp'),
    shadePortrait: require('@tavli/themes/olive-inlay/shade-portrait.webp'),
    boardLandscape: require('@tavli/themes/olive-inlay/board-landscape.webp'),
    shadeLandscape: require('@tavli/themes/olive-inlay/shade-landscape.webp'),
    boardLandscapeWide: require('@tavli/themes/olive-inlay/board-landscape-wide.webp'),
    shadeLandscapeWide: require('@tavli/themes/olive-inlay/shade-landscape-wide.webp'),
    boardLandscapeDeep: require('@tavli/themes/olive-inlay/board-landscape-deep.webp'),
    shadeLandscapeDeep: require('@tavli/themes/olive-inlay/shade-landscape-deep.webp'),
    pointWenge: require('@tavli/themes/olive-inlay/point-wenge.webp'),
    pointMahogany: require('@tavli/themes/olive-inlay/point-mahogany.webp'),
  },
  'kafeneio-night': {
    boardPortrait: require('@tavli/themes/kafeneio-night/board-portrait.webp'),
    shadePortrait: require('@tavli/themes/kafeneio-night/shade-portrait.webp'),
    boardLandscape: require('@tavli/themes/kafeneio-night/board-landscape.webp'),
    shadeLandscape: require('@tavli/themes/kafeneio-night/shade-landscape.webp'),
    boardLandscapeWide: require('@tavli/themes/kafeneio-night/board-landscape-wide.webp'),
    shadeLandscapeWide: require('@tavli/themes/kafeneio-night/shade-landscape-wide.webp'),
    boardLandscapeDeep: require('@tavli/themes/kafeneio-night/board-landscape-deep.webp'),
    shadeLandscapeDeep: require('@tavli/themes/kafeneio-night/shade-landscape-deep.webp'),
    pointRosewood: require('@tavli/themes/kafeneio-night/point-rosewood.webp'),
    pointAsh: require('@tavli/themes/kafeneio-night/point-ash.webp'),
  },
  'carved-walnut': {
    boardPortrait: require('@tavli/themes/carved-walnut/board-portrait.webp'),
    shadePortrait: require('@tavli/themes/carved-walnut/shade-portrait.webp'),
    boardLandscape: require('@tavli/themes/carved-walnut/board-landscape.webp'),
    shadeLandscape: require('@tavli/themes/carved-walnut/shade-landscape.webp'),
    boardLandscapeWide: require('@tavli/themes/carved-walnut/board-landscape-wide.webp'),
    shadeLandscapeWide: require('@tavli/themes/carved-walnut/shade-landscape-wide.webp'),
    boardLandscapeDeep: require('@tavli/themes/carved-walnut/board-landscape-deep.webp'),
    shadeLandscapeDeep: require('@tavli/themes/carved-walnut/shade-landscape-deep.webp'),
    pointEbony: require('@tavli/themes/carved-walnut/point-ebony.webp'),
    pointBone: require('@tavli/themes/carved-walnut/point-bone.webp'),
  },
};
