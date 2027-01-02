/* eslint-disable @typescript-eslint/no-explicit-any -- Portable Text values are open-ended CMS data. */
/**
 * Moves article bodies between Portable Text and the Word editor, keeping the formatting the website can show:
 * headings, the standfirst, quotes, lists, alignment, bold, italic, underline, strikethrough, superscript, subscript,
 * code, text colour, highlight, links, photos (with their width and position) and tables.
 *
 * Word cannot hold citations, callouts, stat panels, property cards, videos or section breaks. Each travels as a
 * visible [[kaara-block:key]] marker and is put back unchanged on save; deleting a marker deliberately deletes that
 * block. Citations and internal or sponsored links travel as a private link address and come back unchanged.
 *
 * Photos already in the article open in Word as real pictures. Their description carries a hidden
 * [[kaara-img:key]] tag, so the same photo block (caption, credit, crop) is put back rather than uploaded again.
 * Pictures pasted into Word are uploaded. Fonts and sizes follow the website's own article styles.
 */

const MARK_HOST = "https://kaara-mark.invalid/";
const TOKEN = /^\s*\[\[kaara-block:([A-Za-z0-9_-]+)(?:\|[^\]]*)?\]\]\s*$/;
const IMG_TAG = /\s*\[\[kaara-img:([A-Za-z0-9_-]+)\]\]\s*/;
/** Word's text column at 96 dpi (6.5 in), for turning picture widths into a share of the article column. */
const COLUMN_PX = 624;
/** Word's default yellow highlight stays the plain Highlight mark the Studio already offers. */
const PLAIN_HIGHLIGHT = "#ffff00";
const key = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const DECORATORS: Record<string, [string, string]> = {
  strong: ["<strong>", "</strong>"],
  em: ["<em>", "</em>"],
  underline: ["<u>", "</u>"],
  "strike-through": ["<s>", "</s>"],
  sup: ["<sup>", "</sup>"],
  sub: ["<sub>", "</sub>"],
  code: ["<code>", "</code>"],
  highlight: ['<span style="background-color:#FFFF00">', "</span>"],
};
const STYLE_TAG: Record<string, string> = { h2: "h2", h3: "h3", h4: "h4", lead: "h5", normal: "p" };
const ALIGNS = new Set(["center", "right", "justify"]);

function blockLabel(block: any) {
  const names: Record<string, string> = {
    articleImage: "Image",
    image: "Image",
    callout: "Callout",
    pullQuote: "Pull quote",
    statBlock: "Figures panel",
    videoEmbed: "Video",
    propertyEmbed: "Property card",
    sectionDivider: "Section break",
  };
  const detail = String(block.title ?? block.heading ?? block.caption ?? block.quote ?? block.alt ?? "").replace(/[\]|\n]/g, " ").slice(0, 40);
  return `${names[block._type] ?? block._type}${detail ? `: ${detail}` : ""}`;
}

/** "#abc", "#aabbcc" or "rgb(…)" as #rrggbb; null for anything else or transparent. */
export function toHex(value: string | null | undefined) {
  const text = (value ?? "").trim().toLowerCase();
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)?.[1];
  if (hex) return `#${hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex}`;
  const rgb = text.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)$/);
  if (rgb && (rgb[4] === undefined || Number(rgb[4]) > 0)) return `#${[rgb[1], rgb[2], rgb[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}`;
  const named: Record<string, string> = { yellow: "#ffff00", red: "#ff0000", blue: "#0000ff", green: "#008000", black: "#000000", white: "#ffffff" };
  return named[text] ?? null;
}
/** Word writes near-black as the default ink; the site's own text colour is used instead. */
const isDefaultInk = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r + g + b < 60;
};

function inline(block: any) {
  const defs = new Map<string, any>((block.markDefs ?? []).map((def: any) => [def._key, def]));
  return (block.children ?? [])
    .map((child: any) => {
      if (child._type !== "span") return "";
      let html = esc(child.text ?? "").replace(/\n/g, "<br>");
      for (const mark of child.marks ?? []) {
        const decorator = DECORATORS[mark];
        const def = defs.get(mark);
        if (decorator) html = `${decorator[0]}${html}${decorator[1]}`;
        else if (def?._type === "textColor") {
          const color = toHex(def.color);
          if (color) html = `<span style="color:${color}">${html}</span>`;
        } else if (def?._type === "highlightColor") html = `<span style="background-color:${toHex(def.color) ?? PLAIN_HIGHLIGHT}">${html}</span>`;
        else if (def) {
          const plainLink = def._type === "link" && def.href && def.linkType !== "internal" && !def.sponsored;
          html = `<a href="${esc(plainLink ? def.href : `${MARK_HOST}${def._key}`)}">${html}</a>`;
        }
      }
      return html;
    })
    .join("");
}

const alignAttr = (block: any) => (ALIGNS.has(block.align) ? ` style="text-align:${block.align}"` : "");

export type WordImage = { src: string; width: number; height: number };

/**
 * `imageData` turns a photo block into a data URL and its size for Word. When it is missing or the photo cannot be
 * fetched, the photo travels as a text marker instead, as it always did.
 */
export async function portableToHtml(value: any[] | undefined, imageData?: (block: any) => Promise<WordImage | null>) {
  const blocks = value ?? [];
  const out: string[] = [];
  let open: { tag: string; level: number }[] = [];
  const closeTo = (level: number) => {
    while (open.length > level) out.push(`</li></${open.pop()!.tag}>`);
  };
  for (const block of blocks) {
    if (block._type === "block" && block.listItem) {
      const tag = block.listItem === "number" ? "ol" : "ul";
      const level = Math.max(1, block.level ?? 1);
      closeTo(level);
      if (open.length === level && open[level - 1].tag !== tag) closeTo(level - 1);
      if (open.length === level) out.push("</li>");
      while (open.length < level) {
        out.push(`<${tag}>`);
        open.push({ tag, level: open.length + 1 });
      }
      out.push(`<li>${inline(block)}`);
      continue;
    }
    closeTo(0);
    open = [];
    if (block._type === "articleImage" || block._type === "image") {
      const data = imageData ? await imageData(block).catch(() => null) : null;
      if (data) {
        const pct = Number(block.width) >= 10 && Number(block.width) < 100 ? Number(block.width) / 100 : 1;
        const width = Math.round(COLUMN_PX * pct);
        const height = Math.round((width * data.height) / Math.max(1, data.width));
        const align = block.align === "end" ? "right" : "center";
        const float = block.align === "left" || block.align === "right" ? ` style="float:${block.align}"` : "";
        out.push(`<p style="text-align:${align}"><img src="${data.src}"${float} alt="${esc(`${block.alt ?? ""} [[kaara-img:${block._key}]]`.trim())}" width="${width}" height="${height}"></p>`);
      } else {
        out.push(`<p>[[kaara-block:${block._key}|${esc(blockLabel(block))}]]</p>`);
      }
    } else if (block._type === "articleTable") {
      const rows: string[][] = (block.rows ?? []).map((row: any) => row.cells ?? []);
      const body = rows
        .map((cells, r) => `<tr>${cells.map((cell) => (r === 0 && block.headerRow ? `<th>${esc(String(cell ?? ""))}</th>` : `<td>${esc(String(cell ?? ""))}</td>`)).join("")}</tr>`)
        .join("");
      out.push(`<table>${body}</table>`);
    } else if (block._type !== "block") {
      out.push(`<p>[[kaara-block:${block._key}|${esc(blockLabel(block))}]]</p>`);
    } else if (block.style === "blockquote") {
      out.push(`<blockquote><p${alignAttr(block)}>${inline(block)}</p></blockquote>`);
    } else {
      const tag = STYLE_TAG[block.style ?? "normal"] ?? "p";
      out.push(`<${tag}${alignAttr(block)}>${inline(block) || "<br>"}</${tag}>`);
    }
  }
  closeTo(0);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Article</title></head><body>${out.join("\n") || "<p></p>"}</body></html>`;
}

interface Run { text: string; marks: string[] }
interface Ctx { defs: Map<string, any>; originals: Map<string, any> }

const styleOf = (element: Element) => element.getAttribute("style") ?? "";
function cssValue(style: string, property: string) {
  return style.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, "i"))?.[1]?.trim() ?? null;
}

/** One colour annotation per colour in a paragraph, reusing the original's key when the colour is unchanged. */
function colorMark(ctx: Ctx, type: "textColor" | "highlightColor", color: string) {
  const existing = [...ctx.defs.values(), ...ctx.originals.values()].find((def) => def._type === type && def.color === color);
  const def = existing ?? { _type: type, _key: key(), color };
  ctx.defs.set(def._key, def);
  return def._key;
}

function collect(node: Node, marks: string[], ctx: Ctx, runs: Run[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent ?? "").replace(/\s+/g, " ");
    if (text) runs.push({ text, marks });
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as HTMLElement;
  const tag = element.tagName.toLowerCase();
  if (tag === "br") {
    runs.push({ text: "\n", marks });
    return;
  }
  if (tag === "img" || tag === "style" || tag === "script") return;
  let next = marks;
  const add = (mark: string) => {
    if (!next.includes(mark)) next = [...next, mark];
  };
  const style = styleOf(element);
  const weight = cssValue(style, "font-weight");
  const decoration = `${cssValue(style, "text-decoration") ?? ""} ${cssValue(style, "text-decoration-line") ?? ""}`;
  const vertical = cssValue(style, "vertical-align");
  if (tag === "strong" || tag === "b" || weight === "bold" || Number(weight) >= 600) add("strong");
  if (tag === "em" || tag === "i" || cssValue(style, "font-style") === "italic") add("em");
  if (tag === "u" || tag === "ins" || /underline/.test(decoration)) add("underline");
  if (tag === "s" || tag === "strike" || tag === "del" || /line-through/.test(decoration)) add("strike-through");
  if (tag === "sup" || vertical === "super") add("sup");
  if (tag === "sub" || vertical === "sub") add("sub");
  if (tag === "code" || tag === "kbd" || tag === "samp") add("code");
  const color = toHex(cssValue(style, "color"));
  if (color && !isDefaultInk(color)) add(colorMark(ctx, "textColor", color));
  const rawBackground = cssValue(style, "background-color") ?? cssValue(style, "background");
  const background = toHex(rawBackground);
  if (tag === "mark" || (background && background !== "#ffffff")) {
    const shade = background ?? PLAIN_HIGHLIGHT;
    add(shade === PLAIN_HIGHLIGHT ? "highlight" : colorMark(ctx, "highlightColor", shade));
  }
  if (tag === "a") {
    const href = (element.getAttribute("href") ?? "").trim();
    if (href.startsWith(MARK_HOST)) {
      const original = ctx.originals.get(href.slice(MARK_HOST.length));
      if (original) {
        ctx.defs.set(original._key, original);
        add(original._key);
      }
    } else if (/^(https?:|mailto:|tel:)/i.test(href)) {
      const existing = [...ctx.originals.values()].find((def) => def._type === "link" && def.href === href);
      const def = existing ?? [...ctx.defs.values()].find((item) => item._type === "link" && item.href === href) ?? { _type: "link", _key: key(), linkType: "external", href };
      ctx.defs.set(def._key, def);
      add(def._key);
    }
  }
  element.childNodes.forEach((child) => collect(child, next, ctx, runs));
}

function alignFrom(element: Element) {
  const align = cssValue(styleOf(element), "text-align") ?? element.getAttribute("align");
  const value = align === "end" ? "right" : align;
  return value && ALIGNS.has(value) ? value : undefined;
}

function makeBlock(element: Node, style: string, originals: Map<string, any>, list?: { type: string; level: number }) {
  const ctx: Ctx = { defs: new Map(), originals };
  const runs: Run[] = [];
  element.childNodes.forEach((child) => {
    const tag = child.nodeType === Node.ELEMENT_NODE ? (child as HTMLElement).tagName.toLowerCase() : "";
    if (tag !== "ul" && tag !== "ol") collect(child, [], ctx, runs);
  });
  const merged: Run[] = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (last && last.marks.length === run.marks.length && last.marks.every((mark) => run.marks.includes(mark))) last.text += run.text;
    else merged.push({ ...run });
  }
  if (merged[0]) merged[0].text = merged[0].text.replace(/^ +/, "");
  if (merged.length) merged[merged.length - 1].text = merged[merged.length - 1].text.replace(/ +$/, "");
  const children = merged.filter((run) => run.text).map((run) => ({ _type: "span", _key: key(), text: run.text, marks: run.marks }));
  const used = new Set(children.flatMap((child) => child.marks));
  const align = element.nodeType === Node.ELEMENT_NODE ? alignFrom(element as Element) : undefined;
  return {
    _type: "block",
    _key: key(),
    style,
    markDefs: [...ctx.defs.values()].filter((def) => used.has(def._key)),
    children: children.length ? children : [{ _type: "span", _key: key(), text: "", marks: [] }],
    ...(list ? { listItem: list.type, level: list.level } : {}),
    ...(align ? { align } : {}),
  };
}

const hasText = (block: any) => block.children.some((child: any) => child.text.trim());

/** A picture's width as a share of the article column; undefined means the usual width. */
function widthOf(image: HTMLImageElement) {
  const styleWidth = cssValue(styleOf(image), "width") ?? "";
  const attr = Number(image.getAttribute("width"));
  const raw = attr || Number.parseFloat(styleWidth);
  if (!raw) return undefined;
  const px = attr ? attr : /pt$/.test(styleWidth) ? raw * (96 / 72) : /%$/.test(styleWidth) ? (raw / 100) * COLUMN_PX : raw;
  const pct = Math.round((px / COLUMN_PX) * 100);
  return pct >= 95 ? undefined : Math.max(10, pct);
}

/**
 * Sanity image addresses carry the asset id, both straight from the CDN
 * (cdn.sanity.io/images/<project>/<dataset>/<hash>-<w>x<h>.<ext>) and through the media edge (/s/images/<hash>-<w>x<h>.<ext>).
 */
export function assetFromUrl(src: string) {
  const match = src.match(/(?:cdn\.sanity\.io\/images\/[^/]+\/[^/]+|\/s\/images)\/([a-f0-9]+)-(\d+x\d+)\.(\w+)/i);
  return match ? `image-${match[1]}-${match[2]}-${match[3]}` : null;
}

/**
 * `uploadImage` stores a picture pasted into the document and returns its asset id, so it is not lost when the article is saved.
 */
export async function htmlToPortable(html: string, previous: any[] | undefined, uploadImage: (dataUrl: string) => Promise<string | null>) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const originalBlocks = new Map<string, any>((previous ?? []).filter((block) => block._type !== "block").map((block) => [block._key, block]));
  // Citations, links and colours that already existed keep their key, so an unchanged article saves unchanged.
  const originalDefs = new Map<string, any>();
  for (const block of previous ?? []) for (const def of block.markDefs ?? []) originalDefs.set(def._key, def);
  const out: any[] = [];
  const pushed = new Set<string>();

  const picture = async (image: HTMLImageElement, holder: Element) => {
    const src = image.getAttribute("src") ?? "";
    const rawAlt = image.getAttribute("alt") ?? "";
    const tag = rawAlt.match(IMG_TAG)?.[1];
    const alt = rawAlt.replace(IMG_TAG, " ").trim();
    const width = widthOf(image);
    const holderAlign = alignFrom(holder);
    const float = cssValue(styleOf(image), "float");
    // Floated pictures have text beside them; a right-aligned paragraph just puts the picture on the right.
    const align = float === "left" || float === "right" ? float : holderAlign === "right" ? "end" : width ? "center" : undefined;
    const layout = { ...(width ? { width } : {}), ...(align && width ? { align } : {}) };
    const original = tag ? originalBlocks.get(tag) : undefined;
    if (original && !pushed.has(tag!)) {
      pushed.add(tag!);
      const { width: _width, align: _align, ...rest } = original;
      void _width;
      void _align;
      out.push({ ...rest, ...(alt ? { alt } : {}), ...layout });
      return;
    }
    let assetId: string | null = null;
    if (src.startsWith("data:image/")) assetId = await uploadImage(src);
    else if (/^https?:/i.test(src)) assetId = assetFromUrl(src);
    if (assetId) out.push({ _type: "articleImage", _key: key(), asset: { _type: "reference", _ref: assetId }, alt: alt || "Article image", layout: "inline", ...layout });
  };
  const images = async (element: Element) => {
    for (const image of Array.from(element.querySelectorAll("img"))) await picture(image, element);
  };
  const walkList = async (list: Element, level: number) => {
    const type = list.tagName.toLowerCase() === "ol" ? "number" : "bullet";
    for (const item of Array.from(list.children)) {
      if (item.tagName.toLowerCase() !== "li") continue;
      const block = makeBlock(item, "normal", originalDefs, { type, level });
      if (hasText(block)) out.push(block);
      for (const image of Array.from(item.querySelectorAll(":scope > img, :scope > p img, :scope > span img"))) await picture(image as HTMLImageElement, item);
      for (const nested of Array.from(item.children)) {
        if (/^(ul|ol)$/i.test(nested.tagName)) await walkList(nested, level + 1);
      }
    }
  };
  const walk = async (element: Element) => {
    const tag = element.tagName.toLowerCase();
    const token = element.textContent?.match(TOKEN)?.[1];
    if (token && originalBlocks.has(token)) {
      if (!pushed.has(token)) {
        out.push(originalBlocks.get(token));
        pushed.add(token);
      }
      return;
    }
    if (/^h[1-6]$/.test(tag)) {
      const style = tag === "h1" || tag === "h2" ? "h2" : tag === "h5" ? "lead" : tag === "h6" ? "h4" : tag;
      const block = makeBlock(element, style, originalDefs);
      if (hasText(block)) out.push(block);
      await images(element);
    } else if (tag === "p" || (tag === "div" && !element.querySelector("p, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote"))) {
      const block = makeBlock(element, "normal", originalDefs);
      if (hasText(block)) out.push(block);
      await images(element);
    } else if (tag === "blockquote") {
      const parts = element.querySelectorAll("p");
      if (parts.length) parts.forEach((part) => out.push(makeBlock(part, "blockquote", originalDefs)));
      else out.push(makeBlock(element, "blockquote", originalDefs));
    } else if (tag === "pre") {
      for (const line of (element.textContent ?? "").split("\n")) {
        if (line.trim()) out.push({ _type: "block", _key: key(), style: "normal", markDefs: [], children: [{ _type: "span", _key: key(), text: line, marks: ["code"] }] });
      }
    } else if (tag === "ul" || tag === "ol") {
      await walkList(element, 1);
    } else if (tag === "table") {
      const rows = Array.from(element.querySelectorAll("tr"))
        .map((row) => Array.from(row.children).filter((cell) => /^t[hd]$/i.test(cell.tagName)).map((cell) => (cell.textContent ?? "").replace(/\s+/g, " ").trim()))
        .filter((cells) => cells.some(Boolean));
      if (rows.length) {
        const width = Math.max(...rows.map((cells) => cells.length));
        const headerRow = Boolean(element.querySelector("tr")?.querySelector("th")) || Boolean(element.querySelector("thead"));
        const cells = rows.map((row) => [...row, ...Array(width - row.length).fill("")]);
        // An unchanged table comes back as the same block, so an unchanged article saves unchanged.
        const same = [...originalBlocks.values()].find(
          (block) => block._type === "articleTable" && !pushed.has(block._key) && Boolean(block.headerRow) === headerRow &&
            JSON.stringify((block.rows ?? []).map((row: any) => (row.cells ?? []).map(String))) === JSON.stringify(cells)
        );
        if (same) {
          pushed.add(same._key);
          out.push(same);
        } else {
          out.push({ _type: "articleTable", _key: key(), headerRow, rows: cells.map((row) => ({ _type: "tableRow", _key: key(), cells: row })) });
        }
      }
      await images(element);
    } else if (tag === "img") {
      await picture(element as HTMLImageElement, element.parentElement ?? element);
    } else {
      for (const child of Array.from(element.children)) await walk(child);
    }
  };
  for (const child of Array.from(doc.body.children)) await walk(child);
  return out;
}
