import { useState } from 'react';
import { Check, Copy, Download, FileCode2, Folder } from 'lucide-react';
import { PROJECT_FILES, ProjectFile } from '../data/projectFiles';

interface ProjectExplorerProps {
  onDownloadZip: () => void;
  onDownloadRepoZip: () => void;
  downloading: boolean;
  downloadingRepo: boolean;
}

const FOLDER_LABELS: Record<ProjectFile['folder'], string> = {
  esp32: 'esp32_olhos_verdes',
  python: 'agente_pc_python',
  vscode: '.vscode',
  raiz: 'Raiz do projeto',
};

const FOLDER_ORDER: ProjectFile['folder'][] = [
  'esp32',
  'python',
  'vscode',
  'raiz',
];

export default function ProjectExplorer({
  onDownloadZip,
  onDownloadRepoZip,
  downloading,
  downloadingRepo,
}: ProjectExplorerProps) {
  const [selectedPath, setSelectedPath] = useState<string>(
    PROJECT_FILES[0].path
  );
  const [copied, setCopied] = useState(false);

  const selectedFile =
    PROJECT_FILES.find((f) => f.path === selectedPath) ?? PROJECT_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Silencioso caso clipboard esteja bloqueado
    }
  };

  const lines = selectedFile.content.split('\n');

  return (
    <section
      aria-label="Arquivos do Projeto Tech4_T4_VSCode"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Estrutura Completa para VS Code (ESP32 + Desktop PC)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {PROJECT_FILES.length} arquivos limpos · Sem chaves ou contas vinculadas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onDownloadRepoZip}
            disabled={downloadingRepo}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {downloadingRepo ? 'Gerando Repositório...' : 'Baixar Repositório GitHub (.zip)'}
          </button>

          <button
            type="button"
            onClick={onDownloadZip}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {downloading ? 'Gerando ZIP...' : 'Baixar ESP32 + PC (.zip)'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] min-h-[540px]">
        {/* Árvore de arquivos lateral */}
        <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 p-3 space-y-4">
          {FOLDER_ORDER.map((folder) => {
            const files = PROJECT_FILES.filter((f) => f.folder === folder);
            return (
              <div key={folder} className="space-y-1">
                <div className="flex items-center gap-2 px-2 py-1 text-xs font-semibold text-slate-500">
                  <Folder className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>{FOLDER_LABELS[folder]}</span>
                </div>
                <div className="space-y-0.5">
                  {files.map((file) => {
                    const active = file.path === selectedFile.path;
                    const shortName = file.path.includes('/')
                      ? file.path.split('/').slice(1).join('/')
                      : file.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        className={`w-full flex items-center gap-2 px-2.5 py-2 text-left text-xs rounded-lg transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 font-medium shadow-sm border border-slate-200'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                        }`}
                      >
                        <FileCode2
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate font-mono">{shortName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </aside>

        {/* Visualizador de código */}
        <div className="flex flex-col min-w-0 bg-white">
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/40">
            <div className="min-w-0">
              <div className="text-xs font-mono font-medium text-slate-900 truncate">
                {selectedFile.path}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedFile.description}
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copiar código
                </>
              )}
            </button>
          </div>

          <div className="flex-1 overflow-auto bg-[#0D1117] text-slate-200 p-4 text-xs leading-6 font-mono max-h-[540px]">
            <table className="w-full border-collapse">
              <tbody>
                {lines.map((line, index) => (
                  <tr key={index} className="hover:bg-white/[0.03]">
                    <td className="select-none pr-4 text-right text-slate-600 w-10 align-top tabular-nums">
                      {index + 1}
                    </td>
                    <td className="whitespace-pre text-slate-100">
                      {line || ' '}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
