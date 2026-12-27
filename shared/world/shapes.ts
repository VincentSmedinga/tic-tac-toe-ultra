import type { ShapeId } from '../shapes.ts'

/**
 * The two shapes a bot plays with when it defends a country, by its code (the same codes as
 * `characters.ts`, so Turkey and Cyprus have one pair for both maps): the primary shape, and the
 * secondary shape that it plays with when the attacker has the primary one. Only the attacker holds
 * a shape in a battle against a bot, so two shapes always suffice. A country a bot country has
 * taken plays with the shapes of the bot country that holds it. A hand-made table, like the
 * characters; the rules it follows (neighbours share no primary and no secondary shape, every shape
 * is used a few times) are checked by `shapes.test.ts`.
 */
export type ShapeTable = Readonly<Record<string, readonly [primary: ShapeId, secondary: ShapeId]>>

export const COUNTRY_SHAPES: ShapeTable = {
  ALB: ['bolt', 'pi'],
  AUT: ['eye', 'thorn'],
  BEL: ['diamond', 'person'],
  BGR: ['sigma', 'ya'],
  BIH: ['anchor', 'diamond'],
  BLR: ['omega', 'ya'],
  CHE: ['cross', 'square'],
  CYP: ['pi', 'sigma'],
  CZE: ['heart', 'pi'],
  DEU: ['braille', 'ankh'],
  DNK: ['bowtie', 'waves'],
  DZA: ['bowl', 'moon'],
  EGY: ['ankh', 'eye'],
  ESP: ['fort', 'bowtie'],
  EST: ['diamond', 'psi'],
  FIN: ['drop', 'cross'],
  FRA: ['heart', 'fort'],
  GBR: ['cross', 'eye'],
  GRC: ['omega', 'psi'],
  HRV: ['square', 'infinity'],
  HUN: ['pi', 'curl'],
  IRL: ['ogham', 'curl'],
  ISL: ['thorn', 'bolt'],
  ITA: ['triangle', 'ogham'],
  KOS: ['star', 'braille'],
  LBY: ['infinity', 'heart'],
  LTU: ['goldbar', 'bowtie'],
  LUX: ['fort', 'middle'],
  LVA: ['eye', 'oval'],
  MAR: ['waves', 'bowl'],
  MDA: ['omega', 'aleph'],
  MKD: ['asterisk', 'cross'],
  MLT: ['plus', 'waves'],
  MNE: ['oval', 'goldbar'],
  NLD: ['drop', 'anchor'],
  NOR: ['anchor', 'asterisk'],
  POL: ['oval', 'thorn'],
  PRT: ['anchor', 'cross'],
  ROU: ['braille', 'ogham'],
  RUS: ['ya', 'aleph'],
  SRB: ['psi', 'person'],
  SVK: ['infinity', 'fort'],
  SVN: ['plus', 'pa'],
  SWE: ['goldbar', 'curl'],
  TUN: ['moon', 'star'],
  TUR: ['moon', 'star'],
  UKR: ['goldbar', 'ankh'],
  AFG: ['diamond', 'omega'],
  ARE: ['bolt', 'ogham'],
  ARM: ['square', 'oval'],
  AZE: ['omega', 'moon'],
  BGD: ['circle', 'drop'],
  BHR: ['waves', 'person'],
  BRN: ['diamond', 'sigma'],
  BTN: ['bolt', 'pa'],
  CHN: ['middle', 'bowtie'],
  GEO: ['cross', 'plus'],
  IDN: ['waves', 'hangul'],
  IND: ['pa', 'circle'],
  IRN: ['infinity', 'middle'],
  IRQ: ['bowl', 'triangle'],
  ISR: ['aleph', 'star'],
  JOR: ['braille', 'plus'],
  JPN: ['curl', 'waves'],
  KAZ: ['asterisk', 'sigma'],
  KGZ: ['psi', 'asterisk'],
  KHM: ['fort', 'thorn'],
  KOR: ['hangul', 'circle'],
  KWT: ['drop', 'bowl'],
  LAO: ['circle', 'square'],
  LBN: ['circle', 'hangul'],
  LKA: ['braille', 'infinity'],
  MMR: ['oval', 'infinity'],
  MNG: ['oval', 'ya'],
  MYS: ['plus', 'moon'],
  NPL: ['triangle', 'pa'],
  OMN: ['square', 'diamond'],
  PAK: ['moon', 'triangle'],
  PHL: ['asterisk', 'braille'],
  PRK: ['star', 'hangul'],
  PSE: ['goldbar', 'square'],
  QAT: ['eye', 'omega'],
  SAU: ['sigma', 'drop'],
  SGP: ['person', 'anchor'],
  SYR: ['psi', 'bowl'],
  THA: ['heart', 'middle'],
  TJK: ['sigma', 'goldbar'],
  TKM: ['triangle', 'bolt'],
  TLS: ['pi', 'eye'],
  TWN: ['person', 'asterisk'],
  UZB: ['pi', 'heart'],
  VNM: ['star', 'aleph'],
  YEM: ['bowl', 'ankh'],
}

/** The shape a bot country plays with against this attacker: its primary shape unless the attacker has it. */
export function botShapeFor(
  country: string,
  attacker: ShapeId,
  table: ShapeTable = COUNTRY_SHAPES,
): ShapeId {
  const pair = table[country]
  if (pair === undefined) throw new Error(`${country} has no shapes in shapes.ts`)
  return pair[0] === attacker ? pair[1] : pair[0]
}
