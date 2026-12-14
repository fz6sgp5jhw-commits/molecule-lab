// Face drawing of a ring addition product (plain ES module, browser and Node, no DOM).
// Draws the product flat with wedges (toward you) and hashes (away) on the groups of the two carbons that were the C=C,
// the NEW groups in red, and says which groups share a face. The faces are read from the 3D product that
// addition.js built (`prod.p3`, `prod.fresh`), not guessed; the drawing is checked against the product's ID code,
// and if it can't be drawn exactly (no ring, a different stereo result) the function returns null, never a wrong picture.
import { bondBetween } from './reactivity.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pos = (m, a) => [m.getAtomX(a), m.getAtomY(a), m.getAtomZ(a)];

// Smallest ring (as bonded order) that holds both carbons.
function ringWith(m, x, y){
  m.ensureHelperArrays(2); // cHelperRings
  const rs = m.getRingSet();
  let best = null;
  for (let i = 0; i < rs.getSize(); i++){
    const at = rs.getRingAtoms(i);
    if (at.includes(x) && at.includes(y) && (!best || at.length < best.length)) best = at.slice();
  }
  if (!best) return null;
  const ord = [best[0]];
  while (ord.length < best.length){
    const last = ord[ord.length - 1];
    const next = best.find((a) => !ord.includes(a) && bondBetween(m, last, a) >= 0);
    if (next === undefined) return null;
    ord.push(next);
  }
  return ord;
}

function normal(m, ring){
  let n = [0, 0, 0];
  for (let i = 0; i < ring.length; i++){
    const p = pos(m, ring[i]), q = pos(m, ring[(i + 1) % ring.length]);
    n = [n[0] + (p[1] - q[1]) * (p[2] + q[2]), n[1] + (p[2] - q[2]) * (p[0] + q[0]), n[2] + (p[0] - q[0]) * (p[1] + q[1])]; // Newell
  }
  return n;
}

// the atom an H is bonded to (a plain bond scan: neighbour lists of explicit H's are not reliable)
function partnerOf(m, h){
  for (let b = 0; b < m.getAllBonds(); b++){ const p = m.getBondAtom(0, b), q = m.getBondAtom(1, b); if (p === h) return q; if (q === h) return p; }
  return -1;
}

const SUBS = '₀₁₂₃₄₅₆₇₈₉';
const sym = (n) => n > 1 ? String(n).split('').map((d) => SUBS[+d]).join('') : '';
function groupName(m, s){
  const el = m.getAtomLabel(s);
  let hs = m.getAllHydrogens(s), heavy = 0;
  for (let i = 0; i < m.getConnAtoms(s); i++) heavy++;
  heavy -= 1; // the bond to the ring
  if (el === 'H') return 'H';
  return el + (hs ? 'H' + sym(hs) : '') + (heavy > 0 ? '…' : '');
}

/**
 * @param prod  a product of predictAddition with p3 (3D, explicit H) and fresh {heavy, h}
 * @param alkene [x, y] the two carbons that were the C=C (substrate numbering = p3 numbering for heavy atoms)
 * @returns null | { mol, groups: [{ atom, ring, name, fresh, up }], sameFace: bool, text, keyed }
 */
export function faceDrawing(OCL, prod, alkene){
  if (!prod || !prod.p3 || !prod.fresh || !alkene) return null;
  const M = OCL.Molecule;
  const m3 = prod.p3.getCompactCopy(); m3.ensureHelperArrays(M.cHelperRings);
  const [x, y] = alkene;
  const ring = ringWith(m3, x, y);
  if (!ring) return null;
  const n = normal(m3, ring);
  const isFresh = new Set([...prod.fresh.heavy, ...prod.fresh.h]);
  if (prod.fresh.h.some((a) => m3.getAtomicNo(a) !== 1)) return null; // the bookkeeping must match the molecule
  // up / down of every non-ring group on every ring atom: the larger height over the ring plane is "up"
  const subsOf = new Map();
  for (const r of ring){
    const list = [];
    for (let i = 0; i < m3.getAllConnAtoms(r); i++){
      const s = m3.getConnAtom(r, i);
      if (!ring.includes(s)) list.push({ atom: s, h: dot(sub(pos(m3, s), pos(m3, r)), n) });
    }
    list.sort((a, b) => b.h - a.h);
    list.forEach((g, i) => { g.up = list.length === 1 ? g.h > 0 : i < list.length / 2; });
    subsOf.set(r, list);
  }
  // the drawing molecule: the heavy atoms (OpenChemLib keeps them first, so their numbers don't change); the new H's are added back below
  const keepH = new Set(prod.fresh.h);
  const D = m3.getCompactCopy();
  let nHeavy = 0;
  for (let a = 0; a < D.getAllAtoms(); a++) if (D.getAtomicNo(a) !== 1) nHeavy++;
  for (let a = 0; a < nHeavy; a++) if (D.getAtomicNo(a) === 1) return null; // heavy atoms must come first (they do in OpenChemLib)
  const map = Array.from({ length: D.getAllAtoms() }, (_, a) => (a < nHeavy ? a : -1));
  for (let a = nHeavy; a < D.getAllAtoms(); a++) D.markAtomForDeletion(a);
  D.deleteMarkedAtomsAndBonds();
  D.setParitiesValid(0);
  D.ensureHelperArrays(M.cHelperParities);
  D.inventCoordinates();
  // wedge / hash, always starting at the ring atom
  for (let b = 0; b < D.getAllBonds(); b++) if (D.getBondType(b) === M.cBondTypeUp || D.getBondType(b) === M.cBondTypeDown) D.setBondType(b, M.cBondTypeSingle);
  const place = (flip) => {
    const E = D.getCompactCopy();
    const drawn = [];
    // the new H's, on the free side of their carbon (opposite the sum of its other bonds)
    const hmap = new Map();
    E.ensureHelperArrays(M.cHelperNeighbours);
    let bl = 0;
    for (let b = 0; b < E.getAllBonds(); b++) bl += Math.hypot(E.getAtomX(E.getBondAtom(0, b)) - E.getAtomX(E.getBondAtom(1, b)), E.getAtomY(E.getBondAtom(0, b)) - E.getAtomY(E.getBondAtom(1, b)));
    bl = E.getAllBonds() ? bl / E.getAllBonds() : 1.5;
    const spots = [];
    for (const h of keepH){
      const c = partnerOf(m3, h);
      let vx = 0, vy = 0;
      for (let i = 0; i < E.getAllConnAtoms(c); i++){ const q = E.getConnAtom(c, i); const dx = E.getAtomX(q) - E.getAtomX(c), dy = E.getAtomY(q) - E.getAtomY(c), l = Math.hypot(dx, dy) || 1; vx += dx / l; vy += dy / l; }
      const l = Math.hypot(vx, vy) || 1;
      spots.push({ h, c, x: E.getAtomX(c) - (vx / l) * 0.6 * bl, y: E.getAtomY(c) - (vy / l) * 0.6 * bl });
    }
    for (const sp of spots){
      const ha = E.addAtom(1);
      E.setAtomX(ha, sp.x); E.setAtomY(ha, sp.y);
      E.setBondType(E.addBond(sp.c, ha), M.cBondTypeSingle);
      hmap.set(sp.h, ha);
    }
    for (const r of ring){
      const heavyHere = subsOf.get(r).filter((g) => m3.getAtomicNo(g.atom) !== 1 || keepH.has(g.atom));
      const hasHeavy = subsOf.get(r).some((g) => m3.getAtomicNo(g.atom) !== 1);
      if (!hasHeavy) continue; // a CH2: no wedge needed
      for (const g of heavyHere){
        const rr = map[r], ss = hmap.has(g.atom) ? hmap.get(g.atom) : map[g.atom];
        let b = bondBetween(E, rr, ss);
        if (b < 0) return null;
        if (E.getBondAtom(0, b) !== rr){ E.deleteBond(b); b = E.addBond(rr, ss); }
        E.setBondType(b, (g.up !== flip) ? M.cBondTypeUp : M.cBondTypeDown);
        drawn.push({ atom: g.atom, ring: r, up: g.up !== flip });
      }
    }
    E.setParitiesValid(0);
    return { E, drawn, hmap };
  };
  let placed = null;
  for (const flip of [false, true]){
    const t = place(flip);
    if (!t) continue;
    const id = t.E.getIDCode();
    if (id === prod.idcode){ placed = t; break; }
  }
  if (!placed) return null;
  const { E, drawn, hmap } = placed;
  // colours and labels: the new groups in red, an explicit H labelled
  for (const a of isFresh){ const t = hmap.get(a) ?? map[a]; if (t >= 0) E.setAtomColor(t, M.cAtomColorRed); }
  const groups = drawn.map((g) => ({ atom: g.atom, ring: g.ring, name: groupName(m3, g.atom), fresh: isFresh.has(g.atom), up: g.up }));
  // the two former C=C carbons: who is on which face
  const at = groups.filter((g) => g.ring === x || g.ring === y);
  const named = (list) => list.map((g) => (g.fresh ? 'new ' : '') + g.name);
  const upL = at.filter((g) => g.up), dnL = at.filter((g) => !g.up);
  const fresh = at.filter((g) => g.fresh);
  const sameFace = fresh.length > 1 && fresh.every((g) => g.up === fresh[0].up);
  const face = (list, toward) => `${named(list).join(' and ')} ${list.length === 1 ? 'is' : 'are'} ${toward ? 'wedged (toward you)' : 'hashed (away)'}`;
  const text = [upL.length && face(upL, true), dnL.length && face(dnL, false)].filter(Boolean).join('; ')
    + (fresh.length > 1 ? (sameFace ? `. The two new groups are on the same face (syn addition).` : `. The two new groups are on opposite faces (anti addition).`) : '.');
  return { mol: E, groups, sameFace, text, keyed: at };
}
