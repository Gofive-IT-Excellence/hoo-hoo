"""Extract local document text without sending uploads to an external service."""
from pathlib import Path
import io
import zipfile
import subprocess
from xml.etree import ElementTree


def text_lines(data, filename, pdf_reader, image_reader):
    suffix = Path(filename).suffix.lower()
    if data.lstrip().startswith(b'%PDF'):
        return pdf_reader(data)
    if suffix == '.docx':
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            info = archive.getinfo('word/document.xml')
            if info.file_size > 10_000_000:
                raise ValueError('เอกสาร Word ใหญ่เกินกำหนด กรุณาแบ่งไฟล์')
            root = ElementTree.fromstring(archive.read(info))
        ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
        return [''.join(p.itertext()) for p in root.findall('.//w:p', ns)]
    if suffix == '.txt':
        encoding = 'utf-16' if data.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig'
        return data.decode(encoding).splitlines()
    if suffix == '.doc':
        result = subprocess.run(['antiword', '-m', 'UTF-8.txt', '-w', '0', '-'], input=data, capture_output=True, timeout=30)
        if result.returncode:
            raise ValueError('อ่านไฟล์ .doc ไม่สำเร็จ กรุณาบันทึกเป็น .docx หรือ PDF')
        return result.stdout.decode('utf-8').splitlines()
    return [w['text'] for w in image_reader(data)]


def pack_lines(lines):
    result = []
    for line in lines:
        line = line.strip()
        if not line:
            continue
        # Preserve literal text; split only at whitespace for long paragraphs.
        while len(line) > 800:
            stop = line.rfind(' ', 0, 800)
            stop = stop if stop > 0 else 800
            result.append(line[:stop]); line = line[stop:].lstrip()
        if line:
            result.append(line)
    if not result:
        raise ValueError('ไม่พบข้อความที่อ่านได้ในเอกสาร')
    if len(result) > 300 or sum(map(len, result)) > 50000:
        raise ValueError('เอกสารยาวเกินกำหนด กรุณาแบ่งไฟล์แล้วส่งตรวจใหม่')
    return {'text': '\n'.join(result), 'regions': [{'text': t, 'bbox': [0,0,1000,1000]} for t in result]}


def pdf_source_text(data, ocr_text):
    """Use a sufficiently complete embedded text layer as independent OCR evidence."""
    if not data.lstrip().startswith(b'%PDF'):
        return None
    try:
        import pypdfium2 as pdfium
        with pdfium.PdfDocument(data.lstrip()) as document:
            if len(document) > 20:
                return None
            texts = []
            for page in document:
                textpage = page.get_textpage()
                try:
                    texts.append(textpage.get_text_range())
                finally:
                    textpage.close()
                    page.close()
        text = '\n'.join(texts)
        native_size = sum(not c.isspace() for c in text)
        ocr_size = sum(not c.isspace() for c in ocr_text)
        if native_size >= max(1, ocr_size * .7) and len(text) <= 50000:
            return text
    except Exception:
        return None
    return None


def pdf_source_pages(data):
    """Literal embedded glyphs with normalized boxes; used only with a complete text layer."""
    import pypdfium2 as pdfium
    pages = []
    with pdfium.PdfDocument(data.lstrip()) as document:
        if len(document) > 20:
            return []
        remaining = 50000
        for page in document:
            width, height = page.get_size()
            textpage = page.get_textpage()
            chars = []
            try:
                count = textpage.count_chars()
                if count > remaining:
                    return []
                remaining -= count
                for index in range(count):
                    text = textpage.get_text_range(index=index, count=1)
                    left, bottom, right, top = textpage.get_charbox(index)
                    chars.append({'text': text, 'box': [round(left/width*1000,3),
                        round((height-top)/height*1000,3),round(right/width*1000,3),
                        round((height-bottom)/height*1000,3)]})
                pages.append({'chars': chars})
            finally:
                textpage.close()
                page.close()
    return pages
