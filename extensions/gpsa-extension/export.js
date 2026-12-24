// export.js - Hatua 11 na 12: PDF ya fomu ya GPSA na Excel ya matokeo, bila library ya nje.
window.__gpsaExport = (() => {
  const save = (name, parts, type) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  // a picture as JPEG on white, the only image kind written into the PDF
  const jpeg = (src) => new Promise((ok) => {
    if (!src) return ok(null);
    const i = new Image();
    i.onload = () => {
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0);
      ok({ w: c.width, h: c.height, data: Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.85).split(',')[1]), (x) => x.charCodeAt(0)) });
    };
    i.onerror = () => ok(null); i.src = src;
  });
  const bytes = (s) => Uint8Array.from(s, (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63));

  async function pdf(r, rows, total, status) {
    const images = [], pages = [];
    const add = async (src) => { const x = await jpeg(src); if (!x) return null; images.push(x); return images.length - 1; };
    const crest = await add('crest.png'), signs = [];
    for (const x of rows) signs.push(await add(x.signature));
    const prep = await add(r.prepared_signature), chk = await add(r.checked_signature);
    let out, y;
    const text = (x, yy, s, size = 9, bold = false, width = 0) => {
      let t = String(s == null ? '' : s);
      if (width) { const max = Math.max(1, Math.floor(width / (size * 0.55))); if (t.length > max) size = Math.max(5, size * max / t.length); }
      out.push(`BT /F${bold ? 2 : 1} ${size.toFixed(1)} Tf ${x} ${yy.toFixed(1)} Td (${t.replace(/[\r\n]+/g, ' ').replace(/[\\()]/g, '\\$&')}) Tj ET`);
    };
    const image = (n, x, yy, w, h) => { if (n != null) out.push(`q ${w} 0 0 ${h} ${x} ${yy} cm /I${n} Do Q`); };
    const COL = [36, 62, 140, 204, 304, 342, 424, 492, 559];
    const row = (cells, h, bold) => {
      COL.slice(0, -1).forEach((x, i) => { out.push(`${x} ${y - h} ${COL[i + 1] - x} ${h} re S`); if (cells[i] != null) text(x + 3, y - h / 2 - 3, cells[i], 8, bold, COL[i + 1] - x - 6); });
      y -= h;
    };
    const head = () => row(['S/N', 'PE', 'MV NO', 'TOKEN', 'QTY', 'DRIVER', 'PHONE', 'SIGNATURE'], 18, true);
    const page = () => { out = ['0.5 w']; pages.push(out); y = 806; text(460, y, `Serial No. ${r.serial_no}`, 10, true); };

    page();
    image(crest, 36, 750, 56, 56);
    text(150, 786, 'GOVERNMENT PROCUREMENT SERVICES AGENCY', 12, true);
    text(155, 770, 'DAILY FUEL RECEIPTS AND ISSUE SUMMARY', 12, true);
    y = 736;
    [['DATE', r.report_date], ['REGION', r.region], ['PUMP No.', r.pump_no], ['OPENING METER', r.opening_meter], ['CLOSING METER', r.closing_meter], ['TANK No.', r.tank_no], ['OPENING BALANCE', r.opening_balance], ['CLOSING BALANCE', r.closing_balance], ['GIMIS BALANCE', r.gimis_balance], ['RECEIPTS', r.receipts], ['STATUS', status]]
      .forEach(([k, v]) => { text(36, y, k, 9, true); text(160, y, v, 9); y -= 13; });
    y -= 4; head();
    rows.forEach((x, i) => {
      if (y < 60) { page(); y = 790; head(); }
      row([i + 1, x.pe, x.mv_no, x.token, x.qty, x.driver_name, x.driver_phone], 22);
      image(signs[i], 495, y + 1, 60, 20);
    });
    row([null, null, null, 'TOTAL', total], 18, true);
    if (y < 150) { page(); y = 780; }
    [[36, 'Prepared by', r.prepared_by_name, r.prepared_date, r.prepared_remarks, prep], [310, 'Checked by', r.checked_by_name, r.checked_date, r.checked_remarks, chk]].forEach(([x, title, name, date, remarks, sign]) => {
      text(x, y - 18, title, 10, true); text(x, y - 32, `Name of Officer: ${name || ''}`, 9, false, 240); text(x, y - 45, 'Signature:'); image(sign, x + 60, y - 72, 90, 30);
      text(x, y - 78, `Date: ${date || ''}`); text(x, y - 91, `Remarks: ${remarks || ''}`, 9, false, 240);
    });
    text(36, 40, 'Original - Book copy    Copy - Internal Auditor    Copy - Regional Manager', 8);

    // objects: 1 catalog, 2 page list, 3-4 fonts, then images, then (page, content) pairs
    const first = 5 + images.length, objs = [];
    objs.push(['<</Type/Catalog/Pages 2 0 R>>'], [`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((p, i) => `${first + i * 2} 0 R`).join(' ')}]>>`]);
    ['Helvetica', 'Helvetica-Bold'].forEach((f) => objs.push([`<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`]));
    images.forEach((i) => objs.push([`<</Type/XObject/Subtype/Image/Width ${i.w}/Height ${i.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${i.data.length}>>stream\n`, i.data, '\nendstream']));
    const res = `<</Font<</F1 3 0 R/F2 4 0 R>>/XObject<<${images.map((i, n) => `/I${n} ${5 + n} 0 R`).join('')}>>>>`;
    pages.forEach((p, i) => {
      const c = bytes(p.join('\n'));
      objs.push([`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources ${res}/Contents ${first + i * 2 + 1} 0 R>>`], [`<</Length ${c.length}>>stream\n`, c, '\nendstream']);
    });
    const parts = [bytes('%PDF-1.4\n')], at = [];
    let size = parts[0].length;
    const put = (p) => { const b = typeof p === 'string' ? bytes(p) : p; parts.push(b); size += b.length; };
    objs.forEach((o, i) => { at.push(size); put(`${i + 1} 0 obj\n`); o.forEach(put); put('\nendobj\n'); });
    const xref = size;
    put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
    save(`GPSA-${r.report_date}-pump-${r.pump_no}-No-${r.serial_no}.pdf`.replace(/[\\/:*?"<>|]/g, '_'), parts, 'application/pdf');
  }

  function excel(name, rows) {
    const esc = (s) => String(s == null ? '' : s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // text stays text, so long token numbers keep every digit
    const sheet = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows.map((r) => '<row>' + r.map((v) => (typeof v === 'number' ? `<c><v>${v}</v></c>` : `<c t="inlineStr"><is><t>${esc(v)}</t></is></c>`)).join('') + '</row>').join('') + '</sheetData></worksheet>';
    const NS = 'http://schemas.openxmlformats.org', REL = NS + '/officeDocument/2006/relationships', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const rel = (type, target) => `<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/${type}" Target="${target}"/></Relationships>`;
    save(name, [window.GimisXlsxExport.makeZip([
      ['[Content_Types].xml', `<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}worksheet+xml"/></Types>`],
      ['_rels/.rels', rel('officeDocument', 'xl/workbook.xml')],
      ['xl/workbook.xml', `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets><sheet name="Records" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', rel('worksheet', 'worksheets/sheet1.xml')],
      ['xl/worksheets/sheet1.xml', sheet]
    ])], T + 'sheet');
  }
  return { pdf, excel };
})();
