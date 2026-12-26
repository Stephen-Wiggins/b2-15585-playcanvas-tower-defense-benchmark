import * as pc from 'playcanvas';

export interface ProceduralTexturePack {
  tileDiffuseA: pc.Texture;
  tileDiffuseB: pc.Texture;
  tileNormal: pc.Texture;
  tileGloss: pc.Texture;
  armorDiffuse: pc.Texture;
  armorNormal: pc.Texture;
  masonryDiffuse: pc.Texture;
  masonryNormal: pc.Texture;
  rockDiffuse: pc.Texture;
  rockNormal: pc.Texture;
  grassDiffuse: pc.Texture;
  grassNormal: pc.Texture;
  pineDiffuse: pc.Texture;
  conduitDiffuse: pc.Texture;
  conduitCornerLeftDiffuse: pc.Texture;
  conduitCornerRightDiffuse: pc.Texture;
  skyEquirect: pc.Texture;
}

function makeCanvasTexture(
  device: pc.GraphicsDevice,
  sizeW: number,
  sizeH: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  options: { repeat?: boolean; clampV?: boolean; type?: string } = {}
): pc.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = sizeW;
  canvas.height = sizeH;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, sizeW, sizeH);

  const tex = new pc.Texture(device, {
    width: sizeW,
    height: sizeH,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: options.repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: options.repeat && !options.clampV ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
    anisotropy: 4
  });
  if (options.type) {
    tex.type = options.type;
  }
  tex.setSource(canvas);
  return tex;
}

function makeHeightNormalTexture(
  device: pc.GraphicsDevice,
  size: number,
  heightFn: (x: number, y: number, size: number) => number,
  strength = 2.0,
  repeat = true
): pc.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = heightFn(x, y, size);
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new pc.Texture(device, {
    width: size,
    height: size,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
    anisotropy: 4
  });
  tex.setSource(canvas);
  return tex;
}

function drawWarmStonePaver(
  ctx: CanvasRenderingContext2D,
  s: number,
  topCol: string,
  botCol: string
): void {
  const grad = ctx.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, topCol);
  grad.addColorStop(1, botCol);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 280; i++) {
    const y = (i * 53) % s;
    const x = (i * 97) % s;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(55, 48, 38, 0.05)';
    ctx.fillRect(x, y, 12 + (i % 22), 2);
  }
  for (let i = 0; i < 120; i++) {
    const px = (i * 137 + 19) % s;
    const py = (i * 89 + 31) % s;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,240,0.07)' : 'rgba(72,62,50,0.06)';
    ctx.fillRect(px, py, 3, 3);
  }

  // Subtle weathered stone fissure lines
  ctx.strokeStyle = 'rgba(76, 66, 52, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(s * 0.18, s * 0.25);
  ctx.lineTo(s * 0.42, s * 0.34);
  ctx.lineTo(s * 0.52, s * 0.28);
  ctx.moveTo(s * 0.68, s * 0.62);
  ctx.lineTo(s * 0.84, s * 0.76);
  ctx.stroke();

  // Crisp double-step carved stone border
  ctx.strokeStyle = 'rgba(255, 252, 245, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, s - 8, s - 8);
  ctx.strokeStyle = 'rgba(84, 72, 56, 0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, s - 24, s - 24);

  for (const [rx, ry] of [
    [19, 19],
    [s - 19, 19],
    [19, s - 19],
    [s - 19, s - 19]
  ]) {
    ctx.fillStyle = 'rgba(116, 94, 62, 0.34)';
    ctx.beginPath();
    ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createProceduralTexturePack(device: pc.GraphicsDevice): ProceduralTexturePack {
  const tileDiffuseA = makeCanvasTexture(
    device,
    256,
    256,
    (ctx, s) => {
      drawWarmStonePaver(ctx, s, '#c2baa9', '#b5ad9d');
    },
    { repeat: true }
  );

  const tileDiffuseB = makeCanvasTexture(
    device,
    256,
    256,
    (ctx, s) => {
      drawWarmStonePaver(ctx, s, '#bab2a1', '#ada595');
    },
    { repeat: true }
  );

  const tileNormal = makeHeightNormalTexture(
    device,
    256,
    (x, y, s) => {
      const margin = Math.min(x, s - 1 - x, y, s - 1 - y);
      if (margin < 6) return 0.4;
      if (margin >= 10 && margin <= 13) return 0.6;
      return 0.74 + Math.sin(x * 0.08 + y * 0.04) * 0.018 + Math.cos(x * 0.19 - y * 0.17) * 0.012;
    },
    1.55
  );

  const tileGloss = makeCanvasTexture(
    device,
    256,
    256,
    (ctx, s) => {
      ctx.fillStyle = '#4c4c4c';
      ctx.fillRect(0, 0, s, s);
    },
    { repeat: true }
  );

  // Neutral bright-value riveted armor plate texture so faction `diffuseTint` preserves crisp panel seams & rivets
  const armorDiffuse = makeCanvasTexture(
    device,
    256,
    256,
    (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, s, s);
      g.addColorStop(0, '#fcfdff');
      g.addColorStop(0.5, '#e8edf5');
      g.addColorStop(1, '#cfd8e6');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);

      // Brushed metallic grain
      for (let i = 0; i < 220; i++) {
        const y = (i * 29) % s;
        const x = (i * 71) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(51,65,85,0.08)';
        ctx.fillRect(x, y, 24 + (i % 30), 1.5);
      }

      // Panel seams (2x2 armor plates)
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.34)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, s - 4, s - 4);
      ctx.beginPath();
      ctx.moveTo(s * 0.5, 0);
      ctx.lineTo(s * 0.5, s);
      ctx.moveTo(0, s * 0.5);
      ctx.lineTo(s, s * 0.5);
      ctx.stroke();

      // Specular bevel highlight next to seams
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(6, 6, s * 0.5 - 12, s * 0.5 - 12);
      ctx.strokeRect(s * 0.5 + 6, s * 0.5 + 6, s * 0.5 - 12, s * 0.5 - 12);

      // Corner rivets inside each armor plate
      for (const ox of [0, s * 0.5]) {
        for (const oy of [0, s * 0.5]) {
          for (const [dx, dy] of [
            [12, 12],
            [s * 0.5 - 12, 12],
            [12, s * 0.5 - 12],
            [s * 0.5 - 12, s * 0.5 - 12]
          ]) {
            ctx.fillStyle = 'rgba(51, 65, 85, 0.4)';
            ctx.beginPath();
            ctx.arc(ox + dx, oy + dy, 2.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.beginPath();
            ctx.arc(ox + dx - 0.7, oy + dy - 0.7, 1.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    },
    { repeat: true }
  );

  const armorNormal = makeHeightNormalTexture(
    device,
    256,
    (x, y, s) => {
      const half = s * 0.5;
      const lx = x % half;
      const ly = y % half;
      const border = Math.min(lx, half - 1 - lx, ly, half - 1 - ly);
      if (border < 3) return 0.2;
      if (border < 6) return 0.68;
      // Corner rivet bumps
      for (const [rx, ry] of [
        [12, 12],
        [half - 12, 12],
        [12, half - 12],
        [half - 12, half - 12]
      ]) {
        const d = Math.hypot(lx - rx, ly - ry);
        if (d < 3.5) return 0.85 - d * 0.05;
      }
      return 0.65 + ((x ^ y) & 3) * 0.008;
    },
    1.85,
    true
  );

  // Chiseled Ashlar Fortress Stone Masonry (walls, watchtowers, gate piers, plinths)
  const masonryDiffuse = makeCanvasTexture(
    device,
    256,
    256,
    (ctx, s) => {
      ctx.fillStyle = '#d5cfc4';
      ctx.fillRect(0, 0, s, s);
      const rows = 4;
      const rowH = s / rows;
      for (let r = 0; r < rows; r++) {
        const y0 = r * rowH;
        const off = (r % 2) * (s * 0.25);
        for (let c = -1; c < 3; c++) {
          const x0 = c * (s * 0.5) + off;
          const tone = 212 + ((r * 7 + c * 13) & 15) - 7;
          ctx.fillStyle = `rgb(${tone}, ${tone - 5}, ${tone - 14})`;
          ctx.fillRect(x0 + 3, y0 + 3, s * 0.5 - 6, rowH - 6);
          ctx.strokeStyle = 'rgba(255,252,245,0.28)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x0 + 5, y0 + 5, s * 0.5 - 10, rowH - 10);
        }
      }
      for (let i = 0; i < 200; i++) {
        const px = (i * 83) % s;
        const py = (i * 47) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(60,52,44,0.06)' : 'rgba(255,255,255,0.06)';
        ctx.fillRect(px, py, 3, 2);
      }
    },
    { repeat: true }
  );

  const masonryNormal = makeHeightNormalTexture(
    device,
    256,
    (x, y, s) => {
      const rows = 4;
      const rowH = s / rows;
      const r = Math.floor(y / rowH);
      const ly = y % rowH;
      const off = (r % 2) * (s * 0.25);
      const lx = (x - off + s) % (s * 0.5);
      const edge = Math.min(ly, rowH - 1 - ly, lx, s * 0.5 - 1 - lx);
      if (edge < 3) return 0.25;
      if (edge < 6) return 0.6;
      return 0.72 + Math.sin(x * 0.14 + y * 0.11) * 0.02;
    },
    1.7,
    true
  );

  // Craggy Voronoi Limestone / Granite Cliff Rock (NO horizontal wood stripes!)
  const rockSeeds: Array<[number, number, number]> = [];
  for (let i = 0; i < 22; i++) {
    rockSeeds.push([((i * 73 + 17) % 256), ((i * 139 + 41) % 256), i]);
  }
  const nearestCell = (px: number, py: number, s: number) => {
    let d1 = 1e9;
    let d2 = 1e9;
    let id = 0;
    for (const [sx, sy, sid] of rockSeeds) {
      let dx = Math.abs(px - sx);
      let dy = Math.abs(py - sy);
      if (dx > s * 0.5) dx = s - dx;
      if (dy > s * 0.5) dy = s - dy;
      const d = Math.hypot(dx, dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = sid;
      } else if (d < d2) {
        d2 = d;
      }
    }
    return { edgeDist: d2 - d1, id };
  };

  const rockDiffuse = makeCanvasTexture(
    device,
    256,
    256,
    (ctx, s) => {
      const img = ctx.createImageData(s, s);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const { edgeDist, id } = nearestCell(x, y, s);
          const facetShade = ((id * 37) % 26) - 13;
          const crack = edgeDist < 3.2 ? -34 + edgeDist * 8 : 0;
          const grain = ((Math.sin(x * 0.25 + y * 0.31) + Math.cos(x * 0.17 - y * 0.23)) * 5) | 0;
          const r = Math.max(40, Math.min(235, 168 + facetShade + crack + grain));
          const g = Math.max(35, Math.min(220, 144 + facetShade + crack + grain));
          const b = Math.max(30, Math.min(200, 114 + Math.round(facetShade * 0.7) + crack + grain));
          const idx = (y * s + x) * 4;
          img.data[idx] = r;
          img.data[idx + 1] = g;
          img.data[idx + 2] = b;
          img.data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    { repeat: true }
  );

  const rockNormal = makeHeightNormalTexture(
    device,
    256,
    (x, y, s) => {
      const { edgeDist, id } = nearestCell(x, y, s);
      if (edgeDist < 3.2) return 0.25 + edgeDist * 0.1;
      return 0.65 + (id % 5) * 0.03 + Math.sin(x * 0.15 + y * 0.18) * 0.02;
    },
    1.9,
    true
  );

  const grassDiffuse = makeCanvasTexture(
    device,
    256,
    256,
    (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, s, s);
      g.addColorStop(0, '#5fb04c');
      g.addColorStop(0.5, '#4b953d');
      g.addColorStop(1, '#397831');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 420; i++) {
        const x = (i * 73) % s;
        const y = (i * 41) % s;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(218, 250, 155, 0.2)' : 'rgba(16, 62, 28, 0.16)';
        ctx.fillRect(x, y, 5, 3);
      }
      for (let i = 0; i < 20; i++) {
        const fx = (i * 107 + 23) % s;
        const fy = (i * 61 + 17) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 248, 195, 0.56)' : 'rgba(255, 255, 255, 0.45)';
        ctx.beginPath();
        ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeat: true }
  );

  const grassNormal = makeHeightNormalTexture(
    device,
    256,
    (x, y) => 0.5 + Math.sin(x * 0.18 + y * 0.11) * 0.045 + Math.cos(x * 0.31 - y * 0.27) * 0.035,
    1.25,
    true
  );

  // Evergreen Forest Needle Texture (Pine trees)
  const pineDiffuse = makeCanvasTexture(
    device,
    256,
    256,
    (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#3a8847');
      g.addColorStop(0.55, '#246635');
      g.addColorStop(1, '#144424');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 360; i++) {
        const x = (i * 67) % s;
        const y = (i * 43) % s;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(165, 232, 130, 0.24)' : 'rgba(10, 42, 20, 0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + ((i % 2) * 2 - 1) * 6, y + 7);
        ctx.stroke();
      }
    },
    { repeat: true }
  );

  // Deep abyssal teal roadbed: dual crisp chevrons per cell
  const conduitDiffuse = makeCanvasTexture(
    device,
    128,
    128,
    (ctx, s) => {
      ctx.fillStyle = '#071d29';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#0b2c3d';
      ctx.fillRect(10, 0, s - 20, s);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(8, 0, 4, s);
      ctx.fillRect(s - 12, 0, 4, s);

      ctx.fillStyle = '#e0f7ff';
      for (const y of [22, 78]) {
        ctx.beginPath();
        ctx.moveTo(s * 0.5, y + 26);
        ctx.lineTo(s * 0.78, y);
        ctx.lineTo(s * 0.63, y);
        ctx.lineTo(s * 0.5, y + 14);
        ctx.lineTo(s * 0.37, y);
        ctx.lineTo(s * 0.22, y);
        ctx.closePath();
        ctx.fill();
      }
    },
    { repeat: true }
  );

  const drawConduitCorner = (ctx: CanvasRenderingContext2D, s: number, mirrorX: boolean): void => {
    ctx.save();
    if (mirrorX) {
      ctx.translate(s, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = '#071d29';
    ctx.fillRect(0, 0, s, s);

    ctx.fillStyle = '#0b2c3d';
    ctx.fillRect(10, 0, s - 20, s * 0.56);
    ctx.fillRect(s * 0.44, 10, s * 0.56, s - 20);
    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.5, s * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(10, s * 0.66);
    ctx.quadraticCurveTo(10, s - 10, s * 0.34, s - 10);
    ctx.lineTo(s, s - 10);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(s - 10, 0);
    ctx.quadraticCurveTo(s - 10, 10, s, 10);
    ctx.stroke();

    ctx.strokeStyle = '#e0f7ff';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.5, 16);
    ctx.quadraticCurveTo(s * 0.5, s * 0.5, s - 22, s * 0.5);
    ctx.stroke();

    ctx.fillStyle = '#e0f7ff';
    ctx.beginPath();
    ctx.moveTo(s - 10, s * 0.5);
    ctx.lineTo(s - 34, s * 0.5 - 15);
    ctx.lineTo(s - 34, s * 0.5 + 15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const conduitCornerLeftDiffuse = makeCanvasTexture(
    device,
    128,
    128,
    (ctx, s) => drawConduitCorner(ctx, s, false),
    { repeat: false }
  );
  const conduitCornerRightDiffuse = makeCanvasTexture(
    device,
    128,
    128,
    (ctx, s) => drawConduitCorner(ctx, s, true),
    { repeat: false }
  );

  const skyEquirect = makeCanvasTexture(
    device,
    1024,
    512,
    (ctx, w, h) => {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0.0, '#1e6ec4');
      skyGrad.addColorStop(0.28, '#53aae8');
      skyGrad.addColorStop(0.46, '#ccebfb');
      skyGrad.addColorStop(0.51, '#fef3c7');
      skyGrad.addColorStop(0.62, '#a7d6f5');
      skyGrad.addColorStop(1.0, '#5b9cd4');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      const sunX = w * 0.68;
      const sunY = h * 0.34;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 240);
      sunGlow.addColorStop(0, 'rgba(255, 252, 236, 1)');
      sunGlow.addColorStop(0.14, 'rgba(254, 240, 185, 0.86)');
      sunGlow.addColorStop(0.45, 'rgba(253, 224, 155, 0.3)');
      sunGlow.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
      for (let i = 0; i < 26; i++) {
        const cx = (i * 53 + 20) % w;
        const cy = h * 0.45 + Math.sin(i * 1.3) * 14;
        const r = 28 + (i % 5) * 12;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeat: true, clampV: true, type: pc.TEXTURETYPE_DEFAULT }
  );

  return {
    tileDiffuseA,
    tileDiffuseB,
    tileNormal,
    tileGloss,
    armorDiffuse,
    armorNormal,
    masonryDiffuse,
    masonryNormal,
    rockDiffuse,
    rockNormal,
    grassDiffuse,
    grassNormal,
    pineDiffuse,
    conduitDiffuse,
    conduitCornerLeftDiffuse,
    conduitCornerRightDiffuse,
    skyEquirect
  };
}
