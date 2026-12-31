const TOLERANCE = 0.002;
const JOINT = 0.012;

function yawOf(part) {
  return (((part?.r?.[1] || 0) * Math.PI) / 180);
}

export function partObb(part) {
  if (!part?.p || !part?.s) return null;
  const yaw = yawOf(part);
  return {
    x: part.p[0] || 0,
    y: (part.p[1] || 0) + Math.abs(part.s[2] || 0) / 2,
    z: part.p[2] || 0,
    hx: Math.abs(part.s[0] || 0) / 2,
    hy: Math.abs(part.s[2] || 0) / 2,
    hz: Math.abs(part.s[1] || 0) / 2,
    c: Math.cos(yaw),
    s: Math.sin(yaw),
    y0: part.p[1] || 0,
    y1: (part.p[1] || 0) + Math.abs(part.s[2] || 0),
  };
}

function project(obb, ax, az) {
  const dx = obb.x * ax + obb.z * az;
  const ex = Math.abs(obb.c * ax + obb.s * az) * obb.hx;
  const ez = Math.abs(-obb.s * ax + obb.c * az) * obb.hz;
  return [dx - ex - ez, dx + ex + ez];
}

export function obbOverlap(a, b, tolerance = TOLERANCE) {
  if (!a || !b) return false;
  if (a.y0 >= b.y1 - tolerance || a.y1 <= b.y0 + tolerance) return false;
  const axes = [
    [a.c, a.s],
    [-a.s, a.c],
    [b.c, b.s],
    [-b.s, b.c],
  ];
  for (const [ax, az] of axes) {
    const pa = project(a, ax, az);
    const pb = project(b, ax, az);
    if (pa[1] <= pb[0] + tolerance || pb[1] <= pa[0] + tolerance) return false;
  }
  return true;
}

export function partsCollide(partsA, partsB, tolerance = TOLERANCE) {
  const boxesB = partsB.map(partObb).filter(Boolean);
  for (const part of partsA) {
    const a = partObb(part);
    if (!a) continue;
    for (const b of boxesB) {
      if (obbOverlap(a, b, tolerance)) return true;
    }
  }
  return false;
}

function groupParts(group) {
  return (group?.objects || []).filter((part) => part?.p && part?.s);
}

function isStructural(part) {
  const tall = Math.abs(part.s?.[2] || 0);
  const wide = Math.max(Math.abs(part.s?.[0] || 0), Math.abs(part.s?.[1] || 0));
  return tall > 1.2 || (tall < 0.08 && wide > 2);
}

export function checkExportedWorld(world) {
  const issues = [];
  const groups = (world?.objects || []).map(groupParts);
  const furniture = [];
  groups.forEach((parts, index) => {
    if (!parts.length) return;
    if (parts.every(isStructural) || parts.some((part) => Math.abs(part.s[2]) > 1.2 && Math.max(part.s[0], part.s[1]) > 1)) return;
    furniture.push({ index, parts });
  });

  for (let i = 0; i < furniture.length; i++) {
    const item = furniture[i];
    const decor = item.parts.filter((part) => part._acc);
    const host = item.parts.filter((part) => !part._acc);
    for (const part of decor) {
      const box = partObb(part);
      for (const other of host) {
        const support = partObb(other);
        if (!support || !box) continue;
        const resting = box.y0 >= support.y1 - 0.006 && box.y0 <= support.y1 + 0.012;
        if (resting) continue;
        if (obbOverlap(box, support, TOLERANCE)) issues.push(`decor intersects host in group ${item.index}`);
      }
    }
    for (let a = 0; a < decor.length; a++) {
      for (let b = a + 1; b < decor.length; b++) {
        if (decor[a]._accId && decor[a]._accId === decor[b]._accId) continue;
        if (obbOverlap(partObb(decor[a]), partObb(decor[b]), TOLERANCE)) issues.push(`decor intersects decor in group ${item.index}`);
      }
    }
    const bottom = Math.min(...item.parts.map((part) => part.p[1] || 0));
    const wallMounted = item.parts.some((part) => part._acc) ? false : bottom > 0.7;
    if (!wallMounted && bottom > 0.08) {
      const supported = furniture.some((other, otherIndex) => {
        if (otherIndex === i) return false;
        const top = Math.max(...other.parts.map((part) => (part.p[1] || 0) + Math.abs(part.s[2] || 0)));
        return Math.abs(bottom - top) < 0.03;
      });
      if (!supported) issues.push(`group ${item.index} floats`);
    }
    const flat = (parts) => Math.max(...parts.map((part) => (part.p[1] || 0) + Math.abs(part.s[2] || 0))) < 0.05;
    if (flat(item.parts)) continue;
    for (let j = i + 1; j < furniture.length; j++) {
      if (flat(furniture[j].parts)) continue;
      if (partsCollide(item.parts, furniture[j].parts, TOLERANCE)) issues.push(`groups ${item.index} and ${furniture[j].index} intersect`);
    }
  }
  return { issues: [...new Set(issues)], groups: furniture.length };
}

export { TOLERANCE, JOINT };
