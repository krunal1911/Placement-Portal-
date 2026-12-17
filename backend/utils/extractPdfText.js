const pdfParseLib = require("pdf-parse");

/**
 * Extract plain text from a PDF Buffer across pdf-parse v1 and v2 APIs.
 * @param {Buffer} buffer
 * @returns {Promise<string>}
 */
async function extractPdfText(buffer) {
    if (!buffer || !buffer.length) return "";

    if (typeof pdfParseLib === "function") {
        const parsed = await pdfParseLib(buffer);
        return (parsed && parsed.text) ? parsed.text : "";
    }

    if (pdfParseLib && typeof pdfParseLib.PDFParse === "function") {
        const parser = new pdfParseLib.PDFParse({ data: buffer });
        try {
            const parsed = await parser.getText();
            return (parsed && parsed.text) ? parsed.text : "";
        } finally {
            await parser.destroy().catch(() => {});
        }
    }

    throw new Error("Unsupported pdf-parse module export");
}

module.exports = extractPdfText;
