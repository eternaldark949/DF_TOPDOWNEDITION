// ===== LV2 DIRECTORY =====
// The engine's data layer: the registry, data structures, loading and default libraries. See README.md.
export { assetLibrary, mergeDefinition } from './registry.mjs';
export { identifier, nonnegative, jsonCopy, freeze } from './values.mjs';
export { STRUCTURES, validatePropCatalog, validateMapLayout, checkLook, validateSkeleton, validateGarment, validateBody, validateBodyBuild, BODY_FIELDS, validateClipSet, validateCarry, validateLocomotion, validateDoorKind, validateDrawing, validateMaterial, validateTexture, validateMap, mapDefinition, validateLibrary, validateRegistered, doorKindsOf, validateScreen, screensOf, scenesOf, validateFont, fontsOf, validateScreenStyle, screenStylesOf, validateFilmGrain, filmGrainOf, baseGradeOf, validateItem, validateStatusEffect } from './structures.mjs';
export { ENGINE_LIBRARIES, createEngineRegistry } from './defaults/index.mjs';
export { resolvePlacement, resolveLayout, resolvePropLook, isMovable } from './loading.mjs';
