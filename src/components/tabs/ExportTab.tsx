import { useState } from 'react';

interface ExportTabProps {
  clientEmail: string;
  markdownBrief: string;
  onCopy: (content: string, label: string) => void;
  onDownloadMarkdown: () => void;
}

export function ExportTab({ clientEmail, markdownBrief, onCopy, onDownloadMarkdown }: ExportTabProps) {
  const [mode, setMode] = useState<'email' | 'markdown'>('email');
  const content = mode === 'email' ? clientEmail : markdownBrief;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[22px] font-bold text-[#222222]">Export</h2>
        <p className="mt-1 text-[16px] text-[#444444]">
          Copy a draft reply, save a Markdown file, or print this brief.
        </p>
      </div>

      <div className="no-print flex flex-wrap items-center gap-4 border-b border-[#c9d1d9] pb-3">
        <button
          type="button"
          onClick={() => setMode('email')}
          className={mode === 'email' ? 'font-bold text-[#222222] underline' : 'link-action'}
        >
          Email draft
        </button>
        <button
          type="button"
          onClick={() => setMode('markdown')}
          className={mode === 'markdown' ? 'font-bold text-[#222222] underline' : 'link-action'}
        >
          Markdown brief
        </button>
        <span className="ml-auto flex flex-wrap items-center gap-4">
          <button type="button" onClick={onDownloadMarkdown} className="link-action">
            Download .md file
          </button>
          <button type="button" onClick={() => window.print()} className="link-action">
            Print page
          </button>
        </span>
      </div>

      <pre className="max-h-[460px] overflow-auto whitespace-pre-wrap break-words border border-[#c9d1d9] bg-[#eef2f6] p-4 font-sans text-[16px] leading-[1.6] text-[#222222]">
        {content}
      </pre>

      <div className="no-print">
        <button
          type="button"
          onClick={() => onCopy(content, mode === 'email' ? 'Email draft' : 'Markdown brief')}
          className="btn-primary"
        >
          {mode === 'email' ? 'Copy email draft' : 'Copy Markdown brief'}
        </button>
      </div>
    </div>
  );
}
