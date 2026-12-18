/* Program data, ported 1:1 from reference/index.html, plus equipment variants. */
export type Loc = 'gym' | 'home';
export type Prog = 'sbs' | 'nov';
export type CableMode = 'standard' | 'eccentric' | 'chain' | 'speed';
export const MODE_NAMES: Record<CableMode, string> = { standard: 'Standard', eccentric: 'Eccentric', chain: 'Chain', speed: 'Speed' };

export interface Cable { sides: 1 | 2; modes: CableMode[] }
export interface Lift {
  n: string;
  slot: string;                 // canonical lift this is a variant of
  t?: 'main' | 'aux';
  m: Record<string, number>;
  demo?: string | null;
  bb?: 1; db?: 1; bw?: 1;
  home?: 1;                     // home-only variant (shows the "home" tag)
  gymOnly?: 1;
  est?: [string, number];
  cable?: Cable;
  vest?: 1;
  note?: string;
}

export const SBS_W = 21, DELOADS = [7, 14, 21];
export const MAIN = {
  int: [.7, .725, .75, .725, .75, .775, .6, .725, .75, .775, .75, .775, .8, .6, .75, .775, .8, .775, .8, .825, .6],
  reps: [10, 9, 8, 9, 8, 7, 14, 9, 8, 7, 8, 7, 6, 14, 8, 7, 6, 7, 6, 5, 14],
  tgt: [12, 11, 10, 11, 10, 9, 18, 11, 10, 9, 10, 9, 8, 18, 10, 9, 8, 9, 8, 6, 18],
};
export const AUX = {
  int: [.65, .675, .7, .675, .7, .725, .55, .675, .7, .725, .7, .725, .75, .55, .7, .725, .75, .725, .75, .775, .55],
  reps: [12, 11, 10, 11, 10, 9, 17, 11, 10, 9, 10, 9, 8, 17, 10, 9, 8, 9, 8, 7, 17],
  tgt: [15, 13, 12, 13, 12, 11, 21, 13, 12, 11, 12, 11, 10, 21, 12, 11, 10, 11, 10, 9, 21],
};
export const SETS = 4;
export const ADJ: [number, number, string][] = [[-2, -0.05, 'Missed by 2+'], [-1, -0.02, 'Missed by 1'], [0, 0, 'Hit target'], [1, .005, 'Beat by 1'], [2, .01, 'Beat by 2'], [3, .015, 'Beat by 3'], [4, .02, 'Beat by 4'], [5, .03, 'Beat by 5+']];
export const adjFor = (d: number) => d <= -2 ? -0.05 : d === -1 ? -0.02 : d === 0 ? 0 : d >= 5 ? 0.03 : [0, .005, .01, .015, .02][d];
export const FAIL_ADJ = -0.05, SKIP_ADJ = -0.05, SKIP_STREAK = 3;
/** First use of a variant with no TM: TM = CALIB x e1RM of that week's last set. */
export const CALIB = 0.9;

const LIFT_MODES: CableMode[] = ['standard', 'chain', 'speed'];
const c2: Cable = { sides: 2, modes: LIFT_MODES };
const PRESS = { chest: 1, triceps: .5, frontDelts: .5 }, OHP = { frontDelts: 1, sideDelts: .5, triceps: .5 };

export const SBS_LIFTS: Record<string, Lift> = {
  // ---- original 12 (unchanged) ----
  squat: { slot: 'squat', demo: 'Barbell_Full_Squat', bb: 1, n: 'Squat', t: 'main', m: { quads: 1, glutes: 1 } },
  bench: { slot: 'bench', demo: 'Barbell_Bench_Press_-_Medium_Grip', bb: 1, n: 'Bench press', t: 'main', m: PRESS },
  dl: { slot: 'dl', demo: 'Barbell_Deadlift', bb: 1, n: 'Deadlift', t: 'main', m: { glutes: 1, hams: .5, back: .5, quads: .5 } },
  ohp: { slot: 'ohp', demo: 'Standing_Military_Press', bb: 1, n: 'Overhead press', t: 'main', m: OHP },
  dbBench: { slot: 'dbBench', demo: 'Dumbbell_Bench_Press', n: 'DB bench press', t: 'aux', db: 1, est: ['bench', .4], m: PRESS },
  rdl: { slot: 'rdl', demo: 'Romanian_Deadlift', bb: 1, n: 'Romanian deadlift', t: 'aux', est: ['dl', .75], m: { hams: 1, glutes: .5 } },
  legPress: { slot: 'legPress', demo: 'Leg_Press', n: 'Leg press', t: 'aux', gymOnly: 1, est: ['squat', 1.6], m: { quads: 1, glutes: .5 } },
  dbOhp: { slot: 'dbOhp', demo: 'Seated_Dumbbell_Press', n: 'Seated DB press', t: 'aux', db: 1, est: ['ohp', .4], m: OHP },
  incline: { slot: 'incline', demo: 'Barbell_Incline_Bench_Press_-_Medium_Grip', bb: 1, n: 'Incline bench press', t: 'aux', est: ['bench', .85], m: { chest: 1, frontDelts: .5, triceps: .5 } },
  hack: { slot: 'hack', demo: 'Hack_Squat', n: 'Hack squat', t: 'aux', gymOnly: 1, est: ['squat', .9], m: { quads: 1, glutes: .5 } },
  gobletSq: { slot: 'legPress', demo: 'Goblet_Squat', n: 'Heel-elevated goblet squat', t: 'aux', home: 1, est: ['squat', .45], m: { quads: 1, glutes: .5 } },
  bss: { slot: 'hack', demo: 'Split_Squat_with_Dumbbells', n: 'Bulgarian split squat', t: 'aux', home: 1, db: 1, est: ['squat', .3], m: { quads: 1, glutes: 1 } },
  // ---- Innodigym (home) variants: no estimate, calibrated on first use ----
  cSquat: { slot: 'squat', demo: 'Barbell_Full_Squat', n: 'Cable back squat + vest', t: 'main', home: 1, cable: c2, vest: 1, note: 'Long bar on your back.', m: { quads: 1, glutes: 1 } },
  cBench: { slot: 'bench', demo: 'Barbell_Bench_Press_-_Medium_Grip', n: 'Cable bench press on D1', t: 'main', home: 1, cable: c2, m: PRESS },
  cDl: { slot: 'dl', demo: 'Barbell_Deadlift', n: 'Cable deadlift + vest', t: 'main', home: 1, cable: c2, vest: 1, note: 'Do the heavy sets at the gym when you can.', m: { glutes: 1, hams: .5, back: .5, quads: .5 } },
  cOhp: { slot: 'ohp', demo: 'Standing_Military_Press', n: 'Standing cable overhead press', t: 'main', home: 1, cable: c2, m: OHP },
  cCgBench: { slot: 'dbBench', demo: 'Close-Grip_Barbell_Bench_Press', n: 'Cable close-grip bench on D1', t: 'aux', home: 1, cable: c2, m: { triceps: 1, chest: 1, frontDelts: .5 } },
  cRdl: { slot: 'rdl', demo: 'Romanian_Deadlift', n: 'Cable RDL + vest', t: 'aux', home: 1, cable: c2, vest: 1, m: { hams: 1, glutes: .5 } },
  cFrontSq: { slot: 'legPress', demo: 'Front_Barbell_Squat', n: 'Cable front squat', t: 'aux', home: 1, cable: c2, m: { quads: 1, glutes: .5 } },
  cPauseSq: { slot: 'legPress', demo: 'Barbell_Full_Squat', n: 'Cable paused squat + vest', t: 'aux', home: 1, cable: c2, vest: 1, m: { quads: 1, glutes: 1 } },
  cSeatOhp: { slot: 'dbOhp', demo: 'Seated_Dumbbell_Press', n: 'Cable press on D1, backrest upright', t: 'aux', home: 1, cable: c2, m: OHP },
  cIncline: { slot: 'incline', demo: 'Barbell_Incline_Bench_Press_-_Medium_Grip', n: 'Cable incline press on D1', t: 'aux', home: 1, cable: c2, m: { chest: 1, frontDelts: .5, triceps: .5 } },
  cSplit: { slot: 'hack', demo: 'Split_Squat_with_Dumbbells', n: 'Cable split squat, rear foot on D1', t: 'aux', home: 1, cable: c2, m: { quads: 1, glutes: 1 } },
  // ---- extra gym variants ----
  cgBench: { slot: 'dbBench', demo: 'Close-Grip_Barbell_Bench_Press', bb: 1, n: 'Close-grip bench press', t: 'aux', est: ['bench', .9], m: { triceps: 1, chest: 1, frontDelts: .5 } },
  frontSq: { slot: 'legPress', demo: 'Front_Barbell_Squat', bb: 1, n: 'Front squat', t: 'aux', est: ['squat', .8], m: { quads: 1, glutes: .5 } },
  pauseSq: { slot: 'legPress', demo: 'Barbell_Full_Squat', bb: 1, n: 'Paused squat', t: 'aux', est: ['squat', .85], m: { quads: 1, glutes: 1 } },
};
export const MAIN_IDS = ['squat', 'bench', 'dl', 'ohp'], AUX_IDS = ['dbBench', 'rdl', 'legPress', 'dbOhp', 'incline', 'hack'], HOME_IDS = ['gobletSq', 'bss'];
/** The 12 lifts of the original app, in its display order. */
export const ORIG_IDS = [...MAIN_IDS, ...AUX_IDS, ...HOME_IDS];
export const VAR_IDS = Object.keys(SBS_LIFTS).filter(id => !ORIG_IDS.includes(id));
export const SBS_DAYS = [['squat', 'dbBench', 'rdl'], ['bench', 'legPress', 'dbOhp'], ['dl', 'incline'], ['ohp', 'hack']];
/** Home swaps of the original app; only used to migrate old backups. */
export const OLD_SBS_HOME: Record<string, string> = { legPress: 'gobletSq', hack: 'bss' };
/** Default variant when a day is set to Home. Slots not listed keep the canonical lift. */
export const SBS_HOME: Record<string, string> = { squat: 'cSquat', bench: 'cBench', dl: 'cDl', ohp: 'cOhp', rdl: 'cRdl', legPress: 'cFrontSq', dbOhp: 'cSeatOhp', incline: 'cIncline', hack: 'cSplit' };
export const SBS_DAY_LOC: Loc[] = ['gym', 'home', 'gym', 'home'];

export const NOV_W = 53;
const N = (slot: string, n: string, m: Record<string, number>, demo: string | null, x: Partial<Lift> = {}): Lift => ({ slot, n, m, demo, ...x });
const row = { back: 1, rearDelts: .5, biceps: .5 };
export const NOV_LIFTS: Record<string, Lift> = {
  nDbBench: N('nDbBench', 'Dumbbell bench press', PRESS, 'Dumbbell_Bench_Press'),
  nTbar: N('nTbar', 'T-bar row', row, 'T-Bar_Row_with_Handle'),
  nMachOhp: N('nMachOhp', 'Machine shoulder press', OHP, 'Machine_Shoulder_Military_Press'),
  nRgPd: N('nRgPd', 'Reverse-grip pulldown', { back: 1, biceps: .5 }, 'Underhand_Cable_Pulldowns'),
  nPreacher: N('nPreacher', 'Preacher curl', { biceps: 1 }, 'Preacher_Curl'),
  nSkull: N('nSkull', 'Skullcrusher', { triceps: 1 }, 'EZ-Bar_Skullcrusher'),
  nSquat: N('nSquat', 'Barbell squat', { quads: 1, glutes: 1 }, 'Barbell_Full_Squat', { bb: 1 }),
  nGhr: N('nGhr', 'Glute-ham raise', { hams: 1, glutes: .5 }, 'Glute_Ham_Raise'),
  nSplit: N('nSplit', 'Split squat', { quads: 1, glutes: .5 }, 'Split_Squat_with_Dumbbells'),
  nLpCalf: N('nLpCalf', 'Leg press calf raise', { calves: 1 }, 'Calf_Press_On_The_Leg_Press_Machine'),
  nRear: N('nRear', 'DB rear delt raise', { rearDelts: 1 }, 'Seated_Bent-Over_Rear_Delt_Raise'),
  nDbOhp: N('nDbOhp', 'Seated DB shoulder press', OHP, 'Seated_Dumbbell_Press'),
  nPullup: N('nPullup', 'Neutral-grip pull-up', { back: 1, biceps: .5 }, 'Pullups', { bw: 1 }),
  nDbIncline: N('nDbIncline', 'DB incline press', { chest: 1, frontDelts: .5, triceps: .5 }, 'Incline_Dumbbell_Press'),
  nCableRow: N('nCableRow', 'Seated cable row', row, 'Seated_Cable_Rows'),
  nShrug: N('nShrug', 'Trap bar shrug', { back: .5 }, 'Barbell_Shrug'),
  nDbFly: N('nDbFly', 'DB fly', { chest: 1 }, 'Dumbbell_Flyes'),
  nRdl: N('nRdl', 'Romanian deadlift', { hams: 1, glutes: .5 }, 'Romanian_Deadlift', { bb: 1 }),
  nLegPress: N('nLegPress', 'Leg press', { quads: 1, glutes: .5 }, 'Leg_Press'),
  nHamCurl: N('nHamCurl', 'Seated leg curl', { hams: 1 }, 'Seated_Leg_Curl'),
  nSeatCalf: N('nSeatCalf', 'Seated calf raise', { calves: 1 }, 'Seated_Calf_Raise'),
  nSide: N('nSide', 'DB lateral raise', { sideDelts: 1 }, 'Side_Lateral_Raise'),
  // home versions (original)
  nBbRow: N('nTbar', 'Barbell row', row, 'Bent_Over_Barbell_Row', { bb: 1, home: 1 }),
  nDbOhpH: N('nMachOhp', 'Standing DB press', OHP, 'Dumbbell_Shoulder_Press', { home: 1 }),
  nChin: N('nRgPd', 'Chin-up', { back: 1, biceps: .5 }, 'Chin-Up', { home: 1, bw: 1 }),
  nDbRow: N('nCableRow', 'One-arm DB row', row, 'One-Arm_Dumbbell_Row', { home: 1 }),
  nGoblet: N('nLegPress', 'Heel-elevated goblet squat', { quads: 1, glutes: .5 }, 'Goblet_Squat', { home: 1 }),
  nDbLegCurl: N('nHamCurl', 'Lying DB leg curl', { hams: 1 }, null, { home: 1 }),
  nDbSeatCalf: N('nSeatCalf', 'Seated DB calf raise', { calves: 1 }, 'Dumbbell_Seated_One-Leg_Calf_Raise', { home: 1 }),
  nSLCalf: N('nLpCalf', 'Single-leg DB calf raise', { calves: 1 }, 'Standing_Dumbbell_Calf_Raise', { home: 1 }),
  nNordic: N('nGhr', 'Nordic curl', { hams: 1 }, 'Natural_Glute_Ham_Raise', { home: 1, bw: 1 }),
};
export const NOV_DAYS = [['nDbBench', 'nTbar', 'nMachOhp', 'nRgPd', 'nPreacher', 'nSkull'], ['nSquat', 'nGhr', 'nSplit', 'nLpCalf', 'nRear'],
  ['nDbOhp', 'nPullup', 'nDbIncline', 'nCableRow', 'nShrug', 'nDbFly'], ['nRdl', 'nLegPress', 'nHamCurl', 'nSeatCalf', 'nSide']];
export const NOV_HOME: Record<string, string> = { nTbar: 'nBbRow', nMachOhp: 'nDbOhpH', nRgPd: 'nChin', nCableRow: 'nDbRow', nLegPress: 'nGoblet', nHamCurl: 'nDbLegCurl', nSeatCalf: 'nDbSeatCalf', nLpCalf: 'nSLCalf', nGhr: 'nNordic' };
export const NOV = { sets0: 3, sets1: 5, reps0: 8, reps1: 12, repStep: 2, wtPct: .10 };

// Innodigym options for the novice program (id = slot + "C"; optional, each with its own progression)
const c1: Cable = { sides: 1, modes: LIFT_MODES };
const ARM: Cable = { sides: 2, modes: ['standard', 'eccentric', 'chain', 'speed'] };
const NOV_CABLE: [string, string, Partial<Lift>][] = [
  ['nDbBench', 'Cable bench press on D1', {}], ['nTbar', 'Cable bent-over row', {}], ['nMachOhp', 'Standing cable overhead press', {}],
  ['nPreacher', 'Cable curl (bar or handles)', { cable: ARM }], ['nSkull', 'Lying cable triceps extension on D1', { cable: ARM }],
  ['nSquat', 'Cable back squat + vest', { vest: 1 }], ['nGhr', 'Prone cable leg curl, ankle straps', {}], ['nSplit', 'Cable split squat, rear foot on D1', {}],
  ['nLpCalf', 'Standing calf raise on platform, bar + vest', { vest: 1 }], ['nRear', 'Bent-over cable reverse fly', {}],
  ['nDbOhp', 'Cable press on D1, backrest upright', {}], ['nDbIncline', 'Cable incline press on D1', {}], ['nCableRow', 'Prone incline cable row on D1', {}],
  ['nShrug', 'Cable shrug', {}], ['nDbFly', 'Lying cable fly on D1', { cable: ARM }], ['nRdl', 'Cable RDL + vest', { vest: 1 }], ['nLegPress', 'Cable front squat', {}],
  ['nHamCurl', 'Prone cable leg curl, ankle straps', {}], ['nSeatCalf', 'Standing calf raise on platform, bar + vest', { vest: 1 }], ['nSide', 'One-arm cable lateral raise', { cable: c1 }],
];
for (const [slot, n, x] of NOV_CABLE) { const b = NOV_LIFTS[slot]; NOV_LIFTS[slot + 'C'] = { slot, n, m: b.m, demo: b.demo, home: 1, cable: c2, ...x }; }

export const liftsOf = (p: Prog) => p === 'sbs' ? SBS_LIFTS : NOV_LIFTS;
export const daysOf = (p: Prog) => p === 'sbs' ? SBS_DAYS : NOV_DAYS;
export const homeMap = (p: Prog) => p === 'sbs' ? SBS_HOME : NOV_HOME;
/** All variants of a slot, canonical first. */
export function variantsOf(p: Prog, slot: string): string[] {
  const L = liftsOf(p); return [slot, ...Object.keys(L).filter(id => id !== slot && L[id].slot === slot)];
}
