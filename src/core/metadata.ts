import { PDFDocument } from "pdf-lib";

export interface PdfMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string;
  modificationDate: string;
}

function fmtDate(d: Date | undefined): string {
  if (!d) return "";
  try {
    return d.toISOString().slice(0, 19).replace("T", " ");
  } catch {
    return "";
  }
}

export async function readMetadata(bytes: ArrayBuffer): Promise<PdfMetadata> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  return {
    title: doc.getTitle() ?? "",
    author: doc.getAuthor() ?? "",
    subject: doc.getSubject() ?? "",
    keywords: doc.getKeywords() ?? "",
    creator: doc.getCreator() ?? "",
    producer: doc.getProducer() ?? "",
    creationDate: fmtDate(doc.getCreationDate()),
    modificationDate: fmtDate(doc.getModificationDate()),
  };
}

export async function cleanMetadata(bytes: ArrayBuffer): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  doc.setTitle("");
  doc.setAuthor("");
  doc.setSubject("");
  doc.setKeywords([]);
  doc.setCreator("I Hate PDF");
  doc.setProducer("I Hate PDF");
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  return doc.save();
}
