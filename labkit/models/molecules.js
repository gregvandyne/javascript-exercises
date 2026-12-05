// Molecule Workshop's chemistry (labkit/activities/molecule-workshop): atoms, bonds, formulas, which molecule a set of
// bonded atoms is, and a 3D shape to show it in. Pure: no page, no drawing. The build inlines it into the page (the
// "export" words are taken out); tests/unit/labkit-models.test.js loads it as it is.

/** The atoms on the bench: symbol, how many bonds it makes (its valence), its color and size for drawing. */
export const ELEMENTS = {
  H: { valence: 1, color: '#F4F1E6', edge: '#B9B4A3', r: 0.62, name: 'hydrogen' },
  C: { valence: 4, color: '#3B3A35', edge: '#141414', r: 0.9, name: 'carbon' },
  N: { valence: 3, color: '#3D7FE0', edge: '#1F4F99', r: 0.86, name: 'nitrogen' },
  O: { valence: 2, color: '#E5483B', edge: '#A12A20', r: 0.84, name: 'oxygen' },
  F: { valence: 1, color: '#9FE06A', edge: '#5C9A2C', r: 0.78, name: 'fluorine' },
  Cl: { valence: 1, color: '#3FC08A', edge: '#1F7A52', r: 0.92, name: 'chlorine' },
  S: { valence: 2, color: '#FFD23F', edge: '#C99A00', r: 0.95, name: 'sulfur' },
};
export const SYMBOLS = Object.keys(ELEMENTS);

/**
 * The molecules the workshop knows. key: the word's key in the strings; name: its common name (English, the strings
 * have the others); shown: the formula as people usually write it (NH3, not the sorted H3N). The sorted formula and
 * the signature (what each kind of atom is bonded to, below) are worked out from RECIPES, so two molecules with one
 * formula (isomers) are told apart and nothing is typed twice.
 */
const NAMES = [
  ['hydrogen', 'Hydrogen', 'H2'], ['oxygen', 'Oxygen', 'O2'], ['nitrogen', 'Nitrogen', 'N2'], ['fluorine', 'Fluorine', 'F2'],
  ['chlorine', 'Chlorine', 'Cl2'], ['water', 'Water', 'H2O'], ['peroxide', 'Hydrogen peroxide', 'H2O2'],
  ['ammonia', 'Ammonia', 'NH3'], ['methane', 'Methane', 'CH4'], ['co2', 'Carbon dioxide', 'CO2'],
  ['hcl', 'Hydrogen chloride', 'HCl'], ['hf', 'Hydrogen fluoride', 'HF'],
  ['h2s', 'Hydrogen sulfide', 'H2S'], ['hcn', 'Hydrogen cyanide', 'HCN'], ['ethane', 'Ethane', 'C2H6'],
  ['ethene', 'Ethene', 'C2H4'], ['ethyne', 'Ethyne', 'C2H2'], ['propane', 'Propane', 'C3H8'],
  ['methanol', 'Methanol', 'CH3OH'], ['ethanol', 'Ethanol', 'C2H5OH'], ['ether', 'Dimethyl ether', 'CH3OCH3'],
  ['formaldehyde', 'Formaldehyde', 'CH2O'], ['chloromethane', 'Chloromethane', 'CH3Cl'],
  ['ccl4', 'Carbon tetrachloride', 'CCl4'],
];

/** A fresh, empty build: atoms [{ id, el, x, y }] and bonds [{ a, b, order }] (a, b: atom ids; order 1-3). */
export function newBuild() { return { atoms: [], bonds: [], next: 1 }; }

export function addAtom(build, el, x = 0, y = 0) {
  if (!ELEMENTS[el]) throw new Error(`unknown element ${el}`);
  const atom = { id: build.next++, el, x, y };
  build.atoms.push(atom);
  return atom;
}

export function removeAtom(build, id) {
  build.atoms = build.atoms.filter(a => a.id !== id);
  build.bonds = build.bonds.filter(b => b.a !== id && b.b !== id);
}

/** How many bonds an atom already makes (a double bond counts 2). */
export function bondsUsed(build, id) {
  return build.bonds.reduce((n, b) => n + (b.a === id || b.b === id ? b.order : 0), 0);
}
/** How many more bonds it can make. */
export function freeBonds(build, id) {
  const a = build.atoms.find(x => x.id === id);
  return a ? ELEMENTS[a.el].valence - bondsUsed(build, id) : 0;
}
export const bondBetween = (build, a, b) => build.bonds.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)) || null;

/** Joins two atoms with a single bond, if both have a bond free and they are not joined yet. -> the bond or null. */
export function bond(build, a, b) {
  if (a === b || bondBetween(build, a, b) || freeBonds(build, a) < 1 || freeBonds(build, b) < 1) return null;
  const x = { a, b, order: 1 };
  build.bonds.push(x);
  return x;
}

/**
 * A tap on a bond: single, then double, then triple where both atoms have the room, then back to single. -> the new
 * order (the same one when nothing else fits).
 */
export function cycleBond(build, a, b) {
  const x = bondBetween(build, a, b);
  if (!x) return 0;
  const room = Math.min(freeBonds(build, a), freeBonds(build, b));
  if (x.order < 3 && room >= 1) x.order += 1;
  else x.order = 1;
  return x.order;
}

export function unbond(build, a, b) { build.bonds = build.bonds.filter(x => x !== bondBetween(build, a, b)); }

/** The groups of atoms joined by bonds: [[ids]], biggest first. */
export function pieces(build) {
  const seen = new Set(), out = [];
  for (const a of build.atoms) {
    if (seen.has(a.id)) continue;
    const group = [], stack = [a.id];
    seen.add(a.id);
    while (stack.length) {
      const id = stack.pop(); group.push(id);
      for (const b of build.bonds) {
        const o = b.a === id ? b.b : b.b === id ? b.a : null;
        if (o != null && !seen.has(o)) { seen.add(o); stack.push(o); }
      }
    }
    out.push(group);
  }
  return out.sort((p, q) => q.length - p.length);
}

/**
 * The formula of some atoms, written the way chemists sort it (Hill order): carbon first, then hydrogen, then the rest
 * A to Z; with no carbon, everything A to Z. A count of 1 is left out. -> 'C2H6O'
 */
export function formulaOf(build, ids) {
  const count = {};
  for (const a of build.atoms) if (!ids || ids.includes(a.id)) count[a.el] = (count[a.el] || 0) + 1;
  const els = Object.keys(count);
  const order = els.includes('C') ? ['C', ...(els.includes('H') ? ['H'] : []), ...els.filter(e => e !== 'C' && e !== 'H').sort()] : els.sort();
  return order.map(e => e + (count[e] > 1 ? count[e] : '')).join('');
}
/** The formula's parts, for drawing subscripts: [['C', 2], ['H', 6], ['O', 1]]. */
export const formulaParts = f => [...String(f).matchAll(/([A-Z][a-z]?)(\d*)/g)].map(m => [m[1], m[2] ? +m[2] : 1]);

/**
 * What each kind of atom is bonded to, as one line: per atom "El:neighbour+order,...", the neighbours sorted, the atoms'
 * lines sorted and made unique. Two builds with the same signature are the same molecule for this workshop (true for
 * every molecule in LIBRARY: tests check each pair).
 */
export function signatureOf(build, ids) {
  const set = new Set(ids || build.atoms.map(a => a.id));
  const lines = new Set();
  for (const a of build.atoms) {
    if (!set.has(a.id)) continue;
    const near = build.bonds.filter(b => b.a === a.id || b.b === a.id).map(b => {
      const o = build.atoms.find(x => x.id === (b.a === a.id ? b.b : b.a));
      return `${o.el}${b.order}`;
    }).sort();
    lines.add(`${a.el}:${near.join(',')}`);
  }
  return [...lines].sort().join('|');
}

/** Is every atom in these ids using all its bonds (a finished molecule)? */
export const complete = (build, ids) => ids.length > 1 && ids.every(id => freeBonds(build, id) === 0);

/** The molecule these atoms make: the LIBRARY entry, or null (unfinished, or one the workshop doesn't know). */
export function identify(build, ids) {
  if (!complete(build, ids)) return null;
  const f = formulaOf(build, ids), s = signatureOf(build, ids);
  return LIBRARY.find(m => m.formula === f && m.sig === s) || null;
}

/** Every finished molecule on the bench: [{ ids, mol (or null when unknown), formula }]. */
export function finished(build) {
  return pieces(build).filter(p => complete(build, p)).map(ids => ({ ids, mol: identify(build, ids), formula: formulaOf(build, ids) }));
}

/** A ready-made build of a LIBRARY molecule (the guide's examples, the tests). key: LIBRARY key. */
export function buildOf(key) {
  const recipe = RECIPES[key];
  if (!recipe) throw new Error(`no molecule ${key}`);
  const b = newBuild();
  const ids = recipe.atoms.map(el => addAtom(b, el).id);
  for (const [i, j, order] of recipe.bonds) { b.bonds.push({ a: ids[i], b: ids[j], order }); }
  return b;
}

/** How each LIBRARY molecule is put together (atoms by index, then bonds [i, j, order]). */
export const RECIPES = {
  hydrogen: { atoms: ['H', 'H'], bonds: [[0, 1, 1]] },
  oxygen: { atoms: ['O', 'O'], bonds: [[0, 1, 2]] },
  nitrogen: { atoms: ['N', 'N'], bonds: [[0, 1, 3]] },
  fluorine: { atoms: ['F', 'F'], bonds: [[0, 1, 1]] },
  chlorine: { atoms: ['Cl', 'Cl'], bonds: [[0, 1, 1]] },
  water: { atoms: ['O', 'H', 'H'], bonds: [[0, 1, 1], [0, 2, 1]] },
  peroxide: { atoms: ['O', 'O', 'H', 'H'], bonds: [[0, 1, 1], [0, 2, 1], [1, 3, 1]] },
  ammonia: { atoms: ['N', 'H', 'H', 'H'], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]] },
  methane: { atoms: ['C', 'H', 'H', 'H', 'H'], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
  co2: { atoms: ['C', 'O', 'O'], bonds: [[0, 1, 2], [0, 2, 2]] },
  hcl: { atoms: ['Cl', 'H'], bonds: [[0, 1, 1]] },
  hf: { atoms: ['F', 'H'], bonds: [[0, 1, 1]] },
  h2s: { atoms: ['S', 'H', 'H'], bonds: [[0, 1, 1], [0, 2, 1]] },
  hcn: { atoms: ['H', 'C', 'N'], bonds: [[0, 1, 1], [1, 2, 3]] },
  ethane: { atoms: ['C', 'C', 'H', 'H', 'H', 'H', 'H', 'H'], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1], [1, 7, 1]] },
  ethene: { atoms: ['C', 'C', 'H', 'H', 'H', 'H'], bonds: [[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1]] },
  ethyne: { atoms: ['C', 'C', 'H', 'H'], bonds: [[0, 1, 3], [0, 2, 1], [1, 3, 1]] },
  propane: { atoms: ['C', 'C', 'C', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H'], bonds: [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [1, 6, 1], [1, 7, 1], [2, 8, 1], [2, 9, 1], [2, 10, 1]] },
  methanol: { atoms: ['C', 'O', 'H', 'H', 'H', 'H'], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1]] },
  ethanol: { atoms: ['C', 'C', 'O', 'H', 'H', 'H', 'H', 'H', 'H'], bonds: [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [1, 6, 1], [1, 7, 1], [2, 8, 1]] },
  ether: { atoms: ['C', 'O', 'C', 'H', 'H', 'H', 'H', 'H', 'H'], bonds: [[0, 1, 1], [1, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [2, 6, 1], [2, 7, 1], [2, 8, 1]] },
  formaldehyde: { atoms: ['C', 'O', 'H', 'H'], bonds: [[0, 1, 2], [0, 2, 1], [0, 3, 1]] },
  chloromethane: { atoms: ['C', 'Cl', 'H', 'H', 'H'], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
  ccl4: { atoms: ['C', 'Cl', 'Cl', 'Cl', 'Cl'], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
};

export const LIBRARY = NAMES.map(([key, name, shown]) => {
  const b = buildOf(key);
  return { key, name, shown, formula: formulaOf(b), sig: signatureOf(b) };
});

/** Lone pairs an atom keeps (for the shape): its outer electrons minus those it shares, in pairs. */
const OUTER = { H: 1, C: 4, N: 5, O: 6, F: 7, Cl: 7, S: 6 };
export function lonePairs(build, id) {
  const a = build.atoms.find(x => x.id === id);
  return Math.max(0, Math.floor((OUTER[a.el] - bondsUsed(build, id)) / 2));
}

// Ideal directions around an atom by how many things surround it (bonded atoms plus lone pairs) and how many of those
// are lone pairs, as unit vectors; the bonded atoms take the first ones. The angles are the measured ones: water bent at
// 104.5 degrees, ammonia a pyramid at 107, methane 109.5, a flat 120, a straight 180.
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
function pyramid(angle, n) {
  // n bonds around the -z axis, each pair angle apart (n = 3), lone pair up +z
  const c = Math.cos((angle * Math.PI) / 180), k = Math.cos((2 * Math.PI) / n);
  const a = Math.acos(Math.sqrt((c - k) / (1 - k)));
  return Array.from({ length: n }, (_, i) => [Math.sin(a) * Math.cos((2 * Math.PI * i) / n), Math.sin(a) * Math.sin((2 * Math.PI * i) / n), -Math.cos(a)]);
}
export function directions(total, lone) {
  if (total <= 1) return [[1, 0, 0]];
  if (total === 2) return [[1, 0, 0], [-1, 0, 0]];
  if (total === 3) {
    const tri = [[1, 0, 0], [-0.5, 0.866025, 0], [-0.5, -0.866025, 0]];
    if (lone !== 1) return tri;
    const h = (119 / 2) * (Math.PI / 180); // a bent pair at about 119 degrees, the lone pair opposite
    return [[Math.sin(h), -Math.cos(h), 0], [-Math.sin(h), -Math.cos(h), 0], [0, 1, 0]];
  }
  if (lone === 1) return [...pyramid(107, 3), [0, 0, 1]];
  if (lone === 2) {
    const h = (104.5 / 2) * (Math.PI / 180);
    return [[Math.sin(h), 0, -Math.cos(h)], [-Math.sin(h), 0, -Math.cos(h)], [0, 0.8, 0.6], [0, -0.8, 0.6]];
  }
  if (lone === 3) return [[0, 0, -1], ...pyramid(109.5, 3).map(([x, y, z]) => [x, y, -z])];
  return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(unit);
}
/** The rotation taking unit vector u onto unit vector v, as a function on vectors (Rodrigues). */
function rotator(u, v) {
  const c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (c > 0.999999) return w => w;
  if (c < -0.999999) { const ax = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const k = unit([u[1] * ax[2] - u[2] * ax[1], u[2] * ax[0] - u[0] * ax[2], u[0] * ax[1] - u[1] * ax[0]]); return w => { const d = 2 * (k[0] * w[0] + k[1] * w[1] + k[2] * w[2]); return [d * k[0] - w[0], d * k[1] - w[1], d * k[2] - w[2]]; }; }
  const k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = Math.hypot(...k), n = k.map(x => x / s);
  return w => {
    const cr = [n[1] * w[2] - n[2] * w[1], n[2] * w[0] - n[0] * w[2], n[0] * w[1] - n[1] * w[0]], d = n[0] * w[0] + n[1] * w[1] + n[2] * w[2];
    return [0, 1, 2].map(i => w[i] * c + cr[i] * s + n[i] * d * (1 - c));
  };
}

/**
 * A 3D shape for a finished molecule: { [id]: [x, y, z] }, centred. Each atom's bonded neighbours and lone pairs point
 * in the ideal directions above (the electron pairs around an atom push as far apart as they can), starting from the
 * atom with the most bonds and walking out along the bonds; bonds to hydrogen are shorter. The same molecule always gets
 * the same shape. A ring (not in the workshop's list) still gets a shape, its closing bond a little stretched.
 */
export function shape3d(build, ids) {
  const set = ids || build.atoms.map(a => a.id);
  const el = id => build.atoms.find(a => a.id === id).el;
  const bonds = build.bonds.filter(b => set.includes(b.a) && set.includes(b.b));
  const near = id => bonds.filter(b => b.a === id || b.b === id).map(b => ({ id: b.a === id ? b.b : b.a, order: b.order }));
  const len = (a, b, order) => (el(a) === 'H' || el(b) === 'H' ? 1.15 : 1.55) - (order - 1) * 0.1;
  const root = [...set].sort((a, b) => near(b).length - near(a).length || a - b)[0];
  const P = { [root]: [0, 0, 0] }, from = { [root]: null };
  const queue = [root];
  while (queue.length) {
    const c = queue.shift();
    const kids = near(c).filter(n => !(n.id in P));
    const total = near(c).length + lonePairs(build, c);
    let dirs = directions(total, lonePairs(build, c));
    if (from[c] != null) {
      // the first ideal direction points back at the atom we came from
      const back = unit([0, 1, 2].map(k => P[from[c]][k] - P[c][k]));
      const rot = rotator(unit(dirs[0]), back);
      dirs = dirs.map(d => rot(unit(d))).slice(1);
    }
    kids.forEach((n, i) => {
      const d = unit(dirs[i] || [1, 0, 0]);
      P[n.id] = [0, 1, 2].map(k => P[c][k] + d[k] * len(c, n.id, n.order));
      from[n.id] = c; queue.push(n.id);
    });
  }
  for (const id of set) if (!(id in P)) P[id] = [0, 0, 0];
  const mid = [0, 1, 2].map(k => set.reduce((s, id) => s + P[id][k], 0) / set.length);
  for (const id of set) P[id] = P[id].map((x, k) => x - mid[k]);
  return P;
}

/** The angle at atom c between atoms a and b in a shape, in degrees (for the tests and the "bond angle" readout). */
export function angleAt(P, c, a, b) {
  const u = [0, 1, 2].map(k => P[a][k] - P[c][k]), v = [0, 1, 2].map(k => P[b][k] - P[c][k]);
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return (Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...u) * Math.hypot(...v))))) * 180) / Math.PI;
}
