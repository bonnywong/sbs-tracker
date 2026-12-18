/* Accessory library. The first block is the original list, unchanged; the rest is new. */
import type { CableMode } from './program';

export interface Ex {
  id: string; n: string; g: string; m: Record<string, number>;
  lo: number; hi: number; inc: number;
  home: boolean;              // can be done at home
  alt: string | null;         // original home alternative (kept for migrating old backups)
  halt?: string;              // default when the day is set to Home
  demo: string | null;
  gym: boolean;               // makes sense at the gym
  cable?: { sides: 1 | 2; modes: CableMode[] };
  vest?: boolean;
  why: string;                // one-line reason shown by "Suggest"
  q: number;                  // quality rank 1-4 used by auto-fill and "Suggest"
}

export const GROUPS: Record<string, string> = { sideDelts: 'Side delts', biceps: 'Biceps', triceps: 'Triceps (long head)', back: 'Lats / upper back', calves: 'Calves', hams: 'Hamstrings (leg curls)', chest: 'Chest', rearDelts: 'Rear delts', quads: 'Quads', glutes: 'Glutes' };
export const MUSCLES: Record<string, string> = { chest: 'Chest', frontDelts: 'Front delts', sideDelts: 'Side delts', rearDelts: 'Rear delts', back: 'Lats / upper back', biceps: 'Biceps', triceps: 'Triceps', quads: 'Quads', hams: 'Hamstrings', glutes: 'Glutes', calves: 'Calves' };
export const G2M: Record<string, string> = { sideDelts: 'sideDelts', biceps: 'biceps', triceps: 'triceps', back: 'back', calves: 'calves', hams: 'hams', chest: 'chest', rearDelts: 'rearDelts', quads: 'quads', glutes: 'glutes' };
export const MIN_SETS = 10;

type Row = [string, string, string, Record<string, number>, number, number, number, number, string | null, string | null];
// [id, name, group, muscles, repLo, repHi, +kg, homeOK, homeAlt, demo]
const ORIG: Row[] = [
  ['latDB', 'DB lateral raise', 'sideDelts', { sideDelts: 1 }, 12, 20, 1, 1, null, 'Side_Lateral_Raise'],
  ['latLean', 'Lean-away DB lateral raise', 'sideDelts', { sideDelts: 1 }, 12, 20, 1, 1, null, 'One-Arm_Side_Laterals'],
  ['latBand', 'Band lateral raise', 'sideDelts', { sideDelts: 1 }, 15, 20, 0, 1, null, 'Lateral_Raise_-_With_Bands'],
  ['latCable', 'Cable lateral raise', 'sideDelts', { sideDelts: 1 }, 12, 20, 1.25, 0, 'latBand', 'Cable_Seated_Lateral_Raise'],
  ['latMach', 'Machine lateral raise', 'sideDelts', { sideDelts: 1 }, 12, 20, 2.5, 0, 'latDB', null],
  ['curlInc', 'Incline DB curl', 'biceps', { biceps: 1 }, 8, 15, 1, 1, null, 'Incline_Dumbbell_Curl'],
  ['curlBB', 'Barbell curl', 'biceps', { biceps: 1 }, 8, 12, 2.5, 1, null, 'Barbell_Curl'],
  ['curlConc', 'Concentration curl', 'biceps', { biceps: 1 }, 10, 15, 1, 1, null, 'Concentration_Curls'],
  ['curlHam', 'Hammer curl', 'biceps', { biceps: 1 }, 8, 15, 1, 1, null, 'Hammer_Curls'],
  ['curlBand', 'Band curl', 'biceps', { biceps: 1 }, 12, 20, 0, 1, null, 'Dumbbell_Bicep_Curl'],
  ['curlEZ', 'EZ-bar curl', 'biceps', { biceps: 1 }, 8, 12, 2.5, 0, 'curlBB', 'EZ-Bar_Curl'],
  ['curlPre', 'Preacher curl', 'biceps', { biceps: 1 }, 8, 12, 2.5, 0, 'curlConc', 'Preacher_Curl'],
  ['curlCab', 'Cable curl', 'biceps', { biceps: 1 }, 10, 15, 2.5, 0, 'curlBand', 'Standing_Biceps_Cable_Curl'],
  ['ohDB', 'Overhead DB triceps ext.', 'triceps', { triceps: 1 }, 10, 15, 2, 1, null, 'Standing_Dumbbell_Triceps_Extension'],
  ['ohBB', 'Overhead barbell triceps ext.', 'triceps', { triceps: 1 }, 8, 12, 2.5, 1, null, 'Standing_Overhead_Barbell_Triceps_Extension'],
  ['ohBand', 'Band overhead triceps ext.', 'triceps', { triceps: 1 }, 12, 20, 0, 1, null, 'Speed_Band_Overhead_Triceps'],
  ['skullBB', 'Barbell skullcrusher', 'triceps', { triceps: 1 }, 8, 12, 2.5, 1, null, 'Lying_Triceps_Press'],
  ['ohCable', 'Overhead cable triceps ext.', 'triceps', { triceps: 1 }, 10, 15, 2.5, 0, 'ohDB', 'Cable_Rope_Overhead_Triceps_Extension'],
  ['skullEZ', 'EZ-bar skullcrusher', 'triceps', { triceps: 1 }, 8, 12, 2.5, 0, 'skullBB', 'EZ-Bar_Skullcrusher'],
  ['pushdown', 'Cable pushdown', 'triceps', { triceps: 1 }, 10, 15, 2.5, 0, 'ohBand', 'Triceps_Pushdown_-_Rope_Attachment'],
  ['pullup', 'Pull-up (weighted at top of range)', 'back', { back: 1, biceps: .5 }, 8, 12, 2.5, 1, null, 'Pullups'],
  ['chinup', 'Chin-up (weighted at top of range)', 'back', { back: 1, biceps: .5 }, 8, 12, 2.5, 1, null, 'Chin-Up'],
  ['csRow', 'Chest-supported DB row', 'back', { back: 1, rearDelts: .5, biceps: .5 }, 8, 12, 2, 1, null, 'Dumbbell_Incline_Row'],
  ['bbRow', 'Barbell row', 'back', { back: 1, rearDelts: .5, biceps: .5 }, 8, 12, 2.5, 1, null, 'Bent_Over_Barbell_Row'],
  ['dbRow', 'One-arm DB row', 'back', { back: 1, rearDelts: .5, biceps: .5 }, 8, 12, 2, 1, null, 'One-Arm_Dumbbell_Row'],
  ['pullover', 'DB pullover', 'back', { back: 1, chest: .5 }, 10, 15, 2, 1, null, 'Straight-Arm_Dumbbell_Pullover'],
  ['pulldown', 'Lat pulldown', 'back', { back: 1, biceps: .5 }, 8, 12, 2.5, 0, 'pullup', 'Wide-Grip_Lat_Pulldown'],
  ['cableRow', 'Seated cable row', 'back', { back: 1, rearDelts: .5, biceps: .5 }, 8, 12, 2.5, 0, 'bbRow', 'Seated_Cable_Rows'],
  ['saPd', 'Single-arm cable pulldown', 'back', { back: 1, biceps: .5 }, 10, 15, 1.25, 0, 'dbRow', 'One_Arm_Lat_Pulldown'],
  ['calfSL', 'Single-leg DB calf raise', 'calves', { calves: 1 }, 10, 15, 2, 1, null, 'Standing_Dumbbell_Calf_Raise'],
  ['calfDBSe', 'Seated DB calf raise', 'calves', { calves: 1 }, 12, 20, 2, 1, null, 'Dumbbell_Seated_One-Leg_Calf_Raise'],
  ['calfBB', 'Standing barbell calf raise', 'calves', { calves: 1 }, 10, 15, 2.5, 1, null, 'Standing_Barbell_Calf_Raise'],
  ['calfSt', 'Standing calf raise (machine)', 'calves', { calves: 1 }, 10, 15, 2.5, 0, 'calfSL', 'Standing_Calf_Raises'],
  ['calfSe', 'Seated calf raise (machine)', 'calves', { calves: 1 }, 12, 20, 2.5, 0, 'calfDBSe', 'Seated_Calf_Raise'],
  ['calfLP', 'Leg press calf raise', 'calves', { calves: 1 }, 10, 15, 5, 0, 'calfBB', 'Calf_Press_On_The_Leg_Press_Machine'],
  ['lcDB', 'Lying DB leg curl', 'hams', { hams: 1 }, 10, 15, 2, 1, null, null],
  ['lcBand', 'Band leg curl', 'hams', { hams: 1 }, 12, 20, 0, 1, null, null],
  ['nordic', 'Nordic curl (feet anchored)', 'hams', { hams: 1 }, 8, 12, 0, 1, null, 'Natural_Glute_Ham_Raise'],
  ['lcSeat', 'Seated leg curl', 'hams', { hams: 1 }, 10, 15, 2.5, 0, 'lcBand', 'Seated_Leg_Curl'],
  ['lcLying', 'Lying leg curl', 'hams', { hams: 1 }, 10, 15, 2.5, 0, 'lcDB', 'Lying_Leg_Curls'],
  ['flyDB', 'DB fly', 'chest', { chest: 1 }, 10, 15, 2, 1, null, 'Dumbbell_Flyes'],
  ['flyInc', 'Incline DB fly', 'chest', { chest: 1 }, 10, 15, 2, 1, null, 'Incline_Dumbbell_Flyes'],
  ['flyBand', 'Band fly', 'chest', { chest: 1 }, 12, 20, 0, 1, null, 'Cross_Over_-_With_Bands'],
  ['flyCab', 'Cable fly', 'chest', { chest: 1 }, 10, 15, 2.5, 0, 'flyBand', 'Flat_Bench_Cable_Flyes'],
  ['pecDeck', 'Pec deck', 'chest', { chest: 1 }, 10, 15, 2.5, 0, 'flyDB', 'Butterfly'],
  ['rearDB', 'Bent-over DB rear delt raise', 'rearDelts', { rearDelts: 1 }, 12, 20, 1, 1, null, 'Seated_Bent-Over_Rear_Delt_Raise'],
  ['pullApart', 'Band pull-apart', 'rearDelts', { rearDelts: 1 }, 15, 20, 0, 1, null, 'Band_Pull_Apart'],
  ['revFly', 'Reverse pec deck', 'rearDelts', { rearDelts: 1 }, 12, 20, 2.5, 0, 'rearDB', 'Reverse_Machine_Flyes'],
  ['facePull', 'Face pull', 'rearDelts', { rearDelts: 1 }, 12, 20, 2.5, 0, 'pullApart', 'Face_Pull'],
  ['sissy', 'Sissy squat', 'quads', { quads: 1 }, 8, 15, 0, 1, null, 'Weighted_Sissy_Squat'],
  ['dbSplit', 'DB split squat', 'quads', { quads: 1, glutes: .5 }, 8, 12, 2, 1, null, 'Split_Squat_with_Dumbbells'],
  ['legExt', 'Leg extension', 'quads', { quads: 1 }, 10, 15, 2.5, 0, 'sissy', 'Leg_Extensions'],
];

// id -> [home default, quality, reason]
const META: Record<string, [string | null, number, string]> = {
  latDB: ['cLatRaise', 2, 'simple, any dumbbells'], latLean: [null, 3, 'more tension at the bottom of the rep'], latBand: [null, 1, 'no weights needed'],
  latCable: ['cLatRaise', 4, 'constant tension, loaded in the stretch'], latMach: ['cLatRaise', 3, 'stable, easy to take close to failure'],
  curlInc: [null, 4, 'lengthened position'], curlBB: ['cCurl', 2, 'heavy and simple to load'], curlConc: [null, 2, 'strict, no swinging'],
  curlHam: [null, 2, 'adds brachialis and forearm'], curlBand: [null, 1, 'no weights needed'], curlEZ: ['cCurl', 3, 'easier on the wrists'],
  curlPre: ['cCurl', 4, 'strict, hardest at long muscle length'], curlCab: ['cCurl', 3, 'constant tension'],
  ohDB: [null, 3, 'long head stretched'], ohBB: [null, 3, 'long head stretched, heavier loading'], ohBand: [null, 1, 'no weights needed'],
  skullBB: ['cSkull', 3, 'heavy, long head involved'], ohCable: ['cOhTri', 4, 'long head stretched, constant tension'],
  skullEZ: ['cSkull', 3, 'easier on wrists and elbows'], pushdown: ['cOhTri', 2, 'easy on the elbows'],
  pullup: [null, 3, 'no machine needed, heavy lat work'], chinup: [null, 3, 'no machine needed, more biceps'],
  csRow: ['cProneRow', 4, 'chest supported, no lower-back fatigue'], bbRow: ['cRow', 2, 'heavy, whole upper back'],
  dbRow: [null, 3, 'one side at a time, long range'], pullover: [null, 2, 'lats loaded in the stretch'],
  pulldown: ['pullup', 4, 'easy to load and progress'], cableRow: ['cRow', 3, 'constant tension, stable'], saPd: ['pullup', 3, 'long range, one side at a time'],
  calfSL: [null, 3, 'full range, no machine needed'], calfDBSe: [null, 2, 'soleus focus'], calfBB: ['cCalf', 2, 'heavy, straight knee'],
  calfSt: ['cCalf', 4, 'stable, deep stretch'], calfSe: ['calfDBSe', 2, 'soleus focus'], calfLP: ['cCalf', 3, 'stable, deep stretch'],
  lcDB: [null, 2, 'no machine needed'], lcBand: [null, 1, 'no weights needed'], nordic: [null, 3, 'very hard eccentric, no equipment'],
  lcSeat: ['cLegCurl', 4, 'lengthened position'], lcLying: ['cLegCurl', 3, 'stable and simple'],
  flyDB: ['cFly', 3, 'deep stretch'], flyInc: [null, 3, 'upper chest, deep stretch'], flyBand: [null, 1, 'no weights needed'],
  flyCab: ['cFly', 4, 'constant tension through the stretch'], pecDeck: ['cFly', 4, 'stable, easy to push hard'],
  rearDB: ['cRevFly', 2, 'simple, any dumbbells'], pullApart: [null, 1, 'no weights needed'], revFly: ['cRevFly', 4, 'stable, easy to push hard'],
  facePull: ['cRevFly', 3, 'adds external rotation'],
  sissy: [null, 2, 'rectus femoris stretched, no equipment'], dbSplit: [null, 3, 'one leg at a time, adds glutes'], legExt: ['cLegExt', 4, 'trains rectus femoris, little fatigue elsewhere'],
};

const STD: CableMode[] = ['standard', 'chain', 'speed'], ECC: CableMode[] = ['standard', 'eccentric', 'chain', 'speed'];
const one = { sides: 1 as const, modes: STD }, two = { sides: 2 as const, modes: STD }, twoEcc = { sides: 2 as const, modes: ECC };
const X = (id: string, n: string, g: string, m: Record<string, number>, lo: number, hi: number, inc: number, demo: string | null, q: number, why: string, x: Partial<Ex> = {}): Ex =>
  ({ id, n, g, m, lo, hi, inc, home: true, alt: null, demo, gym: false, q, why, ...x });

/** New: Innodigym home versions (cable kg = total of both cables unless one-arm) and a few gym extras. */
const NEW: Ex[] = [
  X('cLatRaise', 'One-arm cable lateral raise', 'sideDelts', { sideDelts: 1 }, 12, 20, 1, 'Cable_Seated_Lateral_Raise', 4, 'constant tension, loaded in the stretch', { cable: one }),
  X('cCurl', 'Cable curl (bar or handles)', 'biceps', { biceps: 1 }, 10, 15, 2, 'Standing_Biceps_Cable_Curl', 3, 'constant tension, small load steps', { cable: twoEcc }),
  X('cSkull', 'Lying cable triceps extension on D1', 'triceps', { triceps: 1 }, 10, 15, 2, 'EZ-Bar_Skullcrusher', 3, 'constant tension, long head involved', { cable: twoEcc }),
  X('cOhTri', 'Overhead cable triceps extension', 'triceps', { triceps: 1 }, 10, 15, 2, 'Cable_Rope_Overhead_Triceps_Extension', 4, 'long head stretched, constant tension', { cable: twoEcc }),
  X('cRow', 'Cable bent-over row', 'back', { back: 1, rearDelts: .5, biceps: .5 }, 8, 12, 2, 'Bent_Over_Barbell_Row', 2, 'small load steps, whole upper back', { cable: two }),
  X('cProneRow', 'Prone incline cable row on D1', 'back', { back: 1, rearDelts: .5, biceps: .5 }, 8, 12, 2, 'Dumbbell_Incline_Row', 4, 'chest supported, no lower-back fatigue', { cable: two }),
  X('cCalf', 'Standing calf raise on platform, bar + vest', 'calves', { calves: 1 }, 10, 15, 2, 'Standing_Barbell_Calf_Raise', 3, 'deep stretch off the platform edge', { cable: two, vest: true }),
  X('cLegCurl', 'Prone cable leg curl, ankle straps', 'hams', { hams: 1 }, 10, 15, 2, 'Lying_Leg_Curls', 3, 'machine-style leg curl at home', { cable: two }),
  X('cFly', 'Lying cable fly on D1', 'chest', { chest: 1 }, 10, 15, 2, 'Flat_Bench_Cable_Flyes', 4, 'constant tension through the stretch', { cable: twoEcc }),
  X('cRevFly', 'Bent-over cable reverse fly', 'rearDelts', { rearDelts: 1 }, 12, 20, 1, 'Seated_Bent-Over_Rear_Delt_Raise', 4, 'constant tension, loaded in the stretch', { cable: two }),
  X('cLegExt', 'Seated cable leg extension on D1 (prefer gym)', 'quads', { quads: 1 }, 10, 15, 2, 'Leg_Extensions', 2, 'leg extension without the machine', { cable: two }),
  X('cHipThrust', 'Cable hip thrust, back on D1', 'glutes', { glutes: 1, hams: .5 }, 8, 12, 2, 'Barbell_Hip_Thrust', 3, 'small load steps, quick setup', { cable: two }),
  X('hipThrust', 'Barbell hip thrust', 'glutes', { glutes: 1, hams: .5 }, 8, 12, 5, 'Barbell_Hip_Thrust', 3, 'heavy, glutes worked at full contraction', { gym: true, halt: 'cHipThrust' }),
  X('gluteBridge1', 'Single-leg DB hip thrust', 'glutes', { glutes: 1, hams: .5 }, 10, 15, 2, null, 2, 'one side at a time, light loads go far', { gym: true }),
  X('dips', 'Dips (gym only)', 'chest', { chest: 1, triceps: .5, frontDelts: .5 }, 8, 12, 2.5, 'Dips_-_Chest_Version', 3, 'heavy compound, deep chest stretch', { gym: true, home: false }),
];

export const LIB: Ex[] = [
  ...ORIG.map(([id, n, g, m, lo, hi, inc, home, alt, demo]): Ex => {
    const [halt, q, why] = META[id];
    return { id, n, g, m, lo, hi, inc, home: !!home, alt, demo, gym: true, q, why, ...(halt ? { halt } : {}) };
  }),
  ...NEW,
];
export const EX: Record<string, Ex> = Object.fromEntries(LIB.map(e => [e.id, e]));
/** Preference order used by the original (Custom) auto-fill. */
export const PREF: Record<string, string[]> = {
  sideDelts: ['latCable', 'latDB', 'latLean'], biceps: ['curlInc', 'curlEZ', 'curlHam'], triceps: ['ohCable', 'ohDB', 'skullEZ'], back: ['pulldown', 'csRow', 'chinup'],
  calves: ['calfSt', 'calfSe', 'calfSL'], hams: ['lcSeat', 'lcLying', 'nordic'], chest: ['flyCab', 'pecDeck', 'flyDB'], rearDelts: ['revFly', 'facePull', 'rearDB'], quads: ['legExt', 'dbSplit', 'sissy'],
  glutes: ['hipThrust', 'gluteBridge1', 'cHipThrust'],
};

/* ---------- focus presets: weekly set targets per muscle [low, high] ---------- */
export type Focus = 'custom' | 'balanced' | 'upper' | 'chestArms' | 'back' | 'shoulders' | 'lower';
export const FOCUS_NAMES: Record<Focus, string> = { balanced: 'Balanced', upper: 'Upper body focus', chestArms: 'Chest & arms', back: 'Back / V-taper', shoulders: 'Shoulders (side and rear delts)', lower: 'Lower body focus', custom: 'Custom (per-muscle frequency)' };
const BASE: [number, number] = [10, 12], HI: [number, number] = [14, 20];
const T = (o: Record<string, [number, number]>, base: [number, number] = BASE) => {
  const t: Record<string, [number, number]> = {}; for (const g in GROUPS) t[g] = o[g] || base; return t;
};
export const TARGETS: Record<Exclude<Focus, 'custom'>, Record<string, [number, number]>> = {
  balanced: T({}, [10, 14]),
  upper: T({ chest: HI, back: HI, sideDelts: HI, biceps: HI, triceps: HI, rearDelts: [10, 14] }, [10, 12]),
  chestArms: T({ chest: HI, biceps: HI, triceps: HI }),
  back: T({ back: [16, 22], rearDelts: [12, 16], sideDelts: [12, 16], biceps: [12, 16] }),
  shoulders: T({ sideDelts: [16, 22], rearDelts: [14, 20] }),
  lower: T({ quads: HI, hams: HI, glutes: HI, calves: [12, 16] }),
};
