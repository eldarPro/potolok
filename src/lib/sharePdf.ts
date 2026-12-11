import type jsPDF from 'jspdf';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

// In the installed app the WebView can neither share a File nor download a
// blob link, so the PDF is written to the app's cache and handed to the
// system share sheet (Telegram, WhatsApp, mail, «Save to Files»…). In a
// browser: the Web Share API where it takes files, else a plain download.

const cancelled = (e: unknown) => /cancel|abort/i.test(String((e as Error)?.message ?? e));

async function shareNative(doc: jsPDF, fileName: string, title: string) {
  const data = doc.output('datauristring').split(',')[1];
  const { uri } = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache });
  try {
    await Share.share({ title, dialogTitle: title, files: [uri] });
  } catch (e) {
    if (!cancelled(e)) throw e;
  }
}

/** Open the share sheet with the PDF attached */
export async function sharePdf(doc: jsPDF, fileName: string, title: string): Promise<void> {
  if (Capacitor.isNativePlatform()) return shareNative(doc, fileName, title);
  const file = new File([doc.output('blob')], fileName, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
    } catch (e) {
      if (!cancelled(e)) throw e;
    }
  } else {
    doc.save(fileName);
  }
}

/** Where a saved PDF went: 'documents' — Documents/RoomLine on the phone, 'download' — the browser's downloads, 'shared' — the share sheet (saving failed) */
export type SavedTo = 'documents' | 'download' | 'shared';

/** Save the PDF: a download in a browser; in the app, a file in Documents/RoomLine (the share sheet if that fails) */
export async function savePdf(doc: jsPDF, fileName: string, title: string): Promise<SavedTo> {
  if (!Capacitor.isNativePlatform()) {
    doc.save(fileName);
    return 'download';
  }
  try {
    const data = doc.output('datauristring').split(',')[1];
    await Filesystem.writeFile({ path: `RoomLine/${fileName}`, data, directory: Directory.Documents, recursive: true });
    return 'documents';
  } catch (e) {
    console.warn('PDF not saved to Documents, sharing instead', e);
    await shareNative(doc, fileName, title);
    return 'shared';
  }
}
