/**
 * Global movement tuning.
 *
 * Every number here is shared by all fighters; per-monster variety comes from
 * multipliers in {@link import('@/types').MonsterStats}. Keeping it that way
 * means "the game feels floaty" is a one-line fix rather than a balance pass
 * across six monsters.
 *
 * Units are pixels and seconds unless a name says otherwise. Anything named
 * `_FRAMES` is counted at {@link import('@/types').COMBAT_FRAME_RATE}.
 */

// -- Arena ------------------------------------------------------------------

/** Internal render resolution. The canvas is scaled to fit the window. */
export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
/** Tile size of the Tiled maps. */
export const TILE_SIZE = 16;

// -- Gravity & falling ------------------------------------------------------

export const GRAVITY = 2450;
/** Terminal velocity during a normal fall. */
export const MAX_FALL_SPEED = 880;
/** Terminal velocity while holding down — the fast-fall. */
export const FAST_FALL_SPEED = 1500;
/** Downward impulse applied the instant a fast-fall is triggered. */
export const FAST_FALL_IMPULSE = 620;
/**
 * Gravity multiplier applied while rising with the jump button released.
 * This is variable jump height: tap for a hop, hold for a full jump.
 */
export const LOW_JUMP_GRAVITY_MULTIPLIER = 2.4;
/** Extra gravity at the apex, which removes the "hang time" mushiness. */
export const APEX_GRAVITY_MULTIPLIER = 1.25;
/** Vertical speed below which the fighter is considered at the apex. */
export const APEX_THRESHOLD = 130;

// -- Horizontal movement ----------------------------------------------------

export const RUN_SPEED = 290;
export const GROUND_ACCELERATION = 3400;
export const AIR_ACCELERATION = 2100;
export const GROUND_FRICTION = 3200;
export const AIR_DRAG = 700;
/** Horizontal control retained while in hitstun. Low, so combos connect. */
export const HITSTUN_AIR_CONTROL = 0.12;

// -- Jumping ----------------------------------------------------------------

export const JUMP_VELOCITY = -735;
export const AIR_JUMP_VELOCITY = -660;
/**
 * Frames after walking off a ledge during which a jump still counts as
 * grounded. Without this, precise platform play feels like it's dropping
 * inputs even when the player pressed on time.
 */
export const COYOTE_FRAMES = 5;
/**
 * Frames a jump press is remembered for. Lets the player press jump slightly
 * before landing and still get the jump on the first grounded frame.
 */
export const JUMP_BUFFER_FRAMES = 6;
/** Frames an attack press is remembered for, enabling tight combo links. */
export const ATTACK_BUFFER_FRAMES = 8;

// -- Dodge ------------------------------------------------------------------

/** Horizontal speed of a directional dodge. */
export const DODGE_SPEED = 560;
/** Vertical speed of an upward-held air dodge. */
export const DODGE_RISE_SPEED = -320;
export const DODGE_STARTUP_FRAMES = 2;
/** Frames of true invulnerability, counted from move start. */
export const DODGE_IFRAME_START = 2;
export const DODGE_IFRAME_END = 14;
export const DODGE_TOTAL_FRAMES = 28;
/** Frames before another dodge is allowed. Stops mashing out of pressure. */
export const DODGE_COOLDOWN_FRAMES = 42;

// -- Combat feel ------------------------------------------------------------

/** Extra hitstop applied on a KO blow, for the punctuation. */
export const KO_HITSTOP_FRAMES = 22;
/** Multiplier on all knockback. Global "how far do people fly" dial. */
export const KNOCKBACK_SCALE = 1.0;
/**
 * Knockback growth as the victim's health drops, Smash-style. At full health
 * the victim takes 1.0x; at zero they take this much. Makes finishers read.
 */
export const KNOCKBACK_RAGE_AT_ZERO_HEALTH = 1.45;
/** Frames of invulnerability granted after being KO'd and re-deployed. */
export const DEPLOY_INVULN_FRAMES = 48;
/** Frames a swapped-in fighter is invulnerable. Shorter than a KO deploy. */
export const SWAP_INVULN_FRAMES = 26;
/** Milliseconds before a tag-in can be used again. */
export const SWAP_COOLDOWN_MS = 4500;
/** Milliseconds the swap-in animation holds before control returns. */
export const SWAP_ANIMATION_MS = 420;

// -- Damage modifiers -------------------------------------------------------

/** Damage multiplier when the attacker's element beats the victim's. */
export const ELEMENT_ADVANTAGE_MULTIPLIER = 1.3;
/** Damage multiplier when the attacker's element is resisted. */
export const ELEMENT_DISADVANTAGE_MULTIPLIER = 0.75;
/** Multiplier applied to a move that hits an airborne, already-launched target. */
export const JUGGLE_DAMAGE_MULTIPLIER = 0.9;
/** Damage scaling per hit in a combo, so long strings taper off. */
export const COMBO_DAMAGE_DECAY = 0.92;
/** Floor for combo damage scaling. */
export const MIN_COMBO_DAMAGE_SCALE = 0.45;
