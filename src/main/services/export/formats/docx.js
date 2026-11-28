// src/main/services/export/formats/docx.js
// DOCX (.docx) export/import via intermediate AST.

const {
  Document, Packer, Paragraph, TextRun, HeadingLevel,
  Table, TableRow, TableCell, WidthType, BorderStyle,
  ImageRun, AlignmentType, LevelFormat, ExternalHyperlink,
  PageBreak,
} = require("docx");
const mammoth = require("mammoth");
const fs = require("fs");
const path = require("path");
const { parseHtmlToInline } = require("../ast");

// ---------------------------------------------------------------------------
// Export: AST → DOCX Buffer
// ---------------------------------------------------------------------------

const HEADING_MAP = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
  5: HeadingLevel.HEADING_5,
  6: HeadingLevel.HEADING_6,
};

const ALIGN_MAP = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};

/**
 * Convert an AST document to a DOCX buffer.
 * @param {object} ast        The document AST
 * @param {object} opts
 * @param {string} opts.filesRoot  Absolute path to project files/ dir (for image embedding)
 * @returns {Promise<Buffer>}
 */
async function exportToBuffer(ast, opts = {}) {
  const paragraphs = [];
  const fmt = ast.formatting || {};

  for (const block of ast.children || []) {
    const elems = blockToDocx(block, opts, fmt);
    paragraphs.push(...elems);
  }

  // Build default style overrides from formatting
  const defaultStyle = {};
  if (fmt.fontFamily) defaultStyle.font = fmt.fontFamily;
  if (fmt.fontSize) defaultStyle.size = parseInt(fmt.fontSize, 10) * 2; // half-points
  if (fmt.lineSpacing) defaultStyle.spacing = { line: Math.round(parseFloat(fmt.lineSpacing) * 240) };
  if (fmt.paragraphIndent) defaultStyle.indent = { firstLine: Math.round(parseFloat(fmt.paragraphIndent) * 1440) }; // twips
  if (fmt.textAlign && ALIGN_MAP[fmt.textAlign]) defaultStyle.alignment = ALIGN_MAP[fmt.textAlign];

  // Page margins (inches → twips, 1 inch = 1440 twips)
  const sectionProps = {};
  if (fmt.pageMargin) {
    const m = Math.round(parseFloat(fmt.pageMargin) * 1440);
    sectionProps.margin = { top: m, bottom: m, left: m, right: m };
  }

  // Page size
  if (fmt.pageSize) {
    const PAGE_SIZES = {
      letter: { width: 12240, height: 15840 },    // 8.5×11 in
      a4: { width: 11906, height: 16838 },        // 210×297 mm
      legal: { width: 12240, height: 20160 },      // 8.5×14 in
      a5: { width: 8391, height: 11906 },          // 148×210 mm
      "6x9": { width: 8640, height: 12960 },       // 6×9 in
      "5.5x8.5": { width: 7920, height: 12240 },   // 5.5×8.5 in
    };
    const size = PAGE_SIZES[fmt.pageSize];
    if (size) sectionProps.size = size;
  }

  const doc = new Document({
    title: ast.title || "Untitled",
    styles: {
      ...(Object.keys(defaultStyle).length > 0 ? {
        default: {
          document: {
            run: {
              ...(defaultStyle.font ? { font: defaultStyle.font } : {}),
              ...(defaultStyle.size ? { size: defaultStyle.size } : {}),
            },
            paragraph: {
              ...(defaultStyle.spacing ? { spacing: defaultStyle.spacing } : {}),
              ...(defaultStyle.indent ? { indent: defaultStyle.indent } : {}),
              ...(defaultStyle.alignment ? { alignment: defaultStyle.alignment } : {}),
            },
          },
        },
      } : {}),
    },
    sections: [
      {
        ...sectionProps,
        children: paragraphs,
      },
    ],
    numbering: {
      config: [
        {
          reference: "ordered-list",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.LEFT,
            },
          ],
        },
      ],
    },
  });

  return await Packer.toBuffer(doc);
}

function blockToDocx(block, opts) {
  const indent = block.indent
    ? { left: block.indent * 360 }
    : undefined; // 360 twips = 0.25 inch
  const alignment = ALIGN_MAP[block.attrs?.align] || ALIGN_MAP[block.align] || AlignmentType.LEFT;

  switch (block.type) {
    case "paragraph": {
      return [
        new Paragraph({
          children: inlineToRuns(block.content),
          indent,
          alignment,
        }),
      ];
    }

    case "header": {
      const level = Math.min(Math.max(block.level || 1, 1), 6);
      return [
        new Paragraph({
          children: inlineToRuns(block.content),
          heading: HEADING_MAP[level],
          indent,
          alignment,
        }),
      ];
    }

    case "list": {
      return (block.items || []).map((item, i) => {
        const isOrdered = item.listType === "ordered";
        const level = item.level || 0;
        return new Paragraph({
          children: inlineToRuns(item.content),
          indent: indent
            ? { ...indent, left: (indent.left || 0) + level * 360 }
            : (level > 0 ? { left: level * 360 } : undefined),
          alignment,
          ...(isOrdered
            ? {
                numbering: { reference: "ordered-list", level: Math.min(level, 8) },
              }
            : {
                bullet: { level: Math.min(level, 8) },
              }),
        });
      });
    }

    case "table": {
      const cols = block.columns || [];
      const rows = block.rows || [];
      if (cols.length === 0) return [];

      const headerRow = new TableRow({
        children: cols.map(
          (col) =>
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: col.name || "", bold: true })] })],
              width: { size: col.width || 140, type: WidthType.DXA },
            })
        ),
        tableHeader: true,
      });

      const dataRows = rows.map(
        (row) =>
          new TableRow({
            children: cols.map(
              (col) =>
                new TableCell({
                  children: [new Paragraph({ children: [new TextRun({ text: (row.cells || {})[col.id] || "" })] })],
                  width: { size: col.width || 140, type: WidthType.DXA },
                })
            ),
          })
      );

      return [
        new Table({
          rows: [headerRow, ...dataRows],
          width: { size: 100, type: WidthType.PERCENTAGE },
        }),
      ];
    }

    case "image": {
      const imgParagraph = createImageParagraph(block, opts, alignment, indent);
      if (imgParagraph) return [imgParagraph];
      // Fallback: text placeholder
      return [
        new Paragraph({
          children: [new TextRun({ text: `[Image: ${block.srcPath || ""}]`, italics: true })],
          indent,
          alignment,
        }),
      ];
    }

    case "video": {
      // Prefer original watch URL; reconstruct from videoId if needed
      let videoUrl = block.url || "";
      if (!videoUrl && block.videoId) videoUrl = `https://www.youtube.com/watch?v=${block.videoId}`;
      if (!videoUrl) videoUrl = block.embedUrl || "";

      if (videoUrl) {
        return [
          new Paragraph({
            children: [
              new ExternalHyperlink({
                link: videoUrl,
                children: [
                  new TextRun({ text: `Video: ${videoUrl}`, style: "Hyperlink" }),
                ],
              }),
            ],
            indent,
            alignment,
          }),
        ];
      }
      return [
        new Paragraph({
          children: [new TextRun({ text: "[Video: no link]", italics: true })],
          indent,
          alignment,
        }),
      ];
    }

    case "audio":
      return [
        new Paragraph({
          children: [new TextRun({ text: `[Audio: ${block.srcPath || ""}]`, italics: true })],
          indent,
          alignment,
        }),
      ];

    case "divider": {
      return [
        new Paragraph({
          children: [],
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 1, color: "999999" },
          },
        }),
      ];
    }

    case "compile-break": {
      if (block.breakType === "page") {
        return [
          new Paragraph({ children: [new PageBreak()] }),
        ];
      }
      if (block.breakType === "section") {
        return [
          new Paragraph({ children: [new PageBreak()] }),
        ];
      }
      if (block.breakType === "scene") {
        const glyph = block.sceneGlyph || "* * *";
        return [
          new Paragraph({
            children: [new TextRun({ text: "" })],
            spacing: { before: 200 },
          }),
          new Paragraph({
            children: [new TextRun({ text: glyph })],
            alignment: AlignmentType.CENTER,
          }),
          new Paragraph({
            children: [new TextRun({ text: "" })],
            spacing: { after: 200 },
          }),
        ];
      }
      if (block.breakType === "blank") {
        return [
          new Paragraph({ children: [new TextRun({ text: "" })], spacing: { before: 400, after: 400 } }),
        ];
      }
      return [];
    }

    default:
      return [];
  }
}

function createImageParagraph(block, opts, alignment, indent) {
  try {
    let imageData = null;

    if (block.base64) {
      // Extract raw bytes from base64 data URI
      const match = block.base64.match(/^data:[^;]+;base64,(.+)$/);
      if (match) {
        imageData = Buffer.from(match[1], "base64");
      }
    } else if (block.srcPath && opts.filesRoot) {
      const absPath = path.join(opts.filesRoot, ...block.srcPath.split("/"));
      if (fs.existsSync(absPath)) {
        imageData = fs.readFileSync(absPath);
      }
    }

    if (!imageData) return null;

    return new Paragraph({
      children: [
        new ImageRun({
          data: imageData,
          transformation: { width: 500, height: 300 },
          type: "png", // docx lib handles format detection
        }),
      ],
      indent,
      alignment,
    });
  } catch {
    return null;
  }
}

function inlineToRuns(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return [new TextRun({ text: "" })];
  }

  return nodes.map((node) => {
    if (node.type === "linebreak") {
      return new TextRun({ break: 1 });
    }

    const runOpts = {
      text: node.value || "",
      bold: node.bold || false,
      italics: node.italic || false,
      underline: node.underline ? {} : undefined,
    };

    if (node.type === "link" && node.href) {
      // DOCX TextRun doesn't support hyperlinks directly in this simple form.
      // We'll render as styled text with the URL in parentheses.
      runOpts.text = `${node.value || ""}`;
      runOpts.underline = {};
      runOpts.color = "0563C1";
    }

    return new TextRun(runOpts);
  });
}

// ---------------------------------------------------------------------------
// Import: DOCX file → AST
// ---------------------------------------------------------------------------

/**
 * Parse a DOCX file into a document AST.
 * Strategy: DOCX → HTML (via mammoth), then HTML → AST blocks.
 *
 * @param {Buffer} input  The .docx file buffer
 * @returns {Promise<object>}  AST document node
 */
async function importToAst(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);

  const result = await mammoth.convertToHtml({ buffer: buf });
  const html = result.value;

  // Reuse HTML importer
  const htmlFormat = require("./html");
  const ast = htmlFormat.importToAst(html);

  ast.title = "Imported Document";

  // Try to extract title from first header
  if (ast.children.length > 0 && ast.children[0].type === "header") {
    ast.title = ast.children[0].content
      .map((n) => n.value || "")
      .join("")
      .trim() || "Imported Document";
  }

  return ast;
}

module.exports = {
  exportToBuffer,
  importToAst,
};
