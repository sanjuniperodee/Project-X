import { outlinePath } from '@px/portrait';
import { cropMarkLines, placement, type Element, type Page } from '../domain/document';
import type { FontLibrary } from './fonts';

export interface SvgRenderOptions {
  /** Small upright JPEG of a photo, by media key; a grey placeholder is drawn without it. */
  thumbnail: (key: string) => Buffer | undefined;
}

const n = (value: number) => (Math.round(value * 100) / 100).toString();
const esc = (value: string) => value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * Self-contained SVG preview of one page: text is converted to glyph outlines (no fonts needed),
 * photos are embedded thumbnails (no external requests, so it renders inside an <img>).
 * Generated from the same layout model as the PDF, so positions match the print file exactly.
 * Nothing user-provided reaches the markup except as escaped attribute values or outlines.
 */
export function renderSvg(page: Page, fonts: FontLibrary, options: SvgRenderOptions): string {
  const glyphs = new Map<string, { id: string; d: string }>();
  const defs: string[] = [];
  const body: string[] = [];
  let clipCount = 0;

  const glyphId = (font: string, glyph: { id: number; path: { toSVG(): string } }) => {
    const key = `${font}:${glyph.id}`;
    let entry = glyphs.get(key);
    if (!entry) {
      entry = { id: `g${glyphs.size}`, d: glyph.path.toSVG() };
      glyphs.set(key, entry);
    }
    return entry.id;
  };

  const draw = (element: Element) => {
    switch (element.type) {
      case 'rect': {
        const { x, y, w, h } = element.box;
        let fill = element.fill ? esc(element.fill) : 'none';
        if (element.gradient) {
          const id = `grad${clipCount++}`;
          const stops = element.gradient.stops
            .map(([offset, opacity]) => `<stop offset="${n(offset)}" stop-color="${esc(element.gradient!.color)}" stop-opacity="${n(opacity)}"/>`)
            .join('');
          defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="${element.gradient.horizontal ? 1 : 0}" y2="${element.gradient.horizontal ? 0 : 1}">${stops}</linearGradient>`);
          fill = `url(#${id})`;
        }
        const attrs = [
          `x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"`,
          element.radius ? `rx="${n(Math.min(element.radius, w / 2, h / 2))}"` : '',
          `fill="${fill}"`,
          element.stroke ? `stroke="${esc(element.stroke.color)}" stroke-width="${n(element.stroke.width)}"` : '',
          element.stroke?.dash ? `stroke-dasharray="${element.stroke.dash.map(n).join(' ')}"` : '',
          element.opacity !== undefined ? `fill-opacity="${n(element.opacity)}"` : '',
        ];
        body.push(`<rect ${attrs.filter(Boolean).join(' ')}/>`);
        return;
      }
      case 'line':
        body.push(
          `<line x1="${n(element.from.x)}" y1="${n(element.from.y)}" x2="${n(element.to.x)}" y2="${n(element.to.y)}" stroke="${esc(element.color)}" stroke-width="${n(element.width)}"${element.dash ? ` stroke-dasharray="${element.dash.map(n).join(' ')}"` : ''}/>`,
        );
        return;
      case 'group':
        body.push(`<g transform="rotate(${n(element.rotate)} ${n(element.origin.x)} ${n(element.origin.y)})">`);
        for (const child of element.elements) draw(child);
        body.push('</g>');
        return;
      case 'ellipse':
        if (element.glow && element.fill) {
          const id = `glow${clipCount++}`;
          const o = element.opacity ?? 1;
          defs.push(
            `<radialGradient id="${id}"><stop offset="0" stop-color="${esc(element.fill)}" stop-opacity="${n(o)}"/><stop offset="0.55" stop-color="${esc(element.fill)}" stop-opacity="${n(o * 0.45)}"/><stop offset="1" stop-color="${esc(element.fill)}" stop-opacity="0"/></radialGradient>`,
          );
          body.push(`<ellipse cx="${n(element.cx)}" cy="${n(element.cy)}" rx="${n(element.rx)}" ry="${n(element.ry)}" fill="url(#${id})"/>`);
          return;
        }
        body.push(
          `<ellipse cx="${n(element.cx)}" cy="${n(element.cy)}" rx="${n(element.rx)}" ry="${n(element.ry)}" fill="${element.fill ? esc(element.fill) : 'none'}"${element.stroke ? ` stroke="${esc(element.stroke.color)}" stroke-width="${n(element.stroke.width)}"` : ''}${element.opacity !== undefined ? ` opacity="${n(element.opacity)}"` : ''}/>`,
        );
        return;
      case 'path':
        body.push(
          `<path d="${esc(element.d)}" fill="${element.fill ? esc(element.fill) : 'none'}"${element.stroke ? ` stroke="${esc(element.stroke.color)}" stroke-width="${n(element.stroke.width)}"` : ''}${element.opacity !== undefined ? ` opacity="${n(element.opacity)}"` : ''}/>`,
        );
        return;
      case 'image': {
        const { x, y, w, h } = element.box;
        const clip = `c${clipCount++}`;
        defs.push(
          element.clip
            ? `<clipPath id="${clip}"><path d="${esc(element.clip)}"/></clipPath>`
            : element.shape === 'circle'
            ? `<clipPath id="${clip}"><ellipse cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}"/></clipPath>`
            : `<clipPath id="${clip}"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/></clipPath>`,
        );
        const crop = placement(element);
        const thumb = options.thumbnail(element.photo.key);
        if (element.cutout) {
          // The person only: the box clips the group, the silhouette clips the photo inside it.
          const silhouette = element.photo.silhouette;
          if (!silhouette || !thumb) return;
          const d = outlinePath(silhouette, crop);
          const person = `c${clipCount++}`;
          defs.push(`<clipPath id="${person}"><path d="${d}"/></clipPath>`);
          const { outline, overlays = [] } = element.cutout;
          body.push(`<g clip-path="url(#${clip})">`);
          if (outline) {
            body.push(`<path d="${d}" fill="none" stroke="${esc(outline.color)}" stroke-width="${n(outline.width * 2)}" stroke-linejoin="round"/>`);
          }
          body.push(
            `<g clip-path="url(#${person})"><image x="${n(crop.x)}" y="${n(crop.y)}" width="${n(crop.w)}" height="${n(crop.h)}" preserveAspectRatio="none" href="data:image/jpeg;base64,${thumb.toString('base64')}"/>`,
          );
          for (const overlay of overlays) draw(overlay);
          body.push('</g></g>');
          return;
        }
        if (thumb) {
          body.push(
            `<image clip-path="url(#${clip})" x="${n(crop.x)}" y="${n(crop.y)}" width="${n(crop.w)}" height="${n(crop.h)}" preserveAspectRatio="none" href="data:image/jpeg;base64,${thumb.toString('base64')}"/>`,
          );
        } else {
          body.push(`<rect clip-path="url(#${clip})" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#d9d9d9"/>`);
        }
        if (element.stroke) {
          const stroke = `fill="none" stroke="${esc(element.stroke.color)}" stroke-width="${n(element.stroke.width)}"`;
          body.push(
            element.clip
              ? `<path d="${esc(element.clip)}" ${stroke}/>`
              : element.shape === 'circle'
              ? `<ellipse cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}" ${stroke}/>`
              : `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${stroke}/>`,
          );
        }
        return;
      }
      case 'text': {
        for (const line of element.lines) {
          const baseline = element.y + line.y + line.ascent;
          for (const piece of line.pieces) {
            const { font } = fonts.get(piece.font);
            const scale = line.style.size / font.unitsPerEm;
            const tracking = (line.style.tracking ?? 0) / scale;
            const run = font.layout(piece.text);
            let cursor = 0;
            const uses: string[] = [];
            run.glyphs.forEach((glyph, i) => {
              const position = run.positions[i]!;
              if (glyph.path.commands.length > 0) {
                const dx = cursor + position.xOffset;
                const dy = position.yOffset;
                uses.push(`<use href="#${glyphId(piece.font, glyph)}" x="${n(dx)}"${dy ? ` y="${n(dy)}"` : ''}/>`);
              }
              cursor += position.xAdvance + tracking;
            });
            if (uses.length > 0) {
              body.push(
                `<g fill="${esc(line.style.color)}" transform="translate(${n(element.x + piece.x)} ${n(baseline)}) scale(${scale.toFixed(5)} ${(-scale).toFixed(5)})">${uses.join('')}</g>`,
              );
            }
          }
        }
        return;
      }
    }
  };

  if (page.background) body.push(`<rect x="0" y="0" width="${n(page.size.w)}" height="${n(page.size.h)}" fill="${esc(page.background)}"/>`);
  for (const element of page.elements) draw(element);
  for (const [x1, y1, x2, y2] of cropMarkLines(page)) {
    body.push(`<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="#000" stroke-width="0.3"/>`);
  }

  const glyphDefs = [...glyphs.values()].map((g) => `<path id="${g.id}" d="${g.d}"/>`);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(page.size.w)} ${n(page.size.h)}" width="${n(page.size.w)}" height="${n(page.size.h)}">`,
    `<defs>${glyphDefs.join('')}${defs.join('')}</defs>`,
    // The viewBox is the trimmed page: whatever reaches into the bleed is cut off, as after trimming.
    body.join(''),
    '</svg>',
  ].join('');
}
