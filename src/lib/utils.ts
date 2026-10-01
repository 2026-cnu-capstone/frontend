export function detectDiskImageFormat(path: string): { ok: boolean; format: string; error: string } {
  const cleaned = (path || '').trim();
  if (!cleaned) return { ok: false, format: '', error: '' };
  const m = cleaned.match(/\.[^./\\]+$/i);
  const ext = m ? m[0].toLowerCase() : '';
  if (ext === '.e01') return { ok: true, format: 'e01', error: '' };
  if (ext === '.dd') return { ok: true, format: 'dd', error: '' };
  if (ext === '.raw' || ext === '.img' || ext === '.001') return { ok: true, format: 'raw', error: '' };
  return { ok: false, format: '', error: '지원 형식: .e01 .dd .raw .img .001' };
}

export function getBasename(path: string): string {
  const normalized = String(path || '').trim().replace(/[\\/]+$/, '');
  if (!normalized) return '';
  const tokens = normalized.split(/[\\/]/);
  return tokens[tokens.length - 1] || '';
}


export function formatGiB(bytes: number): string {
  const gib = bytes / 1024 ** 3;
  if (gib >= 0.01) return `${gib.toFixed(2)} GiB`;
  const mib = bytes / 1024 ** 2;
  return `${mib.toFixed(1)} MiB`;
}



export function sanitizeFilename(input: string): string {
  const cleaned = String(input || '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .trim();
  return cleaned || 'untitled';
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function nextCaseId(cases: { id: string }[]): string {
  const nums = cases.map(c => {
    const m = String(c.id).match(/DF-\d{4}-(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  });
  const n = Math.max(0, ...nums) + 1;
  return `DF-2026-${String(n).padStart(4, '0')}`;
}
