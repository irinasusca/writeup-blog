import { A as AmbientMotion, S as SurfaceHover } from './hover-catalog-CrmxlmUe.cjs';

interface StudioAnimationPreset {
    readonly id: string;
    readonly label: string;
    readonly description: string;
    readonly motion: {
        readonly type: AmbientMotion;
        readonly speed: number;
        readonly amount: number;
    };
    readonly hover: {
        readonly effect: SurfaceHover;
        readonly radius: number;
        readonly strength: number;
    };
}
/** Starting combinations, not new renderer styles. Preserve the image and its look. */
declare const STUDIO_ANIMATION_PRESETS: readonly [{
    readonly id: "quiet-light";
    readonly label: "Quiet light";
    readonly description: "A key light circles the subject’s own relief, with a soft magnifying wake.";
    readonly motion: {
        readonly type: "relight";
        readonly speed: 0.6;
        readonly amount: 0.8;
    };
    readonly hover: {
        readonly effect: "lens";
        readonly radius: 0.45;
        readonly strength: 0.5;
    };
}, {
    readonly id: "living-paper";
    readonly label: "Memory";
    readonly description: "A slow push toward the subject; the image leans toward your cursor.";
    readonly motion: {
        readonly type: "push";
        readonly speed: 0.5;
        readonly amount: 0.8;
    };
    readonly hover: {
        readonly effect: "tilt";
        readonly radius: 0.5;
        readonly strength: 0.45;
    };
}, {
    readonly id: "silver-grain";
    readonly label: "Silver light";
    readonly description: "Sparse glints on bright detail, with a fluid character trail.";
    readonly motion: {
        readonly type: "shimmer";
        readonly speed: 0.6;
        readonly amount: 0.9;
    };
    readonly hover: {
        readonly effect: "trail";
        readonly radius: 0.35;
        readonly strength: 0.55;
    };
}, {
    readonly id: "ripple-study";
    readonly label: "Still water";
    readonly description: "Smooth water and sky drift like a cinemagraph; your stroke sends out rings.";
    readonly motion: {
        readonly type: "current";
        readonly speed: 0.6;
        readonly amount: 0.8;
    };
    readonly hover: {
        readonly effect: "ripple";
        readonly radius: 0.45;
        readonly strength: 0.7;
    };
}, {
    readonly id: "unfolding-print";
    readonly label: "Darkroom";
    readonly description: "The print develops from its highlights; your cursor dissolves a soft path.";
    readonly motion: {
        readonly type: "develop";
        readonly speed: 0.7;
        readonly amount: 1;
    };
    readonly hover: {
        readonly effect: "dissolve";
        readonly radius: 0.35;
        readonly strength: 0.55;
    };
}, {
    readonly id: "silk-flow";
    readonly label: "Morning mist";
    readonly description: "Mist drifts through the distance; directional folds follow your hand.";
    readonly motion: {
        readonly type: "mist";
        readonly speed: 0.6;
        readonly amount: 1;
    };
    readonly hover: {
        readonly effect: "silk";
        readonly radius: 0.4;
        readonly strength: 0.5;
    };
}, {
    readonly id: "depth-study";
    readonly label: "Depth study";
    readonly description: "A slow parallax drift from the photo’s own depth, with a loupe under your cursor.";
    readonly motion: {
        readonly type: "parallax";
        readonly speed: 0.6;
        readonly amount: 0.9;
    };
    readonly hover: {
        readonly effect: "loupe";
        readonly radius: 0.35;
        readonly strength: 0.55;
    };
}];

export { STUDIO_ANIMATION_PRESETS as S, type StudioAnimationPreset as a };
