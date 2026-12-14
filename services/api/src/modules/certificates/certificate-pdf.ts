import PDFDocument = require('pdfkit');

export interface CertificatePrint {
  certificateNumber: string;
  recipientName: string;
  courseTitle: string;
  issuerName: string;
  completedAt: Date;
  issuedAt: Date;
  verificationUrl: string;
}

const longDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Drawn on each download from the stored record, so no document has to be stored. */
export function renderCertificate(c: CertificatePrint): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Left uncompressed: the file is a few kilobytes either way, and its text can be checked.
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 56,
      compress: false,
      info: { Title: `Certificate ${c.certificateNumber}`, Author: c.issuerName },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { width, height } = doc.page;
    const line = { width: width - 112, align: 'center' as const };
    doc.lineWidth(3).strokeColor('#1d4ed8').rect(24, 24, width - 48, height - 48).stroke();
    doc.lineWidth(1).rect(32, 32, width - 64, height - 64).stroke();

    doc.fillColor('#1d4ed8').font('Helvetica-Bold').fontSize(16).text(c.issuerName, 56, 72, line);
    doc.fillColor('#0f172a').font('Times-Bold').fontSize(38).text('Certificate of Completion', 56, 112, line);
    doc.font('Helvetica').fontSize(13).fillColor('#475569').text('This certifies that', 56, 184, line);
    doc.font('Times-Bold').fontSize(c.recipientName.length > 40 ? 22 : 30).fillColor('#0f172a').text(c.recipientName, 56, 212, line);
    doc.font('Helvetica').fontSize(13).fillColor('#475569').text('has successfully completed the course', 56, doc.y + 16, line);
    doc.font('Helvetica-Bold').fontSize(c.courseTitle.length > 60 ? 16 : 22).fillColor('#0f172a').text(c.courseTitle, 56, doc.y + 10, line);
    doc.font('Helvetica').fontSize(12).fillColor('#475569')
      .text(`Completed on ${longDate(c.completedAt)}   ·   Issued on ${longDate(c.issuedAt)}`, 56, doc.y + 24, line);

    doc.fontSize(10)
      .text(`Certificate number: ${c.certificateNumber}`, 56, height - 108, line)
      .text(`Verify at ${c.verificationUrl}`, 56, height - 92, { ...line, link: c.verificationUrl });
    doc.end();
  });
}
