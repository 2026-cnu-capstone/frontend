'use client';

import { useEffect, useState } from 'react';
import { api, type EvidenceInfoDTO } from '@/lib/api';
import { formatGiB, getBasename } from '@/lib/utils';

interface Props {
  path: string;
  check: { ok: boolean; format: string };
}

const FORMAT_LABEL: Record<EvidenceInfoDTO['format'], string> = {
  e01: 'Expert Witness Compression Format (EWF / E01)',
  raw: 'Raw bitstream (.dd · .raw · .img · .001)',
};

function formatBytes(bytes: number): string {
  return `${formatGiB(bytes)} · ${bytes.toLocaleString('ko-KR')} bytes`;
}

function buildRows(info: EvidenceInfoDTO): { label: string; value: string }[] {
  const rows = [
    { label: '증거 파일명', value: getBasename(info.path) },
    { label: '저장 경로', value: info.path },
    { label: '컨테이너 포맷', value: FORMAT_LABEL[info.format] },
  ];
  if (info.format === 'e01') {
    const names = info.segments.map(s => s.name.split('.').pop()).join(', ');
    rows.push(
      { label: 'EWF 세그먼트', value: `${info.segments.length} 파일 (${names})` },
      { label: '컨테이너 크기', value: formatBytes(info.container_size) },
      { label: '압축 수준(헤더)', value: info.compression ?? '-' },
    );
  }
  rows.push(
    { label: '논리 크기', value: formatBytes(info.logical_size) },
    { label: '바이트/섹터', value: `${info.bytes_per_sector}` },
    { label: '논리 섹터 수', value: info.sector_count.toLocaleString('ko-KR') },
  );
  return rows;
}

export default function MetaBlock({ path, check }: Props) {
  const [info, setInfo] = useState<EvidenceInfoDTO | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setInfo(null);
    setError('');
    if (!check?.ok || !path.trim()) return;
    let cancelled = false;
    api.inspectEvidence(path.trim())
      .then(res => { if (!cancelled) setInfo(res); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [path, check?.ok]);

  if (!check?.ok) return null;
  const rows = info ? buildRows(info) : [];

  return (
    <div className="mt-2.5 bg-f-bg border border-f-border rounded-[6px] px-3 py-2.5">
      <div className="text-[9.5px] font-semibold tracking-[0.12em] uppercase text-f-t4 mb-2">
        디스크 이미지 메타데이터
      </div>
      {error && <div className="text-[11px] text-f-t3 break-words">메타데이터를 읽지 못했습니다: {error}</div>}
      {!error && !info && <div className="text-[11px] text-f-t4">이미지 헤더 확인 중…</div>}
      {rows.length > 0 && (
        <dl className="flex flex-col gap-1.5">
          {rows.map(({ label, value }) => (
            <div
              key={label}
              className="grid gap-2 text-[11px] items-start"
              style={{ gridTemplateColumns: '118px 1fr' }}
            >
              <dt className="text-f-t4 font-medium">{label}</dt>
              <dd className="text-f-t2 leading-snug break-words" title={value}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
