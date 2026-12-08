type AmbientMotion = 'none' | 'relight' | 'sheen' | 'glow' | 'shimmer' | 'parallax' | 'push' | 'focus' | 'mist' | 'current' | 'develop';
/** Retired after 4.21: each still loads, as its closest photo-aware replacement. */
type LegacyAmbientMotion = 'caustics' | 'grain' | 'trace' | 'tidal' | 'weave' | 'breeze' | 'reform' | 'print' | 'unfold';
declare const DEPRECATED_MOTIONS: Readonly<Record<LegacyAmbientMotion, AmbientMotion>>;
declare const MOTION_STYLES: readonly [{
    readonly value: "none";
    readonly mode: "none";
    readonly group: "Still";
    readonly label: "Off";
    readonly description: "Keep the image still. Hover stays available.";
}, {
    readonly value: "relight";
    readonly mode: "relight";
    readonly group: "Light";
    readonly label: "Relight";
    readonly description: "A key light circles the subject and models its own relief, like moving a lamp around a sculpture.";
}, {
    readonly value: "sheen";
    readonly mode: "sheen";
    readonly group: "Light";
    readonly label: "Specular sweep";
    readonly description: "One slow pass of light glances across the highlights and follows their form, then rests.";
}, {
    readonly value: "glow";
    readonly mode: "glow";
    readonly group: "Light";
    readonly label: "Highlight bloom";
    readonly description: "The brightest areas breathe a soft halo into their surroundings. Shadows stay deep.";
}, {
    readonly value: "shimmer";
    readonly mode: "shimmer";
    readonly group: "Light";
    readonly label: "Glints";
    readonly description: "Sparse glints on bright fine detail, like light on water, metal or an eye. Everything else holds still.";
}, {
    readonly value: "parallax";
    readonly mode: "parallax";
    readonly group: "Depth";
    readonly label: "Parallax";
    readonly description: "A slow camera drift: the subject moves against its background, read from the photo’s own depth cues.";
}, {
    readonly value: "push";
    readonly mode: "push";
    readonly group: "Depth";
    readonly label: "Slow push";
    readonly description: "A gentle push toward the subject and back, with nearer areas moving slightly more.";
}, {
    readonly value: "focus";
    readonly mode: "focus";
    readonly group: "Depth";
    readonly label: "Focus pull";
    readonly description: "Focus racks from the subject to the background and back; the characters soften out of focus.";
}, {
    readonly value: "mist";
    readonly mode: "mist";
    readonly group: "Atmosphere";
    readonly label: "Mist";
    readonly description: "Soft mist drifts through the distance and plain areas, leaving the subject clear.";
}, {
    readonly value: "current";
    readonly mode: "current";
    readonly group: "Atmosphere";
    readonly label: "Drift";
    readonly description: "Water swells and glints, falls stream down, sky and clouds drift slowly, like a cinemagraph. Subjects and buildings hold still.";
}, {
    readonly value: "develop";
    readonly mode: "develop";
    readonly group: "Reveal";
    readonly label: "Develop";
    readonly description: "The image holds, fades, then develops back in from its highlights to its shadows, like a print in the tray.";
}];

/** One public catalog for the hero, studio, documentation and integrations. */
declare const SURFACE_HOVERS: readonly [{
    readonly value: "none";
    readonly label: "Off";
    readonly group: "Still";
    readonly description: "Keep the artwork still under the pointer.";
}, {
    readonly value: "trail";
    readonly label: "Trail";
    readonly group: "Change characters";
    readonly description: "A fluid wake changes character density and settles behind your cursor.";
}, {
    readonly value: "dissolve";
    readonly label: "Dissolve";
    readonly group: "Change characters";
    readonly description: "Erase a soft path through the characters; the image gradually reforms.";
}, {
    readonly value: "contour";
    readonly label: "Contour";
    readonly group: "Change characters";
    readonly description: "Fine tonal rings trace your path without moving the grid.";
}, {
    readonly value: "etch";
    readonly label: "Emboss";
    readonly group: "Change characters";
    readonly description: "Press a light-and-shadow impression into the characters; the grid stays fixed.";
}, {
    readonly value: "ripple";
    readonly label: "Ripple rings";
    readonly group: "Change characters";
    readonly description: "Expanding light-and-shadow rings follow your stroke. Faster movement excites stronger rings; the grid stays still.";
}, {
    readonly value: "bleed";
    readonly label: "Ink bleed";
    readonly group: "Change characters";
    readonly description: "Ink wells up where the cursor rests, spreads along the paper grain, then dries back.";
}, {
    readonly value: "water";
    readonly label: "Water";
    readonly group: "Move the image";
    readonly description: "Soft ripples refract the image and settle after your stroke.";
}, {
    readonly value: "silk";
    readonly label: "Silk";
    readonly group: "Move the image";
    readonly description: "Directional folds follow the movement of your hand.";
}, {
    readonly value: "vortex";
    readonly label: "Vortex";
    readonly group: "Move the image";
    readonly description: "A swirling wake curls through the image.";
}, {
    readonly value: "magnetic";
    readonly label: "Magnetic Pull";
    readonly group: "Move the image";
    readonly description: "The image gathers toward your stroke, then relaxes.";
}, {
    readonly value: "scatter";
    readonly label: "Scatter";
    readonly group: "Move the image";
    readonly description: "Characters scatter in soft drifts from your stroke, then spring back into place.";
}, {
    readonly value: "elastic";
    readonly label: "Elastic";
    readonly group: "Move the image";
    readonly description: "Push the image with your stroke; it recoils past its rest once, then settles.";
}, {
    readonly value: "lens";
    readonly label: "Lens wake";
    readonly group: "Move the image";
    readonly description: "A soft magnifying wake brings details closer, then relaxes back into focus.";
}, {
    readonly value: "smudge";
    readonly label: "Smudge";
    readonly group: "Move the image";
    readonly description: "Drag the image in the direction of your stroke; a smooth, lingering pull settles without a bounce.";
}, {
    readonly value: "loupe";
    readonly label: "Loupe";
    readonly group: "Follow the cursor";
    readonly description: "A glass loupe glides after the cursor and magnifies what it covers, easing through a soft rim.";
}, {
    readonly value: "reveal";
    readonly label: "Reveal";
    readonly group: "Follow the cursor";
    readonly description: "A soft spotlight shows the original photograph through the characters.";
}, {
    readonly value: "repel";
    readonly label: "Repel";
    readonly group: "Follow the cursor";
    readonly description: "Characters part around the cursor and spring back with one soft rebound when it leaves.";
}, {
    readonly value: "tilt";
    readonly label: "Tilt";
    readonly group: "Follow the cursor";
    readonly description: "The image leans toward the cursor; bright areas sit nearer and move more, like a parallax card.";
}, {
    readonly value: "haze";
    readonly label: "Heat haze";
    readonly group: "Follow the cursor";
    readonly description: "A rising shimmer bends the characters above the cursor, livelier while you move.";
}];
/** Retired hover IDs and the effect each one now plays. Saved settings and old integrations keep working. */
declare const DEPRECATED_SURFACE_HOVERS: {
    readonly rake: "silk";
};
type DeprecatedSurfaceHover = keyof typeof DEPRECATED_SURFACE_HOVERS;
type SurfaceHover = typeof SURFACE_HOVERS[number]['value'];
/** Ranges, steps and defaults of the controls every hover shares, as the Studio and `mountHover` read them. */
declare const HOVER_CONTROLS: {
    readonly radius: {
        readonly label: "Hover size";
        readonly min: 0.1;
        readonly max: 1;
        readonly step: 0.05;
        readonly default: 0.2;
    };
    readonly strength: {
        readonly label: "Hover strength";
        readonly min: 0;
        readonly max: 1;
        readonly step: 0.05;
        readonly default: 0.55;
    };
    readonly decay: {
        readonly label: "Linger";
        readonly min: 0;
        readonly max: 1;
        readonly step: 0.05;
        readonly default: 0.5;
    };
};
/** The Studio's default hover. `mountHover` matches it, except that Trail starts with a wider radius (.45). */
declare const DEFAULT_HOVER: {
    readonly effect: "trail";
    readonly strength: 0.55;
    readonly radius: 0.2;
    readonly decay: 0.5;
    readonly scope: "all";
    readonly edgeSafe: false;
};
/** A current hover ID for any saved or legacy value, or undefined when it is unknown. */
declare function resolveSurfaceHover(value: unknown): SurfaceHover | undefined;

export { type AmbientMotion as A, type DeprecatedSurfaceHover as D, HOVER_CONTROLS as H, type LegacyAmbientMotion as L, MOTION_STYLES as M, type SurfaceHover as S, DEFAULT_HOVER as a, DEPRECATED_SURFACE_HOVERS as b, DEPRECATED_MOTIONS as c, SURFACE_HOVERS as d, resolveSurfaceHover as r };
