/**
 * BODYBUILD IQ – original exercise illustrations.
 *
 * A simple ASPARC-blue figure drawn from joint angles (forward kinematics), in a side or
 * front view, with the equipment around it. Each exercise has a start and a finish pose
 * (lib/training/figures.ts). Everything is generated here as SVG – original artwork, no
 * images copied from anywhere.
 *
 * Angles are in degrees, measured like a compass on paper turned on its side:
 *   0 = pointing right (the way the figure faces), 90 = up, -90 (or 270) = down, 180 = left.
 */

export type V = [number, number];
export const GROUND = 180;

const L = { torso: 46, neck: 6, head: 9, upper: 27, fore: 25, thigh: 40, shin: 38, foot: 12, shoulderHalf: 15, hipHalf: 8 };

const rad = (d: number) => (d * Math.PI) / 180;
const dir = (d: number): V => [Math.cos(rad(d)), -Math.sin(rad(d))];
const add = (p: V, d: number, len: number): V => {
  const [x, y] = dir(d);
  return [p[0] + x * len, p[1] + y * len];
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const pt = (p: V) => `${r1(p[0])},${r1(p[1])}`;

/** Side view: hip position, torso angle (90 = upright), arms [upper, forearm], legs [thigh, shin, foot]. */
export interface SidePose {
  view?: 'side';
  hip: V;
  torso: number;
  /** Head angle relative to the torso line (default: in line). */
  head?: number;
  armN: [number, number];
  armF?: [number, number];
  legN: [number, number, number?];
  legF?: [number, number, number?];
}

/** Front view: same angle rules, written for the figure's right side; the left side is mirrored. */
export interface FrontPose {
  view: 'front';
  hip: V;
  torso?: number;
  armR: [number, number];
  armL?: [number, number];
  legR: [number, number, number?];
  legL?: [number, number, number?];
}

export type Pose = SidePose | FrontPose;

/** Equipment and markers. Points can be joints of the figure: 'handN', 'handF', 'elbowN', 'footN', 'footF', 'kneeN', 'hip', 'shoulder', 'head'. */
export type At = V | 'handN' | 'handF' | 'elbowN' | 'footN' | 'footF' | 'kneeN' | 'kneeF' | 'hip' | 'shoulder' | 'head' | 'ankleN';
export type Prop =
  | { t: 'barbell'; at: At }
  | { t: 'dumbbell'; at: At }
  | { t: 'ez'; at: At }
  | { t: 'handle'; at: At; to?: At }
  | { t: 'cable'; at: At; to: V }
  | { t: 'pad'; a: V; b: V; w?: number }
  | { t: 'frame'; a: V; b: V; w?: number }
  | { t: 'box'; x: number; y: number; w: number; h: number }
  | { t: 'bar'; at: V }
  | { t: 'hurdle'; x: number; h?: number }
  | { t: 'cone'; x: number }
  | { t: 'mat'; x1: number; x2: number }
  | { t: 'band'; a: At; b: At }
  | { t: 'wheel'; c: V; r: number }
  | { t: 'arrow'; a: V; b: V }
  | { t: 'wall'; x: number }
  | { t: 'belt'; x1: number; x2: number; y1?: number; y2?: number };

export interface Frame {
  pose: Pose;
  props?: Prop[];
  /** Hide the ground line (e.g. a figure in the air still has the ground, so rarely used). */
  noGround?: boolean;
}

export interface FigureDef {
  start: Frame;
  /** Omit for a static hold (plank, wall sit): the start pose is shown alone. */
  finish?: Frame;
}

const COLOR = {
  body: '#14519C',
  far: '#7FA7CF',
  head: '#14519C',
  kit: '#5B6878',
  kitLight: '#C9D4E0',
  kitFill: '#DDE5EE',
  ground: '#D3DCE6',
  arrow: '#6B9FC5',
};

interface Joints {
  hip: V;
  shoulder: V;
  head: V;
  elbowN: V;
  handN: V;
  elbowF: V;
  handF: V;
  kneeN: V;
  ankleN: V;
  footN: V;
  kneeF: V;
  ankleF: V;
  footF: V;
  // Front view only
  shoulderR?: V;
  shoulderL?: V;
  hipR?: V;
  hipL?: V;
}

function solveSide(p: SidePose): Joints {
  const hip = p.hip;
  const shoulder = add(hip, p.torso, L.torso);
  const neck = add(shoulder, p.torso + (p.head ?? 0), L.neck);
  const head = add(neck, p.torso + (p.head ?? 0), L.head);
  const arm = (a: [number, number]) => {
    const e = add(shoulder, a[0], L.upper);
    return [e, add(e, a[1], L.fore)] as const;
  };
  const leg = (l: [number, number, number?]) => {
    const k = add(hip, l[0], L.thigh);
    const an = add(k, l[1], L.shin);
    return [k, an, add(an, l[2] ?? 0, L.foot)] as const;
  };
  const [elbowN, handN] = arm(p.armN);
  const [elbowF, handF] = arm(p.armF ?? p.armN);
  const [kneeN, ankleN, footN] = leg(p.legN);
  const [kneeF, ankleF, footF] = leg(p.legF ?? p.legN);
  return { hip, shoulder, head, elbowN, handN, elbowF, handF, kneeN, ankleN, footN, kneeF, ankleF, footF };
}

function solveFront(p: FrontPose): Joints {
  const t = p.torso ?? 90;
  const hip = p.hip;
  const shoulder = add(hip, t, L.torso);
  const head = add(add(shoulder, t, L.neck), t, L.head);
  const shoulderR: V = [shoulder[0] + L.shoulderHalf, shoulder[1]];
  const shoulderL: V = [shoulder[0] - L.shoulderHalf, shoulder[1]];
  const hipR: V = [hip[0] + L.hipHalf, hip[1]];
  const hipL: V = [hip[0] - L.hipHalf, hip[1]];
  const mirror = (d: number) => 180 - d;
  const armR = p.armR;
  const armL = p.armL ?? p.armR;
  const legR = p.legR;
  const legL = p.legL ?? p.legR;
  const eR = add(shoulderR, armR[0], L.upper);
  const hR = add(eR, armR[1], L.fore);
  const eL = add(shoulderL, mirror(armL[0]), L.upper);
  const hL = add(eL, mirror(armL[1]), L.fore);
  const kR = add(hipR, legR[0], L.thigh);
  const aR = add(kR, legR[1], L.shin);
  const kL = add(hipL, mirror(legL[0]), L.thigh);
  const aL = add(kL, mirror(legL[1]), L.shin);
  // Feet point slightly outward in a front view.
  const fR = add(aR, legR[2] ?? -20, 7);
  const fL = add(aL, mirror(legL[2] ?? -20), 7);
  return { hip, shoulder, head, elbowN: eR, handN: hR, elbowF: eL, handF: hL, kneeN: kR, ankleN: aR, footN: fR, kneeF: kL, ankleF: aL, footF: fL, shoulderR, shoulderL, hipR, hipL };
}

export const solve = (p: Pose): Joints => (p.view === 'front' ? solveFront(p) : solveSide(p as SidePose));

const line = (a: V, b: V, color: string, w: number, extra = '') => `<line x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"${extra}/>`;
const poly = (pts: V[], color: string, w: number) => `<polyline points="${pts.map(pt).join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const circle = (c: V, r: number, fill: string, extra = '') => `<circle cx="${r1(c[0])}" cy="${r1(c[1])}" r="${r}" fill="${fill}"${extra}/>`;

function at(j: Joints, a: At): V {
  return typeof a === 'string' ? (j as unknown as Record<string, V>)[a] : a;
}

function drawProp(j: Joints, p: Prop): string {
  switch (p.t) {
    case 'barbell': {
      const c = at(j, p.at);
      return circle(c, 14, COLOR.kitFill, ` stroke="${COLOR.kit}" stroke-width="2.5"`) + circle(c, 4, COLOR.kit);
    }
    case 'ez': {
      const c = at(j, p.at);
      return circle(c, 9, COLOR.kitFill, ` stroke="${COLOR.kit}" stroke-width="2.2"`) + circle(c, 3, COLOR.kit);
    }
    case 'dumbbell': {
      const c = at(j, p.at);
      return circle(c, 6.5, COLOR.kit) + circle(c, 2.4, COLOR.kitFill);
    }
    case 'handle': {
      const c = at(j, p.at);
      return circle(c, 4, COLOR.kit);
    }
    case 'cable': {
      const c = at(j, p.at);
      return line(c, p.to, COLOR.kit, 1.6) + circle(p.to, 4.5, COLOR.kitFill, ` stroke="${COLOR.kit}" stroke-width="1.6"`) + circle(c, 3.6, COLOR.kit);
    }
    case 'pad':
      return line(p.a, p.b, COLOR.kitLight, p.w ?? 10);
    case 'frame':
      return line(p.a, p.b, COLOR.kit, p.w ?? 3);
    case 'box':
      return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="3" fill="${COLOR.kitFill}" stroke="${COLOR.kitLight}" stroke-width="2"/>`;
    case 'bar':
      return line([p.at[0] - 22, p.at[1]], [p.at[0] + 22, p.at[1]], COLOR.kit, 3.5);
    case 'hurdle': {
      const h = p.h ?? 18;
      return poly([[p.x - 7, GROUND], [p.x - 7, GROUND - h], [p.x + 7, GROUND - h], [p.x + 7, GROUND]], COLOR.kit, 2.5);
    }
    case 'cone':
      return `<polygon points="${p.x - 6},${GROUND} ${p.x + 6},${GROUND} ${p.x},${GROUND - 14}" fill="#F2A65A"/>`;
    case 'mat':
      return `<rect x="${p.x1}" y="${GROUND - 3}" width="${p.x2 - p.x1}" height="3" rx="1.5" fill="${COLOR.kitLight}"/>`;
    case 'band':
      return line(at(j, p.a), at(j, p.b), '#E07A5F', 2.5, ' stroke-dasharray="0"');
    case 'wheel':
      return circle(p.c, p.r, 'none', ` stroke="${COLOR.kit}" stroke-width="3"`);
    case 'arrow': {
      const [ax, ay] = p.a;
      const [bx, by] = p.b;
      const ang = Math.atan2(by - ay, bx - ax);
      const h1: V = [bx - 7 * Math.cos(ang - 0.45), by - 7 * Math.sin(ang - 0.45)];
      const h2: V = [bx - 7 * Math.cos(ang + 0.45), by - 7 * Math.sin(ang + 0.45)];
      return line(p.a, p.b, COLOR.arrow, 2.2, ' stroke-dasharray="4 3"') + poly([h1, p.b, h2], COLOR.arrow, 2.2);
    }
    case 'wall':
      return line([p.x, 30], [p.x, GROUND], COLOR.kitLight, 6);
    case 'belt': {
      const y1 = p.y1 ?? GROUND - 6;
      const y2 = p.y2 ?? y1;
      return line([p.x1, y1], [p.x2, y2], COLOR.kit, 5) + line([p.x1, y1 + 4], [p.x1, GROUND], COLOR.kitLight, 4) + line([p.x2, y2 + 4], [p.x2, GROUND], COLOR.kitLight, 4);
    }
  }
}

function drawFigure(p: Pose, j: Joints): string {
  const W = { limb: 10, torso: 15 };
  if (p.view === 'front') {
    const out: string[] = [];
    // Legs
    out.push(poly([j.hipL!, j.kneeF, j.ankleF, j.footF], COLOR.body, W.limb));
    out.push(poly([j.hipR!, j.kneeN, j.ankleN, j.footN], COLOR.body, W.limb));
    // Torso (a tapered block)
    out.push(`<polygon points="${pt(j.shoulderL!)} ${pt(j.shoulderR!)} ${pt(j.hipR!)} ${pt(j.hipL!)}" fill="${COLOR.body}" stroke="${COLOR.body}" stroke-width="8" stroke-linejoin="round"/>`);
    // Arms (outlined so they read over the torso)
    for (const pts of [[j.shoulderL!, j.elbowF, j.handF], [j.shoulderR!, j.elbowN, j.handN]] as V[][]) {
      out.push(poly(pts, '#FFFFFF', W.limb + 3.5));
      out.push(poly(pts, COLOR.body, W.limb));
    }
    out.push(circle(j.head, L.head, COLOR.head));
    return out.join('');
  }
  const out: string[] = [];
  // Far side, lighter, drawn first.
  out.push(poly([j.hip, j.kneeF, j.ankleF, j.footF], COLOR.far, W.limb));
  out.push(poly([j.shoulder, j.elbowF, j.handF], COLOR.far, W.limb));
  // Torso and head.
  out.push(line(j.hip, j.shoulder, COLOR.body, W.torso));
  out.push(circle(j.head, L.head, COLOR.head));
  // Near side, outlined so a limb in front of the body still reads.
  const legN: V[] = [j.hip, j.kneeN, j.ankleN, j.footN];
  const armN: V[] = [j.shoulder, j.elbowN, j.handN];
  out.push(poly(legN.slice(1), '#FFFFFF', W.limb + 3.5));
  out.push(poly(legN, COLOR.body, W.limb));
  out.push(poly(armN, '#FFFFFF', W.limb + 3.5));
  out.push(poly(armN, COLOR.body, W.limb));
  out.push(circle(j.shoulder, W.limb / 2, COLOR.body));
  return out.join('');
}

/** One frame (200 × 200) as SVG elements, offset by dx. */
export function frameSvg(f: Frame, dx = 0): string {
  const j = solve(f.pose);
  const props = f.props ?? [];
  // Hand-held kit is drawn over the hands; benches and machines go behind the figure.
  const front = (pr: Prop) => pr.t === 'barbell' || pr.t === 'dumbbell' || pr.t === 'ez' || pr.t === 'handle' || pr.t === 'cable' || pr.t === 'band' || pr.t === 'arrow';
  const behind = props.filter((pr) => !front(pr)).map((pr) => drawProp(j, pr)).join('');
  const over = props.filter(front).map((pr) => drawProp(j, pr)).join('');
  const ground = f.noGround ? '' : line([12, GROUND + 1.5], [188, GROUND + 1.5], COLOR.ground, 3);
  return `<g transform="translate(${dx} 0)">${ground}${behind}${drawFigure(f.pose, j)}${over}</g>`;
}

export interface RenderOptions {
  /** 'both' shows start → finish side by side (400 × 200). */
  frame?: 'start' | 'finish' | 'both';
  title?: string;
}

/** The complete SVG for an exercise figure. */
export function renderFigure(def: FigureDef, opts: RenderOptions = {}): string {
  const mode = opts.frame ?? 'both';
  const single = !def.finish || mode !== 'both';
  const f = mode === 'finish' && def.finish ? def.finish : def.start;
  const w = single ? 200 : 400;
  const body = single
    ? frameSvg(f)
    : `${frameSvg(def.start)}${frameSvg(def.finish!, 200)}<line x1="200" y1="40" x2="200" y2="172" stroke="${COLOR.ground}" stroke-width="1.5" stroke-dasharray="3 4"/>` +
      `<text x="16" y="24" font-family="system-ui,sans-serif" font-size="11" font-weight="600" fill="#5B6878" letter-spacing="1">START</text>` +
      `<text x="216" y="24" font-family="system-ui,sans-serif" font-size="11" font-weight="600" fill="#5B6878" letter-spacing="1">FINISH</text>`;
  const title = opts.title ? `<title>${opts.title.replace(/[<&>"]/g, '')}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 200" role="img">${title}<rect width="${w}" height="200" fill="#F5F8FB"/>${body}</svg>`;
}
