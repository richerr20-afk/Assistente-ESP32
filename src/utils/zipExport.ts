import JSZip from 'jszip';
import { PROJECT_FILES } from '../data/projectFiles';

export async function downloadTech4ProjectZip(): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder('Tech4_T4_VSCode');
  if (!root) {
    throw new Error('Não foi possível inicializar o arquivo ZIP.');
  }

  for (const file of PROJECT_FILES) {
    root.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Tech4_T4_VSCode.zip';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
